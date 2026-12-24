import { useEffect, useState } from "react";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { api } from "./client";
import { jobApi } from "./jobApi";
import { getNotificationInbox, type NotificationRole, type NotificationScope } from "./notifications";
import {
  type AppStatusFilterId,
  fetchSeekerApplicationsPage,
  SEEKER_APPLICATIONS_PAGE_SIZE,
} from "./seekerApplications";
import type { ServiceSearchItem } from "./serviceApi";
import { fetchServiceRequests } from "./serviceRequests";
import type {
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
  publicProfile: (id: string, role: string, jobId?: string, scopeId = "anon") =>
    ["profile", id, scopeId, jobId || "", role] as const,
  nearbyJobs: (
    scopeId: string,
    locKey: string,
    radiusKm: number,
    categoryId: string | null,
    search: string,
  ) => ["jobs-nearby", scopeId, locKey, radiusKm, categoryId || "all", search.trim().toLowerCase()] as const,
  seekerApplications: (scopeId: string, filter: AppStatusFilterId = "all") =>
    ["seeker-applications", scopeId, filter] as const,
  seekerApplicationCounts: (scopeId: string) =>
    ["seeker-application-counts", scopeId] as const,
  seekerApplicationTarget: (scopeId: string, applicationId: string) =>
    ["seeker-application-target", scopeId, applicationId] as const,
  seekerCompletionActivity: (scopeId: string) => ["seeker-completion-activity", scopeId] as const,
  providerStats: (scopeId: string, period: string) => ["provider-stats", scopeId, period] as const,
  providerRecentJobs: (scopeId: string) => ["provider-recent-jobs", scopeId] as const,
  providerActivityJobs: (scopeId: string, filter = "active", period = "all") =>
    ["provider-activity-jobs", scopeId, filter, period] as const,
  providerJobHistory: (scopeId: string, limit: number, period = "all") =>
    ["provider-job-history", scopeId, limit, period] as const,
  providerCompletionActivity: (scopeId: string) => ["provider-completion-activity", scopeId] as const,
  notifications: (scopeId: string, role: NotificationRole, scope: NotificationScope) =>
    ["notifications", scopeId, role, scope] as const,
  myServices: (scopeId: string) => ["my-services", scopeId] as const,
  serviceStats: (scopeId: string, period: string) => ["service-stats", scopeId, period] as const,
  serviceProviderStats: (scopeId: string) => ["service-provider-stats", scopeId] as const,
  serviceDashboardRecent: (scopeId: string) => ["service-dashboard-recent-split", scopeId] as const,
  serviceActivitySummary: (scopeId: string) => ["service-activity-summary", scopeId] as const,
  serviceRequestsInteractions: (scopeId: string) => ["service-requests-interactions", scopeId] as const,
  serviceRequestsForListing: (scopeId: string, serviceId: string) =>
    ["service-requests", scopeId, serviceId] as const,
  serviceDetail: (id: string, scopeId: string) => ["service-detail", id, scopeId] as const,
  serviceSearch: (locKey: string, q: string, scopeId = "anon") =>
    ["db-services-search", scopeId, locKey, q.trim().toLowerCase()] as const,
  exploreNearby: (
    kind: "job" | "service",
    locKey: string,
    radius: number,
    categoryId: string,
    scopeId = "anon",
  ) => ["nearby", scopeId, kind, locKey, radius, categoryId] as const,
  jobDetail: (id: string, scopeId: string) => ["job", id, scopeId] as const,
  connectionDetail: (id: string, scopeId: string) => ["connection", id, scopeId] as const,
  receivedRating: (interactionId: string, scopeId = "anon") =>
    ["received-rating", interactionId, scopeId] as const,
  myOrganization: (scopeId: string) => ["my-organization", scopeId] as const,
  organizationSearch: (
    scopeId: string,
    locKey: string,
    q: string,
    sort: string,
    radiusKm: number | null,
    hiringNow: boolean,
    verifiedOnly: boolean,
  ) =>
    [
      "org-search",
      scopeId,
      locKey,
      q.trim().toLowerCase(),
      sort,
      radiusKm ?? "all",
      hiringNow ? "hiring" : "all",
      verifiedOnly ? "verified" : "all",
    ] as const,
  organizationDetail: (idOrHandle: string, scopeId: string) =>
    ["org-detail", idOrHandle, scopeId] as const,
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
    includeApplications?: boolean;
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
    if (opts.includeApplications) {
      void client.prefetchInfiniteQuery({
        queryKey: queryKeys.seekerApplications(scopeId, "all"),
        initialPageParam: undefined as string | undefined,
        queryFn: ({ pageParam, signal }) =>
          fetchSeekerApplicationsPage({
            filter: "all",
            cursor: pageParam,
            limit: SEEKER_APPLICATIONS_PAGE_SIZE,
            includeCounts: !pageParam,
            signal,
          }).then((page) => {
            if (page.counts) {
              client.setQueryData(queryKeys.seekerApplicationCounts(scopeId), page.counts);
            }
            return page;
          }),
        staleTime: CACHE_TIERS.feed.staleTime,
      });
    }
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
    void client.prefetchInfiniteQuery({
      queryKey: queryKeys.providerActivityJobs(scopeId, "active", "all"),
      initialPageParam: 0,
      queryFn: ({ pageParam }) =>
        api(`/jobs/provider/recent?paginated=1&limit=20&offset=${pageParam}&filter=active&period=all`),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
    void client.prefetchInfiniteQuery({
      queryKey: queryKeys.providerJobHistory(scopeId, 15, "all"),
      initialPageParam: 0,
      queryFn: ({ pageParam }) =>
        api(`/jobs/provider/history?limit=15&offset=${pageParam}&period=all`),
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
    queryKey: queryKeys.myServices(scopeId),
    queryFn: () => api<any[]>("/services/mine"),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  void client.prefetchQuery({
    queryKey: queryKeys.serviceDashboardRecent(scopeId),
    queryFn: () =>
      fetchServiceRequests({
        token: opts.token,
        role: "provider",
        limit: 10,
      }),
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
    queryFn: () => fetchServiceRequests({ token: opts.token }),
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
  "provider-activity-jobs",
  "provider-job-history",
  "provider-stats",
  "provider-notifications",
  "provider-completion-activity",
  "provider-completion-feedback",
  "job-rating-queue",
  "seeker-notifications",
  "seeker-completion-activity",
  "seeker-applications",
  "seeker-application-counts",
  "seeker-application-target",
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
export async function invalidateJobQueries(client: QueryClient, scopeId?: string) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => {
      const head = String(queryKey[0]);
      if (!JOB_INVALIDATION_KEYS.has(head)) return false;
      if (!scopeId) return true;
      if (head === "job" || head === "profile") {
        return !queryKey[2] || queryKey[2] === scopeId;
      }
      if (head === "interaction" || head === "connection") {
        return true;
      }
      if (queryKey.length > 1 && typeof queryKey[1] === "string" && (queryKey[1].startsWith("u:") || queryKey[1].startsWith("session:") || queryKey[1] === "anon")) {
        return queryKey[1] === scopeId;
      }
      return true;
    },
    refetchType: "active",
  });
}

/** Targeted invalidation for service listing & service-request lifecycle mutations. */
export async function invalidateServiceDomainQueries(
  client: QueryClient,
  scopeId?: string,
) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => {
      const head = String(queryKey[0]);
      if (!SERVICE_INVALIDATION_KEYS.has(head)) return false;
      if (!scopeId) return true;
      if (head === "service-detail") {
        return !queryKey[2] || queryKey[2] === scopeId;
      }
      if (
        head === "notifications" ||
        head === "activity" ||
        head === "connection" ||
        head === "my-services" ||
        head === "service-stats" ||
        head === "service-provider-stats" ||
        head === "service-dashboard-recent-split" ||
        head === "service-activity-summary" ||
        head === "service-requests" ||
        head === "service-requests-interactions" ||
        head === "db-services-search" ||
        head === "nearby" ||
        head === "profiles"
      ) {
        return !queryKey[1] || queryKey[1] === scopeId;
      }
      return true;
    },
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

const ORG_INVALIDATION_KEYS = new Set([
  "my-organization",
  "org-search",
  "org-detail",
  "jobs-nearby",
  "nearby",
  "profiles",
]);

/** Targeted invalidation for organization profile mutations. */
export async function invalidateOrganizationQueries(
  client: QueryClient,
  scopeId?: string,
  orgId?: string,
) {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => {
      const head = String(queryKey[0]);
      if (!ORG_INVALIDATION_KEYS.has(head)) return false;
      if (!scopeId) return true;
      if (head === "my-organization" || head === "profiles" || head === "jobs-nearby" || head === "nearby") {
        return queryKey[1] === scopeId;
      }
      if (head === "org-detail") {
        return (!orgId || queryKey[1] === orgId) && (!queryKey[2] || queryKey[2] === scopeId);
      }
      if (head === "org-search") {
        return !queryKey[1] || queryKey[1] === scopeId;
      }
      return true;
    },
  });
}
