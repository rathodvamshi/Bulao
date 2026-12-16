import { apiBaseUrl } from "./config";
import { fetchWithTimeout } from "./network";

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
}

// Global auth context getter - will be set by AuthProvider
let getAuthToken: (() => string | null) | null = null;
let handleAuthExpired: (() => void) | null = null;

export function setAuthTokenGetter(getter: () => string | null) {
  getAuthToken = getter;
}

export function setAuthExpiredHandler(handler: () => void) {
  handleAuthExpired = handler;
}

// In-flight deduplication map for concurrent GET requests
const inFlightGets = new Map<string, Promise<any>>();

export type NetworkDiagnosticEntry = {
  method: string;
  path: string;
  status: number;
  durationMs: number;
  responseBytes: number;
  deduped: boolean;
  timestamp: number;
};

const devNetworkLog: NetworkDiagnosticEntry[] = [];

function recordDevNetworkMetric(entry: NetworkDiagnosticEntry) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    devNetworkLog.push(entry);
    if (devNetworkLog.length > 250) devNetworkLog.shift();
  }
}

export function getNetworkDiagnosticsSummary() {
  if (typeof __DEV__ === "undefined" || !__DEV__) {
    return null;
  }
  const byEndpoint: Record<string, { count: number; deduped: number; failures: number; totalMs: number; totalBytes: number }> = {};
  for (const item of devNetworkLog) {
    const key = `${item.method} ${item.path.split("?")[0]}`;
    const bucket = (byEndpoint[key] ??= { count: 0, deduped: 0, failures: 0, totalMs: 0, totalBytes: 0 });
    bucket.count += 1;
    if (item.deduped) bucket.deduped += 1;
    if (item.status >= 400 || item.status === 0) bucket.failures += 1;
    bucket.totalMs += item.durationMs;
    bucket.totalBytes += item.responseBytes;
  }
  return {
    totalRequests: devNetworkLog.length,
    dedupedRequests: devNetworkLog.filter((e) => e.deduped).length,
    failedRequests: devNetworkLog.filter((e) => e.status >= 400 || e.status === 0).length,
    byEndpoint,
  };
}

export function resetNetworkDiagnostics() {
  devNetworkLog.length = 0;
}

async function executeApi<T>(
  base: string,
  path: string,
  body: unknown,
  reqMethod: string,
  token: string | null,
): Promise<T> {
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${base}${path}`,
      {
        method: reqMethod,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        redirect: "error",
      },
      20000,
    );
  } catch (error) {
    recordDevNetworkMetric({
      method: reqMethod,
      path,
      status: 0,
      durationMs: Date.now() - startedAt,
      responseBytes: 0,
      deduped: false,
      timestamp: startedAt,
    });
    console.error(`[API Network Error] ${reqMethod} ${path}:`, error);
    throw new ApiError("Check your connection and try again.", "NETWORK_ERROR");
  }

  let rawText = "";
  let result;
  try {
    if (typeof response.text === "function") {
      rawText = await response.text();
      result = JSON.parse(rawText);
    } else {
      result = await response.json();
      rawText = JSON.stringify(result);
    }
  } catch {
    recordDevNetworkMetric({
      method: reqMethod,
      path,
      status: response.status,
      durationMs: Date.now() - startedAt,
      responseBytes: rawText.length,
      deduped: false,
      timestamp: startedAt,
    });
    console.error(`[API Invalid JSON] ${reqMethod} ${path} ${response.status}`);
    throw new ApiError(
      "The service is temporarily unavailable. Please try again.",
      "SERVICE_UNAVAILABLE",
    );
  }

  recordDevNetworkMetric({
    method: reqMethod,
    path,
    status: response.status,
    durationMs: Date.now() - startedAt,
    responseBytes: rawText.length,
    deduped: false,
    timestamp: startedAt,
  });

  if (!response.ok || !result.success) {
    const requestId = result?.requestId ?? response.headers.get("X-Request-Id") ?? undefined;
    console.warn(
      `[API Error ${response.status}] ${reqMethod} ${path}${requestId ? ` [request ${requestId}]` : ""}:`,
      result?.error?.message ?? "Failed",
    );

    // Handle 401 - session expired
    // IMPORTANT: Only trigger logout if this is NOT an auth verification endpoint
    if (
      response.status === 401 &&
      token &&
      token === getAuthToken?.() &&
      handleAuthExpired &&
      !path.includes("/auth/verify") &&
      !path.includes("/auth/logout")
    ) {
      console.log("[API Auth Expired] Triggering logout handler");
      handleAuthExpired();
    }
    throw new ApiError(
      result.error?.message ?? "Something went wrong. Please try again.",
      result.error?.code ?? "UNKNOWN",
      result.error?.retryAfter,
      requestId,
      response.status,
    );
  }

  console.log(`[API 200] ${reqMethod} ${path}`);
  return result.data as T;
}

export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
  tokenOverride?: string | null,
): Promise<T> {
  const base = apiBaseUrl();
  const token = tokenOverride !== undefined ? tokenOverride : (getAuthToken?.() || null);
  const reqMethod = method ?? (body ? "POST" : "GET");

  if (reqMethod === "GET") {
    const dedupeKey = `${token || "anon"}:${path}`;
    const pending = inFlightGets.get(dedupeKey);
    if (pending) {
      recordDevNetworkMetric({
        method: reqMethod,
        path,
        status: 200,
        durationMs: 0,
        responseBytes: 0,
        deduped: true,
        timestamp: Date.now(),
      });
      return pending as Promise<T>;
    }
    const promise = executeApi<T>(base, path, body, reqMethod, token).finally(() => {
      inFlightGets.delete(dedupeKey);
    });
    inFlightGets.set(dedupeKey, promise);
    return promise;
  }

  return executeApi<T>(base, path, body, reqMethod, token);
}
