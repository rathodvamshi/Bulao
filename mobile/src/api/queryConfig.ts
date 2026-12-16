import { useEffect, useState } from "react";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { api } from "./client";
import { jobApi } from "./jobApi";
import { getNotificationInbox, type NotificationRole, type NotificationScope } from "./notifications";
import type { ServiceSearchItem } from "./serviceApi";
import type {
  ApplicationItem,
  Catalog,
} from "./types";

/**
 * Shared stale/GC cache policy tiers across every mobile screen.
 *
 * - `static`: Reference catalogs & geocoding (24h fresh, 7d kept in memory)
 * - `user`: Account identity, profiles, stats & service listings (3m fresh, 30m in memory)
 * - `feed`: Job search, explore, activity, notifications & requests (90s fresh, 20m in memory)
 * - `detail`: Individual job/service/interaction details (2m fresh, 20m in memory)
 */
export const CACHE_TIERS = {
  static: {
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
  },
  user: {
    staleTime: 3 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  },
  feed: {
    staleTime: 90 * 1000,
    gcTime: 20 * 60 * 1000,
  },
  detail: {
    staleTime: 2 * 60 * 1000,
    gcTime: 20 * 60 * 1000,
  },
} as const;

function hashScopeToken(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `session:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Derive a stable cache partition identifier for user-scoped queries.
 * Prefers the canonical `userId`, and hashes any fallback session token so
 * raw credentials never appear in React Query keys or metadata.
 */
export function queryScopeId(
  userId?: string | null,
  token?: string | null,
): string {
  if (userId) return userId;
  if (token) return hashScopeToken(token);
  return "anon";
}

/**
 * Normalize GPS coordinates to ~11m precision (4 decimal places) so minor
 * location jitter or object identity changes never bust cached feeds.
 */
export function normalizeLocationKey(
  location?: { latitude?: number | null; longitude?: number | null } | null,
): string {
  if (
    !location ||
    typeof location.latitude !== "number" ||
    !Number.isFinite(location.latitude) ||
    typeof location.longitude !== "number" ||
    !Number.isFinite(location.longitude)
  ) {
    return "none";
  }
  return `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`;
}

export const queryKeys = {
  categories: () => ["categories"] as const,
  me: (scopeId: string) => ["me", scopeId] as const,
  workArea: (userId?: string | null) => ["work-area", userId || "anon"] as const,
  activity: (scopeId: string) => ["activity", scopeId] as const,
  profiles: (scopeId: string, role: "provider" | "seeker" | "service") =>
    ["profiles", scopeId, role] as const,
  publicProfile: (id: string, role: string, jobId?: string) =>
    ["profile", id, role, jobId || ""] as const,
  nearbyJobs: (
    scopeId: string,
    locKey: string,
    radiusKm: number,
    categoryId: string | null,
    search: string,
  ) => ["jobs-nearby", scopeId, locKey, radiusKm, categoryId || "all", search.trim().toLowerCase()] as const,
  seekerApplications: (scopeId: string) => ["seeker-applications", scopeId] as const,
  seekerCompletionActivity: (scopeId: string) => ["seeker-completion-activity", scopeId] as const,
  providerStats: (scopeId: string, period: string) => ["provider-stats", scopeId, period] as const,
  providerRecentJobs: (scopeId: string) => ["provider-recent-jobs", scopeId] as const,
  providerJobHistory: (scopeId: string, limit: number) => ["provider-job-history", scopeId, limit] as const,
  providerCompletionActivity: (scopeId: string) => ["provider-completion-activity", scopeId] as const,
  notifications: (scopeId: string, role: NotificationRole, scope: NotificationScope) =>
    ["notifications", scopeId, role, scope] as const,
  myServices: (scopeId: string) => ["my-services", scopeId] as const,
  serviceStats: (scopeId: string, period: string) => ["service-stats", scopeId, period] as const,
  serviceProviderStats: (scopeId: string) => ["service-provider-stats", scopeId] as const,
  serviceDashboardRecent: (scopeId: string) => ["service-dashboard-recent-split", scopeId] as const,
  serviceActivitySummary: (scopeId: string) => ["service-activity-summary", scopeId] as const,
  serviceRequestsInteractions: (scopeId: string) => ["service-requests-interactions", scopeId] as const,
  serviceDetail: (id: string, scopeId: string) => ["service-detail", id, scopeId] as const,
  serviceSearch: (locKey: string, q: string, scopeId = "anon") =>
    ["db-services-search", scopeId, locKey, q.trim().toLowerCase()] as const,
  exploreNearby: (kind: "job" | "service", locKey: string, radius: number, categoryId: string) =>
    ["nearby", kind, locKey, radius, categoryId] as const,
  jobDetail: (id: string, scopeId: string) => ["job", id, scopeId] as const,
  connectionDetail: (id: string, scopeId: string) => ["connection", id, scopeId] as const,
  receivedRating: (interactionId: string) => ["received-rating", interactionId] as const,
};

/**
 * True only when the query actually has no cached data AND is pending/loading.
 * Use this for skeleton visibility so returning to a cached screen never
 * flashes or replays a skeleton animation.
 */
export function shouldShowSkeleton(isPending: boolean, data: unknown): boolean {
  return isPending && (data === undefined || data === null);
}

/**
 * Delays showing a skeleton briefly so cache hits / sub-frame transitions never flicker.
 */
export function useDelayedLoading(isLoading: boolean, delayMs = 150): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timer);
  }, [isLoading, delayMs]);

  return visible;
}

/**
 * Checks whether React Query already holds usable cached data for a query key.
 */
export function hasCachedQueryData(client: QueryClient, queryKey: QueryKey): boolean {
  return client.getQueryData(queryKey) !== undefined;
}

export function prefetchMe(
  client: QueryClient,
  scopeId: string,
  token?: string | null,
) {
  if (!token) return;
  void client.prefetchQuery({
    queryKey: queryKeys.me(scopeId),
    queryFn: () =>
      api<{ id: string; name: string; area: string; photoUrl: string | null }>("/users/me"),
    staleTime: CACHE_TIERS.user.staleTime,
  });
}

export function prefetchCategories(client: QueryClient) {
  void client.prefetchQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => api<Catalog>("/categories"),
    staleTime: CACHE_TIERS.static.staleTime,
  });
}

export function prefetchFindWork(
  client: QueryClient,
  opts: {
    userId?: string | null;
    token?: string | null;
    location?: { latitude: number; longitude: number } | null;
  },
) {
  const scopeId = queryScopeId(opts.userId, opts.token);
  const locKey = normalizeLocationKey(opts.location);
  if (opts.location) {
    const loc = opts.location;
    void client.prefetchInfiniteQuery({
      queryKey: queryKeys.nearbyJobs(scopeId, locKey, 5, null, ""),
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam }) =>
        jobApi.searchJobs(
          {
            latitude: loc.latitude,
            longitude: loc.longitude,
            radiusKm: 5,
            categoryId: null,
            cursor: pageParam,
          },
          opts.token,
        ),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
  }
  if (opts.token && opts.userId) {
    void client.prefetchQuery({
      queryKey: queryKeys.seekerApplications(scopeId),
      queryFn: () => api<ApplicationItem[]>("/applications?role=seeker&kind=job"),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
    void client.prefetchQuery({
      queryKey: queryKeys.notifications(scopeId, "seeker", "work"),
      queryFn: () => getNotificationInbox("seeker", "work"),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
  }
}

export function prefetchProviderHome(
  client: QueryClient,
  opts: { userId?: string | null; token?: string | null },
) {
  if (!opts.token || !opts.userId) return;
  const scopeId = queryScopeId(opts.userId, opts.token);
  prefetchMe(client, scopeId, opts.token);
  void client.prefetchQuery({
    queryKey: queryKeys.providerStats(scopeId, "month"),
    queryFn: () => api("/jobs/provider/stats?period=month"),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  void client.prefetchQuery({
    queryKey: queryKeys.providerRecentJobs(scopeId),
    queryFn: () => api("/jobs/provider/recent"),
    staleTime: CACHE_TIERS.feed.staleTime,
  });
  void client.prefetchQuery({
    queryKey: queryKeys.notifications(scopeId, "provider", "work"),
    queryFn: () => getNotificationInbox("provider", "work"),
    staleTime: CACHE_TIERS.feed.staleTime,
  });
}

export function prefetchActivity(
  client: QueryClient,
  opts: { userId?: string | null; token?: string | null; isProvider?: boolean },
) {
  if (!opts.token || !opts.userId) return;
  const scopeId = queryScopeId(opts.userId, opts.token);
  if (opts.isProvider) {
    void client.prefetchQuery({
      queryKey: queryKeys.providerRecentJobs(scopeId),
      queryFn: () => api("/jobs/provider/recent"),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
    void client.prefetchQuery({
      queryKey: queryKeys.providerJobHistory(scopeId, 15),
      queryFn: () => api("/jobs/provider/history?limit=15"),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
  }
  void client.prefetchQuery({
    queryKey: queryKeys.activity(scopeId),
    queryFn: () => api<{ interactions: unknown[]; jobs?: unknown[] }>("/activity"),
    staleTime: CACHE_TIERS.feed.staleTime,
  });
}

export function prefetchServiceHome(
  client: QueryClient,
  opts: { userId?: string | null; token?: string | null },
) {
  if (!opts.token) return;
  const scopeId = queryScopeId(opts.userId, opts.token);
  prefetchMe(client, scopeId, opts.token);
  void client.prefetchQuery({
    queryKey: queryKeys.serviceStats(scopeId, "month"),
    queryFn: () => api("/services/provider/stats?period=month"),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  void client.prefetchQuery({
    queryKey: queryKeys.serviceDashboardRecent(scopeId),
    queryFn: async () => {
      let allItems: any[] = [];
      try {
        const recent = await api<any[]>("/services/provider/recent");
        if (Array.isArray(recent)) allItems = recent;
      } catch {
        // ignore prefetch failure
      }
      if (allItems.length === 0) {
        try {
          const mine = await api<any[]>("/services/mine");
          if (Array.isArray(mine)) {
            allItems = mine.map((s) => ({
              ...s,
              applicantCount: 0,
              status: s.available ? "PUBLISHED" : "PAUSED",
            }));
          }
        } catch {
          // ignore prefetch failure
        }
      }
      const customerRequests: any[] = [];
      const myServices: any[] = [];
      for (const item of allItems) {
        const isListing =
          item.applicantCount === 0 ||
          item.status === "PUBLISHED" ||
          item.status === "PAUSED";
        const mapped = {
          id: item.id,
          kind: "service" as const,
          status: item.status || (isListing ? "PUBLISHED" : "PENDING"),
          isServiceListing: isListing,
          workerId: item.workerId || "",
          ownerId: item.ownerId || "",
          title: item.title || item.categoryName || "Service",
          categoryName: item.categoryName || "Service",
          otherName: item.otherName || "Customer",
          area: item.area || "Local area",
          createdAt: item.createdAt || Date.now(),
        };
        if (isListing) myServices.push(mapped);
        else customerRequests.push(mapped);
      }
      return {
        customerRequests: customerRequests.slice(0, 5),
        myServices: myServices.slice(0, 5),
      };
    },
    staleTime: CACHE_TIERS.feed.staleTime,
  });
  void client.prefetchQuery({
    queryKey: queryKeys.notifications(scopeId, "provider", "service"),
    queryFn: () => getNotificationInbox("provider", "service"),
    staleTime: CACHE_TIERS.feed.staleTime,
  });
}

export function prefetchServiceRequests(
  client: QueryClient,
  opts: { userId?: string | null; token?: string | null },
) {
  if (!opts.token) return;
  const scopeId = queryScopeId(opts.userId, opts.token);
  prefetchMe(client, scopeId, opts.token);
  void client.prefetchQuery({
    queryKey: queryKeys.myServices(scopeId),
    queryFn: () => api<any[]>("/services/mine"),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  void client.prefetchQuery({
    queryKey: queryKeys.serviceRequestsInteractions(scopeId),
    queryFn: () => api("/activity"),
    staleTime: CACHE_TIERS.feed.staleTime,
  });
}

export function prefetchServiceSearch(
  client: QueryClient,
  location?: { latitude: number; longitude: number } | null,
  opts?: { userId?: string | null; token?: string | null },
) {
  if (!location) return;
  const scopeId = queryScopeId(opts?.userId, opts?.token);
  const locKey = normalizeLocationKey(location);
  void client.prefetchQuery({
    queryKey: queryKeys.serviceSearch(locKey, "", scopeId),
    queryFn: ({ signal }) =>
      api<{ items?: Array<any> }>(
        `/services?latitude=${location.latitude}&longitude=${location.longitude}&radiusKm=50`,
        undefined,
        "GET",
        undefined,
        { signal },
      ),
    staleTime: CACHE_TIERS.feed.staleTime,
  });
}

export function prefetchProfile(
  client: QueryClient,
  opts: {
    userId?: string | null;
    token?: string | null;
    role: "provider" | "seeker" | "service" | "account";
  },
) {
  if (!opts.token) return;
  const scopeId = queryScopeId(opts.userId, opts.token);
  prefetchMe(client, scopeId, opts.token);
  if (opts.role === "provider" || opts.role === "account") {
    void client.prefetchQuery({
      queryKey: queryKeys.providerStats(scopeId, "all"),
      queryFn: () => api("/jobs/provider/stats?period=all"),
      staleTime: CACHE_TIERS.user.staleTime,
    });
    if (opts.userId) {
      void client.prefetchQuery({
        queryKey: queryKeys.profiles(scopeId, "provider"),
        queryFn: () => api(`/profiles/${opts.userId}?role=provider`),
        staleTime: CACHE_TIERS.user.staleTime,
      });
    }
  }
  if (opts.role === "seeker" || opts.role === "account") {
    if (opts.userId) {
      void client.prefetchQuery({
        queryKey: queryKeys.profiles(scopeId, "seeker"),
        queryFn: () => api(`/profiles/${opts.userId}?role=seeker`),
        staleTime: CACHE_TIERS.user.staleTime,
      });
    }
  }
  if (opts.role === "service" || opts.role === "account") {
    void client.prefetchQuery({
      queryKey: queryKeys.myServices(scopeId),
      queryFn: () => api("/services/mine"),
      staleTime: CACHE_TIERS.user.staleTime,
    });
    void client.prefetchQuery({
      queryKey: queryKeys.serviceProviderStats(scopeId),
      queryFn: () => api("/services/provider/stats?period=all"),
      staleTime: CACHE_TIERS.user.staleTime,
    });
  }
}

const JOB_INVALIDATION_KEYS = new Set([
  "provider-recent-jobs",
  "provider-job-history",
  "provider-stats",
  "provider-notifications",
  "provider-completion-activity",
  "seeker-notifications",
  "seeker-completion-activity",
  "seeker-applications",
  "notifications",
  "activity",
  "activity-interactions",
  "interaction",
  "interactions",
  "connection",
  "received-rating",
  "my-jobs",
  "jobs",
  "jobs-nearby",
  "nearby",
  "job",
  "my-applications",
  "applications",
  "profiles",
  "profile",
  "reviews",
]);

const SERVICE_INVALIDATION_KEYS = new Set([
  "notifications",
  "activity",
  "activity-interactions",
  "interaction",
  "interactions",
  "connection",
  "received-rating",
  "nearby",
  "profiles",
  "profile",
  "profile-services",
  "reviews",
  "my-services",
  "myServices",
  "db-services-search",
  "service-search-raw",
  "service-detail",
  "service-stats",
  "service-provider-stats",
  "service-dashboard-recent-split",
  "service-activity-summary",
  "service-recent",
  "service-requests",
  "service-requests-interactions",
  "service-notifications",
  "service-reviews",
]);

const REVIEW_INVALIDATION_KEYS = new Set([
  "activity",
  "received-rating",
  "reviews",
  "service-reviews",
  "profiles",
  "profile",
  "service-detail",
  "provider-stats",
  "service-provider-stats",
]);

const MARKETPLACE_INVALIDATION_KEYS = new Set([
  ...JOB_INVALIDATION_KEYS,
  ...SERVICE_INVALIDATION_KEYS,
  "me",
]);

/** Targeted invalidation for job & job-application lifecycle mutations. */
export async function invalidateJobQueries(client: QueryClient) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => JOB_INVALIDATION_KEYS.has(String(queryKey[0])),
  });
}

/** Targeted invalidation for service listing & service-request lifecycle mutations. */
export async function invalidateServiceDomainQueries(client: QueryClient) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => SERVICE_INVALIDATION_KEYS.has(String(queryKey[0])),
  });
}

/** Targeted invalidation for ratings and review mutations. */
export async function invalidateReviewQueries(client: QueryClient) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => REVIEW_INVALIDATION_KEYS.has(String(queryKey[0])),
  });
}

/** Combined marketplace invalidation for cross-domain mutations. */
export async function invalidateMarketplaceQueries(client: QueryClient) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => MARKETPLACE_INVALIDATION_KEYS.has(String(queryKey[0])),
  });
}
