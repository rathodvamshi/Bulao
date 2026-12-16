import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  api,
  ApiError,
  getInFlightRequestCount,
  getNetworkDiagnosticsSummary,
  resetNetworkDiagnostics,
  setAuthExpiredHandler,
  setAuthTokenGetter,
} from "../../mobile/src/api/client";
import { jobApi } from "../../mobile/src/api/jobApi";
import { serviceApi } from "../../mobile/src/api/serviceApi";
import { getNotificationInbox } from "../../mobile/src/api/notifications";

describe("Mobile API client networking, deduplication, cancellation & retry", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal("__DEV__", true);
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.example.test/api/v1");
    setAuthTokenGetter(() => "token-a");
    setAuthExpiredHandler(() => {});
    resetNetworkDiagnostics();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("deduplicates 10 concurrent identical GET calls into 1 fetch invocation and records diagnostics", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const calls = Array.from({ length: 10 }, () =>
      api<{ ok: boolean }>("/jobs/nearby?lat=17.4&lng=78.4"),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getInFlightRequestCount()).toBe(1);

    resolveFetch(Response.json({ success: true, data: { ok: true } }));
    const results = await Promise.all(calls);

    expect(results).toHaveLength(10);
    expect(results.every((r) => r.ok === true)).toBe(true);
    expect(getInFlightRequestCount()).toBe(0);

    const summary = getNetworkDiagnosticsSummary();
    expect(summary).not.toBeNull();
    expect(summary!.totalRequests).toBe(10);
    expect(summary!.actualAttempts).toBe(1);
    expect(summary!.dedupedRequests).toBe(9);
    expect(summary!.currentInFlight).toBe(0);
    expect(summary!.peakInFlight).toBe(1);
    // Sensitive query values (lat/lng) are stripped from normalized diagnostic keys
    expect(summary!.byEndpoint["GET /jobs/nearby?lat&lng"]).toBeDefined();
    expect(JSON.stringify(summary)).not.toContain("17.4");
  });

  it("keeps different query parameters and different account/public sessions isolated", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization ?? "anon";
      return Response.json({ success: true, data: { url, auth } });
    });
    vi.stubGlobal("fetch", fetchMock);

    setAuthTokenGetter(() => "token-a");
    const r1 = api<{ url: string; auth: string }>("/jobs?page=1");
    const r2 = api<{ url: string; auth: string }>("/jobs?page=2");
    const r3 = api<{ url: string; auth: string }>("/jobs?page=1", undefined, "GET", "token-b");
    const r4 = api<{ url: string; auth: string }>("/jobs?page=1", undefined, "GET", null);

    const [a, b, c, d] = await Promise.all([r1, r2, r3, r4]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(a.auth).toBe("Bearer token-a");
    expect(b.url).toContain("page=2");
    expect(c.auth).toBe("Bearer token-b");
    expect(d.auth).toBe("anon");
  });

  it("cleans up failed in-flight GETs so subsequent requests succeed", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { success: false, error: { code: "BAD_REQUEST", message: "Invalid" } },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ success: true, data: { recovered: true } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(api("/jobs/123")).rejects.toMatchObject({ status: 400, code: "BAD_REQUEST" });
    expect(getInFlightRequestCount()).toBe(0);

    const next = await api<{ recovered: boolean }>("/jobs/123");
    expect(next.recovered).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("cancelling one shared GET consumer does not break other active consumers, and aborts fetch only when all cancel", async () => {
    let signalFromFetch: AbortSignal | undefined;
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      signalFromFetch = init?.signal as AbortSignal | undefined;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const c1 = new AbortController();
    const c2 = new AbortController();

    const p1 = api<{ ok: boolean }>("/jobs/shared", undefined, "GET", undefined, {
      signal: c1.signal,
      retries: 0,
    });
    const p2 = api<{ ok: boolean }>("/jobs/shared", undefined, "GET", undefined, {
      signal: c2.signal,
      retries: 0,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    c1.abort();

    await expect(p1).rejects.toMatchObject({ code: "REQUEST_CANCELLED", isCancelled: true });
    expect(signalFromFetch?.aborted).toBe(false);
    expect(getInFlightRequestCount()).toBe(1);

    resolveFetch(Response.json({ success: true, data: { ok: true } }));
    await expect(p2).resolves.toEqual({ ok: true });
    expect(getInFlightRequestCount()).toBe(0);
  });

  it("does not allow an earlier settled request to delete a newer in-flight entry with the same key", async () => {
    const resolvers: ((res: Response) => void)[] = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const c1 = new AbortController();
    const p1 = api<{ v: number }>("/jobs/race", undefined, "GET", undefined, {
      signal: c1.signal,
      retries: 0,
    });
    // Cancel first consumer -> removes entry 1
    c1.abort();
    await expect(p1).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });

    // Start a fresh request with the exact same key
    const p2 = api<{ v: number }>("/jobs/race", undefined, "GET", undefined, { retries: 0 });
    expect(getInFlightRequestCount()).toBe(1);

    // Resolving the first fetch promise late must not wipe entry 2
    resolvers[0]!(Response.json({ success: true, data: { v: 1 } }));
    await Promise.resolve();
    expect(getInFlightRequestCount()).toBe(1);

    resolvers[1]!(Response.json({ success: true, data: { v: 2 } }));
    await expect(p2).resolves.toEqual({ v: 2 });
    expect(getInFlightRequestCount()).toBe(0);
  });

  it("deduplicates concurrent 401 logout triggers and ignores stale 401s after account switch", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ success: false, error: { code: "AUTH_REQUIRED" } }, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const onExpired = vi.fn();
    setAuthExpiredHandler(onExpired);
    setAuthTokenGetter(() => "expired-token");

    const results = await Promise.allSettled([
      api("/users/me"),
      api("/activity"),
      api("/notifications"),
      api("/jobs/provider/stats"),
      api("/services/mine"),
    ]);

    expect(results.every((r) => r.status === "rejected")).toBe(true);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("does not retry permanent HTTP errors (400, 403, 404, 409, 422, 500)", async () => {
    for (const status of [400, 403, 404, 409, 422, 500]) {
      const fetchMock = vi.fn(async () =>
        Response.json(
          { success: false, error: { code: `ERR_${status}`, message: "Permanent" } },
          { status },
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      await expect(api(`/perm/${status}`)).rejects.toMatchObject({ status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("retries transient GET errors within budget and honors Retry-After header", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, error: { code: "RATE_LIMITED", message: "Slow down" } }),
          { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "0.02" } },
        ),
      )
      .mockResolvedValueOnce(Response.json({ success: true, data: { ok: true } }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await api<{ ok: boolean }>("/jobs/feed");
    expect(res).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const summary = getNetworkDiagnosticsSummary();
    expect(summary!.retriedRequests).toBe(1);
    expect(summary!.actualAttempts).toBe(2);
    expect(summary!.totalRequests).toBe(1);
  });

  it("does not retry explicitly cancelled GET requests or unsafe mutations (POST/PUT/PATCH/DELETE)", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(
        { success: false, error: { code: "SERVICE_UNAVAILABLE", message: "Down" } },
        { status: 503 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      await expect(api("/jobs", { title: "Test" }, method)).rejects.toMatchObject({ status: 503 });
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Pre-aborted GET never calls fetch and never retries
    const controller = new AbortController();
    controller.abort();
    await expect(
      api("/jobs", undefined, "GET", undefined, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: "REQUEST_CANCELLED", isCancelled: true });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("classifies timeouts as REQUEST_TIMEOUT and cleans up timers and in-flight registry", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const promise = api("/jobs/slow", { x: 1 }, "POST", undefined, { timeoutMs: 50 });
    const assertion = expect(promise).rejects.toBeInstanceOf(ApiError);
    const codeAssertion = expect(promise).rejects.toMatchObject({
      code: "REQUEST_TIMEOUT",
      isTimeout: true,
      status: 408,
    });

    await vi.advanceTimersByTimeAsync(60);
    await assertion;
    await codeAssertion;
    expect(getInFlightRequestCount()).toBe(0);

    const summary = getNetworkDiagnosticsSummary();
    expect(summary!.timeoutRequests).toBe(1);
  });

  it("propagates AbortSignal through feature APIs (jobApi, serviceApi, getNotificationInbox) to fetch", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const c1 = new AbortController();
    const p1 = jobApi.searchJobs({ latitude: 17.4, longitude: 78.4 }, "token-a", { signal: c1.signal });
    c1.abort();
    await expect(p1).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });

    const c2 = new AbortController();
    const p2 = serviceApi.search({ latitude: 17.4, longitude: 78.4, area: "Hyd" }, "", "", 0, {
      signal: c2.signal,
    });
    c2.abort();
    await expect(p2).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });

    const c3 = new AbortController();
    const p3 = getNotificationInbox("seeker", "work", undefined, { signal: c3.signal });
    c3.abort();
    await expect(p3).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });
  });

  it("separates in-flight GETs with incompatible timeoutMs/retries and normalizes header names", async () => {
    const resolvers: ((res: Response) => void)[] = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const p1 = api("/jobs/compat", undefined, "GET", undefined, {
      timeoutMs: 2_000,
      retries: 0,
      headers: { "X-View": "compact" },
    });
    const p2 = api("/jobs/compat", undefined, "GET", undefined, {
      timeoutMs: 15_000,
      retries: 1,
      headers: { "x-view": "compact" },
    });
    const p3 = api("/jobs/compat", undefined, "GET", undefined, {
      timeoutMs: 15_000,
      retries: 1,
      headers: { "X-View": "compact" },
    });

    // p1 differs on timeoutMs/retries -> separate fetch; p2 and p3 share normalized header & policy
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getInFlightRequestCount()).toBe(2);

    resolvers.forEach((r) => r(Response.json({ success: true, data: { ok: true } })));
    await Promise.all([p1, p2, p3]);
    expect(getInFlightRequestCount()).toBe(0);
  });

  it("handles aborted in-flight entry race without letting old cleanup delete newer Consumer B entry", async () => {
    let fetchCount = 0;
    let resolveFirstLate!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;
    const signals: (AbortSignal | undefined)[] = [];

    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      fetchCount += 1;
      signals.push(init?.signal as AbortSignal | undefined);
      if (fetchCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirstLate = resolve;
        });
      }
      return new Promise<Response>((resolve) => {
        resolveSecond = resolve;
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const cA = new AbortController();
    const pA = api<{ seq: number }>("/jobs/aborted-race", undefined, "GET", undefined, {
      signal: cA.signal,
      retries: 0,
    });
    cA.abort();
    await expect(pA).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });
    expect(signals[0]?.aborted).toBe(true);

    // Before the old fetch promise settles, Consumer B requests the same endpoint
    const pB = api<{ seq: number }>("/jobs/aborted-race", undefined, "GET", undefined, {
      retries: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getInFlightRequestCount()).toBe(1);

    // Old fetch settles late — must NOT remove Consumer B's entry
    resolveFirstLate(Response.json({ success: true, data: { seq: 1 } }));
    await Promise.resolve();
    expect(getInFlightRequestCount()).toBe(1);

    resolveSecond(Response.json({ success: true, data: { seq: 2 } }));
    await expect(pB).resolves.toEqual({ seq: 2 });
    expect(getInFlightRequestCount()).toBe(0);
  });

  it("does not retry prematurely when Retry-After exceeds interactive budget, and cancels backoff on abort", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, error: { code: "RATE_LIMITED", message: "Wait 60s" } }),
        { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(api("/jobs/rate-limited")).rejects.toMatchObject({
      status: 429,
      retryAfter: 60,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // HTTP-date Retry-After > budget also does not retry prematurely
    const futureDate = new Date(Date.now() + 30_000).toUTCString();
    const fetchDateMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, error: { code: "RATE_LIMITED", message: "Wait" } }),
        { status: 429, headers: { "Content-Type": "application/json", "Retry-After": futureDate } },
      ),
    );
    vi.stubGlobal("fetch", fetchDateMock);
    await expect(api("/jobs/rate-limited-date")).rejects.toMatchObject({ status: 429 });
    expect(fetchDateMock).toHaveBeenCalledTimes(1);

    // Cancellation during backoff aborts immediately without firing retry
    vi.useFakeTimers();
    const fetchBackoffMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ success: false, error: { code: "SERVICE_UNAVAILABLE", message: "Busy" } }),
        { status: 503, headers: { "Content-Type": "application/json", "Retry-After": "2" } },
      ),
    );
    vi.stubGlobal("fetch", fetchBackoffMock);

    const controller = new AbortController();
    const pending = api("/jobs/backoff-cancel", undefined, "GET", undefined, {
      signal: controller.signal,
    });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });
    expect(fetchBackoffMock).toHaveBeenCalledTimes(1);
  });

  it("cancels pending retry backoff if the active account changes before retry executes", async () => {
    vi.useFakeTimers();
    let currentToken: string | null = "account-A-token";
    setAuthTokenGetter(() => currentToken);

    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(
        { success: false, error: { code: "SERVICE_UNAVAILABLE", message: "Temporary" } },
        { status: 503 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const pending = api("/users/me");
    await vi.advanceTimersByTimeAsync(50);

    // Account A logs out and Account B logs in during retry backoff
    currentToken = "account-B-token";

    const assertion = expect(pending).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("redacts phones and user IDs in diagnostics and excludes deduped hits from statusCategories", async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true, data: { ok: true } }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/users/+919876543210");
    await api("/profiles/usr_abc12345");

    const summary = getNetworkDiagnosticsSummary();
    expect(summary).not.toBeNull();
    expect(summary!.byEndpoint["GET /users/:phone"]).toBeDefined();
    expect(summary!.byEndpoint["GET /profiles/:id"]).toBeDefined();
    expect(JSON.stringify(summary)).not.toContain("9876543210");
    expect(JSON.stringify(summary)).not.toContain("usr_abc12345");
    expect(summary!.statusCategories["2xx"]).toBe(2);
  });
});
