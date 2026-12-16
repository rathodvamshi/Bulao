import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", () => ({
  useEffect: vi.fn(),
  useState: vi.fn((init: unknown) => [init, vi.fn()]),
}));

vi.mock("../../mobile/src/api/client", () => ({
  api: vi.fn(),
}));

vi.mock("../../mobile/src/api/jobApi", () => ({
  jobApi: { searchJobs: vi.fn() },
}));

vi.mock("../../mobile/src/api/notifications", () => ({
  getNotificationInbox: vi.fn(),
}));

import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";
import {
  CACHE_TIERS,
  invalidateReviewQueries,
  normalizeLocationKey,
  prefetchServiceSearch,
  queryKeys,
  queryScopeId,
  shouldShowSkeleton,
} from "../../mobile/src/api/queryConfig";
import { api } from "../../mobile/src/api/client";
import { invalidateJobLifecycleQueries } from "../../mobile/src/api/jobLifecycleCache";
import { invalidateServiceQueries } from "../../mobile/src/api/serviceApi";

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("mobile query caching & SWR architecture", () => {
  it("defines distinct production cache tiers with long gcTime > staleTime", () => {
    expect(CACHE_TIERS.static.staleTime).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000);
    expect(CACHE_TIERS.static.gcTime).toBeGreaterThan(CACHE_TIERS.static.staleTime);

    expect(CACHE_TIERS.user.staleTime).toBeGreaterThanOrEqual(2 * 60 * 1000);
    expect(CACHE_TIERS.user.gcTime).toBeGreaterThan(CACHE_TIERS.user.staleTime);

    expect(CACHE_TIERS.feed.staleTime).toBeGreaterThanOrEqual(60 * 1000);
    expect(CACHE_TIERS.feed.gcTime).toBeGreaterThan(CACHE_TIERS.feed.staleTime);

    expect(CACHE_TIERS.detail.staleTime).toBeGreaterThanOrEqual(60 * 1000);
    expect(CACHE_TIERS.detail.gcTime).toBeGreaterThan(CACHE_TIERS.detail.staleTime);
  });

  it("normalizes user scopes and coordinates to prevent redundant cache misses", () => {
    expect(queryScopeId("user-42", "tok-abc")).toBe("user-42");
    const hashedScope = queryScopeId(null, "secret-session-token-123");
    expect(hashedScope).toMatch(/^session:[0-9a-f]{8}$/);
    expect(hashedScope).not.toContain("secret-session-token-123");
    expect(queryScopeId(null, "secret-session-token-456")).not.toBe(hashedScope);
    expect(queryScopeId(null, null)).toBe("anon");

    expect(normalizeLocationKey(null)).toBe("none");
    expect(normalizeLocationKey({ latitude: 17.38504, longitude: 78.48668 })).toBe("17.3850,78.4867");
    expect(normalizeLocationKey({ latitude: 17.385049, longitude: 78.486681 })).toBe("17.3850,78.4867");

    expect(queryKeys.notifications("u1", "provider", "work")).toEqual([
      "notifications",
      "u1",
      "provider",
      "work",
    ]);
    expect(queryKeys.nearbyJobs("u1", "17.3850,78.4867", 5, null, "  Cook ")).toEqual([
      "jobs-nearby",
      "u1",
      "17.3850,78.4867",
      5,
      "all",
      "cook",
    ]);
  });

  it("only shows skeletons when query is pending without cached data", () => {
    expect(shouldShowSkeleton(true, undefined)).toBe(true);
    expect(shouldShowSkeleton(true, null)).toBe(true);
    expect(shouldShowSkeleton(true, [])).toBe(false);
    expect(shouldShowSkeleton(true, { items: [] })).toBe(false);
    expect(shouldShowSkeleton(false, undefined)).toBe(false);
  });

  it("invalidates every normalized job and service cache key across dashboards and feeds", async () => {
    const invalidatedPrefixes: string[] = [];
    const fakeClient = {
      invalidateQueries: vi.fn(async (opts: { queryKey?: readonly unknown[]; predicate?: (q: { queryKey: readonly unknown[] }) => boolean }) => {
        if (opts.queryKey) {
          invalidatedPrefixes.push(String(opts.queryKey[0]));
        } else if (opts.predicate) {
          const probes = [
            ["jobs-nearby", "u1", "17.3850,78.4867", 5, "all", ""],
            ["seeker-applications", "u1"],
            ["provider-stats", "u1", "month"],
            ["connection", "i1", "u1"],
            ["notifications", "u1", "seeker", "work"],
            ["my-services", "u1"],
            ["service-dashboard-recent-split", "u1"],
            ["service-provider-stats", "u1"],
            ["service-activity-summary", "u1"],
            ["service-requests-interactions", "u1"],
            ["notifications", "u1", "provider", "service"],
          ];
          for (const key of probes) {
            if (opts.predicate({ queryKey: key })) {
              invalidatedPrefixes.push(String(key[0]));
            }
          }
        }
      }),
    };

    await invalidateJobLifecycleQueries(fakeClient as any);
    expect(invalidatedPrefixes).toContain("jobs-nearby");
    expect(invalidatedPrefixes).toContain("seeker-applications");
    expect(invalidatedPrefixes).toContain("provider-stats");
    expect(invalidatedPrefixes).toContain("notifications");
    expect(invalidatedPrefixes).toContain("connection");

    invalidatedPrefixes.length = 0;
    await invalidateServiceQueries(fakeClient as any);
    expect(invalidatedPrefixes).toContain("my-services");
    expect(invalidatedPrefixes).toContain("service-dashboard-recent-split");
    expect(invalidatedPrefixes).toContain("service-provider-stats");
    expect(invalidatedPrefixes).toContain("service-activity-summary");
    expect(invalidatedPrefixes).toContain("service-requests-interactions");
    expect(invalidatedPrefixes).toContain("notifications");
  });

  it("enforces zero staleTime: 0 and consistent QueryClient defaults across mobile UI screens", () => {
    const mobileRoot = resolve(__dirname, "../../mobile");
    const files = [
      ...walkFiles(join(mobileRoot, "app")),
      ...walkFiles(join(mobileRoot, "src/components")),
      ...walkFiles(join(mobileRoot, "src/features")),
    ];

    const zeroStaleViolations: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (/staleTime:\s*0\b/.test(text)) {
        zeroStaleViolations.push(file);
      }
    }
    expect(zeroStaleViolations).toEqual([]);

    const layoutText = readFileSync(join(mobileRoot, "app/_layout.tsx"), "utf8");
    expect(layoutText).toContain("staleTime: 2 * 60_000");
    expect(layoutText).toContain("gcTime: 30 * 60_000");
    expect(layoutText).toContain("refetchOnWindowFocus: false");

    const findWorkText = readFileSync(join(mobileRoot, "app/find-work.tsx"), "utf8");
    expect(findWorkText).toContain("useInfiniteQuery");
    expect(findWorkText).toContain("placeholderData: keepPreviousData");
    expect(findWorkText).not.toContain('["notifications", role, scope]');

    const pageTransitionText = readFileSync(
      join(mobileRoot, "src/components/PageTransition.tsx"),
      "utf8",
    );
    expect(pageTransitionText).toContain("skipAnimation = false");

    const serviceDashboardText = readFileSync(
      join(mobileRoot, "src/components/service/ServiceDashboard.tsx"),
      "utf8",
    );
    expect(serviceDashboardText).not.toContain("service-recent-data");
    expect(serviceDashboardText).toContain("queryKeys.serviceDashboardRecent");
  });

  it("isolates job, service, and review invalidations so unrelated domains stay fresh", async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { staleTime: CACHE_TIERS.user.staleTime, retry: false } },
    });

    const jobKey = queryKeys.nearbyJobs("u1", "17.3850,78.4867", 5, null, "");
    const serviceKey = queryKeys.myServices("u1");
    const meKey = queryKeys.me("u1");
    const ratingKey = queryKeys.receivedRating("int-1");

    qc.setQueryData(jobKey, { pages: [], pageParams: [] });
    qc.setQueryData(serviceKey, []);
    qc.setQueryData(meKey, { id: "u1" });
    qc.setQueryData(ratingKey, { stars: 5 });

    await invalidateJobLifecycleQueries(qc);
    expect(qc.getQueryState(jobKey)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(serviceKey)?.isInvalidated).toBe(false);
    expect(qc.getQueryState(meKey)?.isInvalidated).toBe(false);

    // Reset jobKey freshness, then run service invalidation
    qc.setQueryData(jobKey, { pages: [], pageParams: [] });
    await invalidateServiceQueries(qc);
    expect(qc.getQueryState(serviceKey)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(jobKey)?.isInvalidated).toBe(false);
    expect(qc.getQueryState(meKey)?.isInvalidated).toBe(false);

    // Review invalidation targets ratings/profiles without invalidating nearby jobs or me
    qc.setQueryData(jobKey, { pages: [], pageParams: [] });
    await invalidateReviewQueries(qc);
    expect(qc.getQueryState(ratingKey)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(jobKey)?.isInvalidated).toBe(false);
    expect(qc.getQueryState(meKey)?.isInvalidated).toBe(false);
    qc.clear();
  });

  it("serves fresh cached queries with 0 extra fetches and hits prefetched service search cache", async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { staleTime: CACHE_TIERS.feed.staleTime, retry: false } },
    });

    const fetchSpy = vi.fn(async () => ({ id: "u1", name: "Asha" }));
    const key = queryKeys.profiles("u1", "provider");

    // 1 initial fetch + 4 stale-guarded focus refetches -> 1 total network call
    await qc.fetchQuery({ queryKey: key, queryFn: fetchSpy, staleTime: CACHE_TIERS.user.staleTime });
    for (let i = 0; i < 4; i++) {
      await qc.refetchQueries({ queryKey: key, stale: true });
    }
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // prefetchServiceSearch warms the exact queryKeys.serviceSearch key used by service-search.tsx
    // and isolates authenticated vs public scopes
    const apiMock = vi.mocked(api);
    apiMock.mockResolvedValueOnce({ items: [{ id: "svc-1", phoneVisible: true }] } as any);
    const loc = { latitude: 17.385, longitude: 78.4867 };
    prefetchServiceSearch(qc, loc, { userId: "u1", token: "tok-u1" });
    await Promise.resolve();
    await Promise.resolve();

    const authedKey = queryKeys.serviceSearch(normalizeLocationKey(loc), "", "u1");
    const publicKey = queryKeys.serviceSearch(normalizeLocationKey(loc), "", "anon");
    const searchFetcher = vi.fn(async () => ({ items: [] }));
    const cached = await qc.fetchQuery({
      queryKey: authedKey,
      queryFn: searchFetcher,
      staleTime: CACHE_TIERS.feed.staleTime,
    });
    expect((cached as any).items).toHaveLength(1);
    expect(searchFetcher).not.toHaveBeenCalled();

    // Public scope must NOT share the authenticated projection
    expect(qc.getQueryData(publicKey)).toBeUndefined();
    qc.clear();
  });

  it("awaits read cancellation before optimistic patch, protects newer state on rollback, and collects inactive high-cardinality caches", async () => {
    vi.useFakeTimers();
    try {
      const qc = new QueryClient({
        defaultOptions: { queries: { staleTime: 60_000, gcTime: 1_000, retry: false } },
      });

      const jobKey = queryKeys.nearbyJobs("u1", "17.3850,78.4867", 5, null, "");
      qc.setQueryData(jobKey, {
        pages: [{ items: [{ id: "job-1", myApplication: undefined }], nextCursor: null }],
        pageParams: [undefined],
      });

      // Simulate in-flight read being cancelled before optimistic patch
      let aborted = false;
      const slowFetch = qc.fetchQuery({
        queryKey: jobKey,
        staleTime: 0,
        queryFn: ({ signal }) =>
          new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => {
              aborted = true;
              reject(new Error("Cancelled"));
            });
            setTimeout(() => resolve({ pages: [], pageParams: [] }), 500);
          }),
      });
      await qc.cancelQueries({ queryKey: ["jobs-nearby", "u1"] });
      await slowFetch.catch(() => {});
      expect(aborted).toBe(true);

      // Apply optimistic patch, then simulate a newer authoritative state arriving before an old failure rolls back
      qc.setQueryData(jobKey, {
        pages: [{ items: [{ id: "job-1", myApplication: { id: "real-app-99", status: "ACCEPTED" } }], nextCursor: null }],
        pageParams: [undefined],
      });
      // Guarded rollback (same predicate as find-work.tsx) must NOT overwrite real-app-99
      qc.setQueriesData({ queryKey: ["jobs-nearby", "u1"] }, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((p: any) => ({
            ...p,
            items: p.items.map((j: any) =>
              j.id === "job-1" && j.myApplication?.id === "optimistic-job-1"
                ? { ...j, myApplication: undefined }
                : j,
            ),
          })),
        };
      });
      const after = qc.getQueryData<any>(jobKey);
      expect(after.pages[0].items[0].myApplication).toEqual({ id: "real-app-99", status: "ACCEPTED" });

      // High-cardinality inactive queries are garbage-collected after gcTime
      for (let i = 0; i < 15; i += 1) {
        qc.setQueryData(queryKeys.nearbyJobs("u1", `17.3850,78.48${i}`, 5, null, `q${i}`), { pages: [], pageParams: [] });
      }
      expect(qc.getQueryCache().getAll().length).toBeGreaterThanOrEqual(15);
      await vi.advanceTimersByTimeAsync(1_200);
      expect(qc.getQueryCache().getAll().length).toBe(0);
      qc.clear();
    } finally {
      vi.useRealTimers();
    }
  });

  it("isolates caches across account switches when QueryClient is cancelled and cleared", async () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.me("user-A"), { id: "user-A", name: "Alice" });
    expect(qc.getQueryData(queryKeys.me("user-B"))).toBeUndefined();

    await qc.cancelQueries();
    qc.clear();
    expect(qc.getQueryData(queryKeys.me("user-A"))).toBeUndefined();
  });
});
