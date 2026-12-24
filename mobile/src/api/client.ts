import { apiBaseUrl } from "./config";
import { fetchWithTimeout, RequestAbortedError, RequestTimeoutError } from "./network";

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_GET_RETRIES = 1;
const MAX_GET_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 5_000;

export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public retryAfter?: number,
    public requestId?: string,
    public status?: number,
  ) {
    super(message);
  }

  get isTimeout(): boolean {
    return this.code === "REQUEST_TIMEOUT";
  }

  get isCancelled(): boolean {
    return this.code === "REQUEST_CANCELLED";
  }

  get isNetworkError(): boolean {
    return this.code === "NETWORK_ERROR";
  }
}

export type ApiRequestOptions = {
  signal?: AbortSignal;
  /** Timeout in milliseconds applied per network attempt (default 20,000 ms). */
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
};

// Global auth context getter - will be set by AuthProvider
let getAuthToken: (() => string | null) | null = null;
let currentPublishedToken: string | null = null;
let handleAuthExpired: (() => void) | null = null;
let lastHandledExpiredToken: string | null = null;
const authTokenChangeListeners = new Set<() => void>();

type InFlightEntry = {
  promise: Promise<unknown>;
  controller: AbortController;
  consumers: Set<symbol>;
  authToken: string | null;
};

// In-flight deduplication map for concurrent GET requests
const inFlightGets = new Map<string, InFlightEntry>();

export function abortInFlightGetsForToken(token: string | null): number {
  if (!token) return 0;
  let aborted = 0;
  for (const [key, entry] of Array.from(inFlightGets.entries())) {
    if (entry.authToken === token) {
      inFlightGets.delete(key);
      entry.controller.abort();
      aborted += 1;
    }
  }
  return aborted;
}

export function setAuthTokenGetter(getter: () => string | null) {
  const prevToken = currentPublishedToken ?? getAuthToken?.() ?? null;
  getAuthToken = getter;
  const nextToken = getter() || null;
  currentPublishedToken = nextToken;
  lastHandledExpiredToken = null;
  if (prevToken && prevToken !== nextToken) {
    abortInFlightGetsForToken(prevToken);
  }
  for (const listener of authTokenChangeListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors during session transition
    }
  }
}

export function getCurrentAuthToken(): string | null {
  return getAuthToken?.() || null;
}

export function hasAuthTokenGetter(): boolean {
  return getAuthToken !== null;
}

export function subscribeAuthTokenChange(listener: () => void): () => void {
  authTokenChangeListeners.add(listener);
  return () => {
    authTokenChangeListeners.delete(listener);
  };
}

export function getAuthTokenChangeListenerCount(): number {
  return authTokenChangeListeners.size;
}

export function setAuthExpiredHandler(handler: () => void) {
  handleAuthExpired = handler;
  lastHandledExpiredToken = null;
}

// In-flight deduplication map for concurrent GET requests (declared above)

export function getInFlightRequestCount(): number {
  return inFlightGets.size;
}

export type NetworkDiagnosticEntry = {
  method: string;
  path: string;
  status: number;
  category: "2xx" | "4xx" | "5xx" | "network" | "timeout" | "cancelled";
  durationMs: number;
  responseBytes: number;
  deduped: boolean;
  retried: boolean;
  timestamp: number;
};

const devNetworkLog: NetworkDiagnosticEntry[] = [];
let currentInFlightAttempts = 0;
let peakInFlightAttempts = 0;

const STATIC_ROUTE_SEGMENTS = new Set([
  "nearby",
  "mine",
  "recent",
  "history",
  "stats",
  "catalogue",
  "me",
  "work-area",
  "location",
  "verify",
  "logout",
  "provider",
  "active",
  "listings",
  "reviews",
  "ratings",
  "apply",
  "accept",
  "reject",
  "cancel",
  "complete",
  "search",
  "reverse-geocode",
]);

function normalizeDiagnosticPath(path: string): string {
  const [pathname = "", query] = path.split("?");
  const segments = pathname.split("/");
  const normalizedSegments = segments.map((seg, idx) => {
    if (!seg) return seg;
    // Redact phone-like segments (+91..., 10+ digits) anywhere
    if (/^\+?\d{7,}$/.test(seg)) return ":phone";
    // Redact UUIDs, pure numeric IDs, or prefixed IDs (usr_..., job_..., etc.)
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg) ||
      /^\d+$/.test(seg) ||
      /^[a-z]{2,6}_[a-z0-9_-]{4,}$/i.test(seg)
    ) {
      return ":id";
    }
    // Redact dynamic resource IDs following known collection segments
    const prev = idx > 0 ? (segments[idx - 1] ?? "") : "";
    if (
      ["jobs", "services", "profiles", "applications", "requests", "notifications", "users", "provider"].includes(prev) &&
      !STATIC_ROUTE_SEGMENTS.has(seg)
    ) {
      return ":id";
    }
    return seg;
  });
  const normalizedPath = normalizedSegments.join("/");
  if (!query) return normalizedPath;
  const paramKeys = Array.from(
    new Set(
      query
        .split("&")
        .map((pair) => pair.split("=")[0]?.trim())
        .filter(Boolean),
    ),
  ).sort();
  return paramKeys.length > 0 ? `${normalizedPath}?${paramKeys.join("&")}` : normalizedPath;
}

function recordDevNetworkMetric(entry: NetworkDiagnosticEntry) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    devNetworkLog.push({
      ...entry,
      path: normalizeDiagnosticPath(entry.path),
    });
    if (devNetworkLog.length > 250) devNetworkLog.shift();
  }
}

export function getNetworkDiagnosticsSummary() {
  if (typeof __DEV__ === "undefined" || !__DEV__) {
    return null;
  }
  const byEndpoint: Record<
    string,
    { count: number; attempts: number; deduped: number; retries: number; failures: number; totalMs: number; totalBytes: number }
  > = {};
  const statusCategories: Record<NetworkDiagnosticEntry["category"], number> = {
    "2xx": 0,
    "4xx": 0,
    "5xx": 0,
    network: 0,
    timeout: 0,
    cancelled: 0,
  };

  let actualAttempts = 0;
  let dedupedRequests = 0;
  let retriedRequests = 0;
  let cancelledRequests = 0;
  let timeoutRequests = 0;
  let failedRequests = 0;

  for (const item of devNetworkLog) {
    const key = `${item.method} ${item.path}`;
    const bucket = (byEndpoint[key] ??= {
      count: 0,
      attempts: 0,
      deduped: 0,
      retries: 0,
      failures: 0,
      totalMs: 0,
      totalBytes: 0,
    });
    bucket.count += 1;
    if (item.deduped) {
      bucket.deduped += 1;
      dedupedRequests += 1;
    } else {
      bucket.attempts += 1;
      actualAttempts += 1;
    }
    if (item.retried) {
      bucket.retries += 1;
      retriedRequests += 1;
    }
    if (item.category === "cancelled") cancelledRequests += 1;
    if (item.category === "timeout") timeoutRequests += 1;
    if (!item.deduped) {
      statusCategories[item.category] += 1;
    }

    if (item.category !== "2xx" && !item.deduped) {
      bucket.failures += 1;
      failedRequests += 1;
    }
    bucket.totalMs += item.durationMs;
    bucket.totalBytes += item.responseBytes;
  }

  return {
    totalRequests: devNetworkLog.filter((e) => !e.retried).length,
    actualAttempts,
    dedupedRequests,
    retriedRequests,
    cancelledRequests,
    timeoutRequests,
    failedRequests,
    currentInFlight: currentInFlightAttempts,
    peakInFlight: peakInFlightAttempts,
    statusCategories,
    byEndpoint,
  };
}

export function resetNetworkDiagnostics() {
  devNetworkLog.length = 0;
  currentInFlightAttempts = 0;
  peakInFlightAttempts = 0;
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return numeric;
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, Math.ceil((parsedDate - Date.now()) / 1000));
  }
  return undefined;
}

function isRetryableGetFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.isCancelled) return false;
  if (error.isNetworkError || error.isTimeout) return true;
  if (error.status === 408 || error.status === 429) return true;
  if (error.status === 502 || error.status === 503 || error.status === 504) return true;
  if (error.code === "SERVICE_UNAVAILABLE" && (error.status === undefined || error.status >= 502)) {
    return true;
  }
  return false;
}

function computeRetryDelayMs(error: ApiError, attempt: number): number | null {
  if (typeof error.retryAfter === "number" && Number.isFinite(error.retryAfter) && error.retryAfter > 0) {
    const requestedMs = error.retryAfter * 1000;
    // Never retry prematurely before a valid server Retry-After deadline; if it exceeds
    // our interactive retry budget, surface the rate-limit/unavailable error immediately.
    if (requestedMs > MAX_RETRY_DELAY_MS) {
      return null;
    }
    return requestedMs;
  }
  const baseDelay = Math.min(1_000, 200 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 100);
  return baseDelay + jitter;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new ApiError("Request was cancelled.", "REQUEST_CANCELLED"));
  }
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError("Request was cancelled.", "REQUEST_CANCELLED"));
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

async function executeSingleAttempt<T>(
  base: string,
  path: string,
  body: unknown,
  reqMethod: string,
  token: string | null,
  options: ApiRequestOptions | undefined,
  retried: boolean,
): Promise<T> {
  const startedAt = Date.now();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let response: Response;

  currentInFlightAttempts += 1;
  if (currentInFlightAttempts > peakInFlightAttempts) {
    peakInFlightAttempts = currentInFlightAttempts;
  }

  try {
    response = await fetchWithTimeout(
      `${base}${path}`,
      {
        method: reqMethod,
        headers: {
          "Content-Type": "application/json",
          ...(options?.headers ?? {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        redirect: "error",
      },
      timeoutMs,
      options?.signal,
    );
  } catch (error) {
    currentInFlightAttempts = Math.max(0, currentInFlightAttempts - 1);
    if (error instanceof RequestAbortedError) {
      recordDevNetworkMetric({
        method: reqMethod,
        path,
        status: 0,
        category: "cancelled",
        durationMs: Date.now() - startedAt,
        responseBytes: 0,
        deduped: false,
        retried,
        timestamp: startedAt,
      });
      throw new ApiError("Request was cancelled.", "REQUEST_CANCELLED");
    }
    if (error instanceof RequestTimeoutError) {
      recordDevNetworkMetric({
        method: reqMethod,
        path,
        status: 408,
        category: "timeout",
        durationMs: Date.now() - startedAt,
        responseBytes: 0,
        deduped: false,
        retried,
        timestamp: startedAt,
      });
      throw new ApiError(
        "The request took too long. Please check your connection and try again.",
        "REQUEST_TIMEOUT",
        undefined,
        undefined,
        408,
      );
    }
    recordDevNetworkMetric({
      method: reqMethod,
      path,
      status: 0,
      category: "network",
      durationMs: Date.now() - startedAt,
      responseBytes: 0,
      deduped: false,
      retried,
      timestamp: startedAt,
    });
    console.error(`[API Network Error] ${reqMethod} ${path}:`, error);
    throw new ApiError("Check your connection and try again.", "NETWORK_ERROR");
  }

  currentInFlightAttempts = Math.max(0, currentInFlightAttempts - 1);

  let rawText = "";
  let result: any;
  try {
    if (typeof response.text === "function") {
      rawText = await response.text();
      result = JSON.parse(rawText);
    } else {
      result = await response.json();
      rawText = JSON.stringify(result);
    }
  } catch {
    const category = response.status >= 500 ? "5xx" : response.status >= 400 ? "4xx" : "5xx";
    recordDevNetworkMetric({
      method: reqMethod,
      path,
      status: response.status,
      category,
      durationMs: Date.now() - startedAt,
      responseBytes: rawText.length,
      deduped: false,
      retried,
      timestamp: startedAt,
    });
    console.error(`[API Invalid JSON] ${reqMethod} ${path} ${response.status}`);
    const retryAfter = parseRetryAfterSeconds(response.headers?.get?.("Retry-After") ?? null);
    throw new ApiError(
      "The service is temporarily unavailable. Please try again.",
      "SERVICE_UNAVAILABLE",
      retryAfter,
      undefined,
      response.status,
    );
  }

  const category = response.status >= 500 ? "5xx" : response.status >= 400 ? "4xx" : "2xx";
  recordDevNetworkMetric({
    method: reqMethod,
    path,
    status: response.status,
    category,
    durationMs: Date.now() - startedAt,
    responseBytes: rawText.length,
    deduped: false,
    retried,
    timestamp: startedAt,
  });

  if (!response.ok || !result.success) {
    const requestId = result?.requestId ?? response.headers?.get?.("X-Request-Id") ?? undefined;
    const retryAfter =
      result?.error?.retryAfter ??
      parseRetryAfterSeconds(response.headers?.get?.("Retry-After") ?? null);
    console.warn(
      `[API Error ${response.status}] ${reqMethod} ${path}${requestId ? ` [request ${requestId}]` : ""}:`,
      result?.error?.message ?? "Failed",
    );

    // Handle 401 - session expired (single-flight per expired token)
    // IMPORTANT: Only trigger logout if this is NOT an auth verification endpoint
    const currentAuthToken = getAuthToken?.() || null;
    if (!currentAuthToken) {
      lastHandledExpiredToken = null;
    }
    if (
      response.status === 401 &&
      token &&
      token === currentAuthToken &&
      token !== lastHandledExpiredToken &&
      handleAuthExpired &&
      !path.includes("/auth/verify") &&
      !path.includes("/auth/logout")
    ) {
      lastHandledExpiredToken = token;
      console.log("[API Auth Expired] Triggering logout handler");
      handleAuthExpired();
    }
    throw new ApiError(
      result?.error?.message ?? "Something went wrong. Please try again.",
      result?.error?.code ?? "UNKNOWN",
      retryAfter,
      requestId,
      response.status,
    );
  }

  console.log(`[API 200] ${reqMethod} ${path}`);
  return result.data as T;
}

async function executeApi<T>(
  base: string,
  path: string,
  body: unknown,
  reqMethod: string,
  token: string | null,
  options?: ApiRequestOptions,
  usedGlobalAuth?: boolean,
): Promise<T> {
  const maxRetries =
    reqMethod === "GET"
      ? Math.max(0, Math.min(options?.retries ?? DEFAULT_GET_RETRIES, MAX_GET_RETRIES))
      : 0;

  let attempt = 0;
  while (true) {
    try {
      return await executeSingleAttempt<T>(base, path, body, reqMethod, token, options, attempt > 0);
    } catch (error) {
      if (attempt >= maxRetries || !isRetryableGetFailure(error)) {
        throw error;
      }
      const delayMs = computeRetryDelayMs(error as ApiError, attempt);
      if (delayMs === null) {
        throw error;
      }
      attempt += 1;
      await sleepWithSignal(delayMs, options?.signal);
      if (usedGlobalAuth && token !== (getAuthToken?.() || null)) {
        throw new ApiError("Session changed. Please try again.", "REQUEST_CANCELLED");
      }
    }
  }
}

function buildGetDedupeKey(
  base: string,
  path: string,
  token: string | null,
  options?: ApiRequestOptions,
): string {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = Math.max(0, Math.min(options?.retries ?? DEFAULT_GET_RETRIES, MAX_GET_RETRIES));
  const headers = options?.headers;
  const headerPart = headers
    ? Object.entries(headers)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => [k.toLowerCase(), v] as const)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join("&")
    : "";
  return `${base}:${token || "anon"}:${path}:t=${timeoutMs}:r=${retries}${headerPart ? `:${headerPart}` : ""}`;
}

function attachConsumerToInFlight<T>(
  dedupeKey: string,
  entry: InFlightEntry,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted || entry.controller.signal.aborted) {
    return Promise.reject(new ApiError("Request was cancelled.", "REQUEST_CANCELLED"));
  }

  const consumerId = Symbol("api-consumer");
  entry.consumers.add(consumerId);

  if (!signal) {
    return (entry.promise as Promise<T>).finally(() => {
      entry.consumers.delete(consumerId);
    });
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const onAbort = () => {
      if (settled) return;
      settled = true;
      entry.consumers.delete(consumerId);
      if (entry.consumers.size === 0) {
        if (inFlightGets.get(dedupeKey) === entry) {
          inFlightGets.delete(dedupeKey);
        }
        entry.controller.abort();
      }
      reject(new ApiError("Request was cancelled.", "REQUEST_CANCELLED"));
    };

    signal.addEventListener("abort", onAbort, { once: true });

    (entry.promise as Promise<T>).then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        entry.consumers.delete(consumerId);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        entry.consumers.delete(consumerId);
        reject(err);
      },
    );
  });
}

export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
  tokenOverride?: string | null,
  options?: ApiRequestOptions,
): Promise<T> {
  if (options?.signal?.aborted) {
    throw new ApiError("Request was cancelled.", "REQUEST_CANCELLED");
  }

  const base = apiBaseUrl();
  const usedGlobalAuth = tokenOverride === undefined;
  const token = usedGlobalAuth ? (getAuthToken?.() || null) : tokenOverride;
  const reqMethod = method ?? (body ? "POST" : "GET");

  if (reqMethod === "GET") {
    const dedupeKey = buildGetDedupeKey(base, path, token, options);
    const pending = inFlightGets.get(dedupeKey);
    if (pending && !pending.controller.signal.aborted) {
      recordDevNetworkMetric({
        method: reqMethod,
        path,
        status: 200,
        category: "2xx",
        durationMs: 0,
        responseBytes: 0,
        deduped: true,
        retried: false,
        timestamp: Date.now(),
      });
      return attachConsumerToInFlight<T>(dedupeKey, pending, options?.signal);
    }

    const sharedController = new AbortController();
    const entry: InFlightEntry = {
      promise: Promise.resolve(),
      controller: sharedController,
      consumers: new Set<symbol>(),
      authToken: token,
    };

    const sharedOptions: ApiRequestOptions = {
      ...options,
      signal: sharedController.signal,
    };

    entry.promise = executeApi<T>(base, path, body, reqMethod, token, sharedOptions, usedGlobalAuth).finally(() => {
      if (inFlightGets.get(dedupeKey) === entry) {
        inFlightGets.delete(dedupeKey);
      }
    });

    inFlightGets.set(dedupeKey, entry);
    return attachConsumerToInFlight<T>(dedupeKey, entry, options?.signal);
  }

  return executeApi<T>(base, path, body, reqMethod, token, options, usedGlobalAuth);
}
