import type { InfiniteData } from "@tanstack/react-query";
import { api } from "./client";
import type { ApplicationItem, Job } from "./types";

export const SEEKER_APPLICATIONS_PAGE_SIZE = 15;
const MAX_CONCURRENT_DETAIL_REQUESTS = 3;

export type AppStatusFilterId = "all" | "PENDING" | "ACCEPTED" | "COMPLETED" | "CANCELLED";

export type SeekerApplicationCounts = {
  all: number;
  PENDING: number;
  ACCEPTED: number;
  COMPLETED: number;
  CANCELLED: number;
};

export type SeekerApplicationsPage = {
  items: ApplicationItem[];
  hasMore: boolean;
  nextCursor: string | null;
  total?: number;
  counts?: SeekerApplicationCounts;
};

function normalizeNullableTimeField(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeSeekerApplications(
  items: ApplicationItem[] | null | undefined,
): ApplicationItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const seen = new Set<string>();
  const normalized: ApplicationItem[] = [];
  for (const item of items) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    const startTime = normalizeNullableTimeField(item.startTime);
    const endTime = normalizeNullableTimeField(item.endTime);
    normalized.push({
      ...item,
      ...(startTime !== undefined ? { startTime } : {}),
      ...(endTime !== undefined ? { endTime } : {}),
    });
  }
  return normalized;
}

export function doesApplicationMatchFilter(
  item: Pick<ApplicationItem, "status"> | null | undefined,
  filter: AppStatusFilterId,
): boolean {
  if (!item) return false;
  if (filter === "all") {
    return item.status === "PENDING" || item.status === "ACCEPTED" || item.status === "IN_PROGRESS";
  }
  if (filter === "PENDING") {
    return item.status === "PENDING";
  }
  if (filter === "ACCEPTED") {
    return item.status === "ACCEPTED" || item.status === "IN_PROGRESS";
  }
  if (filter === "COMPLETED") {
    return item.status === "COMPLETED";
  }
  return (
    item.status === "CANCELLED" ||
    item.status === "CANCELLED_BY_SEEKER" ||
    item.status === "CANCELLED_BY_PROVIDER" ||
    item.status === "WITHDRAWN" ||
    item.status === "REJECTED"
  );
}

/**
 * Loads one server-paginated page (15 records) for a seeker application filter.
 * Reuses GET /applications/history for completed work history and keyset cursors for all filters.
 */
export async function fetchSeekerApplicationsPage(params: {
  filter: AppStatusFilterId;
  cursor?: string | null;
  limit?: number;
  includeCounts?: boolean;
  signal?: AbortSignal;
}): Promise<SeekerApplicationsPage> {
  const limit = Math.min(Math.max(params.limit ?? SEEKER_APPLICATIONS_PAGE_SIZE, 1), 50);
  const queryParts = [`role=seeker`, `limit=${limit}`];
  if (params.cursor) {
    queryParts.push(`cursor=${encodeURIComponent(params.cursor)}`);
  }
  if (params.includeCounts) {
    queryParts.push("includeCounts=1");
  }

  const endpoint =
    params.filter === "COMPLETED"
      ? `/applications/history?${queryParts.join("&")}`
      : `/applications?kind=job&paginated=1&filter=${encodeURIComponent(params.filter)}&${queryParts.join("&")}`;

  const res = await api<{
    items?: ApplicationItem[];
    hasMore?: boolean;
    nextCursor?: string | null;
    total?: number;
    counts?: SeekerApplicationCounts;
  }>(endpoint, undefined, "GET", undefined, params.signal ? { signal: params.signal } : undefined);

  return {
    items: normalizeSeekerApplications(res?.items),
    hasMore: Boolean(res?.hasMore),
    nextCursor: res?.nextCursor ?? null,
    ...(typeof res?.total === "number" ? { total: res.total } : {}),
    ...(res?.counts ? { counts: res.counts } : {}),
  };
}

/**
 * Fetches a single authorized application record by ID so notification deep links
 * resolve accurately even when the target falls beyond page 1 / first 100 rows.
 */
export async function fetchSeekerApplicationTarget(
  applicationId: string,
  signal?: AbortSignal,
): Promise<{
  targetItem: ApplicationItem | null;
  counts?: SeekerApplicationCounts;
}> {
  const endpoint = `/applications?role=seeker&kind=job&paginated=1&limit=1&includeCounts=1&targetId=${encodeURIComponent(applicationId)}`;
  const res = await api<{
    targetItem?: ApplicationItem | null;
    counts?: SeekerApplicationCounts;
  }>(endpoint, undefined, "GET", undefined, signal ? { signal } : undefined);

  const normalized = res?.targetItem ? normalizeSeekerApplications([res.targetItem])[0] ?? null : null;
  return {
    targetItem: normalized,
    ...(res?.counts ? { counts: res.counts } : {}),
  };
}

export function mergeUniqueApplicationPages(
  pages: SeekerApplicationsPage[] | undefined,
  prioritizedTarget?: ApplicationItem | null,
): ApplicationItem[] {
  const seen = new Set<string>();
  const merged: ApplicationItem[] = [];

  if (prioritizedTarget?.id) {
    seen.add(prioritizedTarget.id);
    merged.push(prioritizedTarget);
  }

  for (const page of pages ?? []) {
    for (const item of page?.items ?? []) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
  }

  return merged;
}

export function getTotalForFilter(
  pages: SeekerApplicationsPage[] | undefined,
  counts: SeekerApplicationCounts | undefined,
  filter: AppStatusFilterId,
  loadedCount: number,
): number {
  const serverTotal =
    filter === "COMPLETED"
      ? (pages?.[0]?.total ?? counts?.COMPLETED)
      : counts?.[filter];
  if (typeof serverTotal === "number" && Number.isFinite(serverTotal)) {
    return Math.max(serverTotal, loadedCount);
  }
  return loadedCount;
}

export function resolveDeepLinkedApplicationFilter(
  applications: ApplicationItem[],
  applicationId?: string | null,
): AppStatusFilterId {
  if (!applicationId) return "ACCEPTED";
  const match = applications.find((item) => item.id === applicationId);
  if (!match) return "ACCEPTED";
  if (match.status === "COMPLETED") return "COMPLETED";
  if (match.status === "PENDING") return "PENDING";
  if (
    match.status === "CANCELLED" ||
    match.status === "CANCELLED_BY_SEEKER" ||
    match.status === "CANCELLED_BY_PROVIDER" ||
    match.status === "WITHDRAWN" ||
    match.status === "REJECTED"
  ) {
    return "CANCELLED";
  }
  return "ACCEPTED";
}

export function getNotificationHighlightBanner(status?: string | null): {
  label: string;
  icon: "checkmark-circle" | "checkmark-done-circle" | "time-outline" | "construct-outline" | "close-circle-outline" | "notifications-outline";
} {
  switch (status) {
    case "COMPLETED":
      return { label: "Completed work", icon: "checkmark-done-circle" };
    case "IN_PROGRESS":
      return { label: "Work in progress", icon: "construct-outline" };
    case "ACCEPTED":
      return { label: "Accepted application", icon: "checkmark-circle" };
    case "PENDING":
      return { label: "Pending application", icon: "time-outline" };
    case "REJECTED":
      return { label: "Application not accepted", icon: "close-circle-outline" };
    case "CANCELLED":
    case "CANCELLED_BY_SEEKER":
    case "CANCELLED_BY_PROVIDER":
    case "WITHDRAWN":
      return { label: "Cancelled application", icon: "close-circle-outline" };
    default:
      return { label: "Application update", icon: "notifications-outline" };
  }
}

export type JobTimes = {
  startTime: string | null;
  endTime: string | null;
};

export function collectVisibleHistoryTimeGaps(params: {
  activeTab: "jobs" | "applications" | "profile";
  selectedAppFilter: string;
  displayedApplications: ApplicationItem[];
  cachedJobsById: Map<string, Pick<Job, "startTime" | "endTime">>;
  attemptedJobIds: Set<string>;
}): {
  fromCacheByJobId: Map<string, JobTimes>;
  fetchJobIds: string[];
} {
  const fromCacheByJobId = new Map<string, JobTimes>();
  const fetchJobIds: string[] = [];

  // Never trigger background history detail fetches when the History tab is hidden.
  if (params.activeTab !== "applications" || params.selectedAppFilter !== "COMPLETED") {
    return { fromCacheByJobId, fetchJobIds };
  }

  const seenMissingJobIds = new Set<string>();
  for (const item of params.displayedApplications) {
    if (item.status !== "COMPLETED" || !item.jobId) continue;

    // Only legacy/partial responses that omit timing fields completely (undefined) ever use fallback.
    // Explicit nulls or populated times from /applications are authoritative and make zero detail calls.
    if (item.startTime !== undefined || item.endTime !== undefined) continue;

    const cachedJob = params.cachedJobsById.get(item.jobId);
    if (cachedJob && (cachedJob.startTime !== undefined || cachedJob.endTime !== undefined)) {
      fromCacheByJobId.set(item.jobId, {
        startTime: cachedJob.startTime ?? null,
        endTime: cachedJob.endTime ?? null,
      });
      continue;
    }

    if (params.attemptedJobIds.has(item.jobId) || seenMissingJobIds.has(item.jobId)) {
      continue;
    }
    seenMissingJobIds.add(item.jobId);
    fetchJobIds.push(item.jobId);
  }

  return { fromCacheByJobId, fetchJobIds };
}

export function applyJobTimesToApplications(
  current: ApplicationItem[] | undefined,
  timesByJobId: Map<string, JobTimes>,
): ApplicationItem[] | undefined {
  if (!current || timesByJobId.size === 0) return current;
  let changed = false;
  const updated = current.map((item) => {
    if (!item.jobId) return item;
    const times = timesByJobId.get(item.jobId);
    if (!times) return item;
    if (item.startTime === times.startTime && item.endTime === times.endTime) {
      return item;
    }
    changed = true;
    return {
      ...item,
      startTime: times.startTime,
      endTime: times.endTime,
    };
  });
  return changed ? updated : current;
}

export function applyJobTimesToApplicationPages(
  current: InfiniteData<SeekerApplicationsPage, unknown> | undefined,
  timesByJobId: Map<string, JobTimes>,
): InfiniteData<SeekerApplicationsPage, unknown> | undefined {
  if (!current || timesByJobId.size === 0) return current;
  let changed = false;
  const nextPages = current.pages.map((page) => {
    const nextItems = applyJobTimesToApplications(page.items, timesByJobId);
    if (!nextItems || nextItems === page.items) return page;
    changed = true;
    return { ...page, items: nextItems };
  });
  return changed ? { ...current, pages: nextPages } : current;
}

export function updateApplicationInPages(
  current: InfiniteData<SeekerApplicationsPage, unknown> | undefined,
  targetId: string,
  updater: (item: ApplicationItem) => ApplicationItem,
): InfiniteData<SeekerApplicationsPage, unknown> | undefined {
  if (!current) return current;
  let changed = false;
  const nextPages = current.pages.map((page) => {
    let pageChanged = false;
    const nextItems = page.items.map((item) => {
      if (item.id !== targetId) return item;
      pageChanged = true;
      changed = true;
      return updater(item);
    });
    return pageChanged ? { ...page, items: nextItems } : page;
  });
  return changed ? { ...current, pages: nextPages } : current;
}

export function removeApplicationFromPages(
  current: InfiniteData<SeekerApplicationsPage, unknown> | undefined,
  targetId: string,
): InfiniteData<SeekerApplicationsPage, unknown> | undefined {
  if (!current) return current;
  let changed = false;
  const nextPages = current.pages.map((page) => {
    const nextItems = page.items.filter((item) => item.id !== targetId);
    if (nextItems.length === page.items.length) return page;
    changed = true;
    return {
      ...page,
      items: nextItems,
      ...(typeof page.total === "number" ? { total: Math.max(0, page.total - 1) } : {}),
    };
  });
  return changed ? { ...current, pages: nextPages } : current;
}

export async function enrichMissingHistoryJobTimes(params: {
  fetchJobIds: string[];
  signal: AbortSignal;
  fetchJob: (jobId: string, signal: AbortSignal) => Promise<Pick<Job, "startTime" | "endTime">>;
  attemptedJobIds: Set<string>;
  isStillValid: () => boolean;
  maxConcurrent?: number;
}): Promise<Map<string, JobTimes>> {
  const fetchedTimesByJobId = new Map<string, JobTimes>();
  if (params.fetchJobIds.length === 0 || params.signal.aborted || !params.isStillValid()) {
    return fetchedTimesByJobId;
  }

  for (const jobId of params.fetchJobIds) {
    params.attemptedJobIds.add(jobId);
  }

  const concurrency = Math.max(1, Math.min(params.maxConcurrent ?? MAX_CONCURRENT_DETAIL_REQUESTS, params.fetchJobIds.length));
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < params.fetchJobIds.length) {
      if (params.signal.aborted || !params.isStillValid()) return;
      const index = cursor;
      cursor += 1;
      const jobId = params.fetchJobIds[index];
      if (!jobId) continue;
      try {
        const job = await params.fetchJob(jobId, params.signal);
        if (params.signal.aborted || !params.isStillValid()) return;
        const startTime = normalizeNullableTimeField(job?.startTime) ?? null;
        const endTime = normalizeNullableTimeField(job?.endTime) ?? null;
        fetchedTimesByJobId.set(jobId, { startTime, endTime });
      } catch {
        // Keep failed jobId in attemptedJobIds until explicit refresh to avoid retry loops.
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return params.signal.aborted || !params.isStillValid() ? new Map() : fetchedTimesByJobId;
}
