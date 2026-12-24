import type { QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./client";

const MAX_SEQ_ENTRIES = 200;
const recordActionLocks = new Set<string>();
const latestSeqByRecord = new Map<string, number>();
let nextActionSeq = 0;

function recordMutationSeq(recordKey: string, seq: number): void {
  if (latestSeqByRecord.has(recordKey)) {
    latestSeqByRecord.delete(recordKey);
  } else if (latestSeqByRecord.size >= MAX_SEQ_ENTRIES) {
    const oldestKey = latestSeqByRecord.keys().next().value;
    if (oldestKey !== undefined) {
      latestSeqByRecord.delete(oldestKey);
    }
  }
  latestSeqByRecord.set(recordKey, seq);
}

export function getServiceRequestTrackingSizes(): {
  activeLocks: number;
  trackedSequences: number;
} {
  return {
    activeLocks: recordActionLocks.size,
    trackedSequences: latestSeqByRecord.size,
  };
}

export function clearServiceRequestTracking(scopeId?: string): void {
  if (!scopeId) {
    latestSeqByRecord.clear();
    return;
  }
  const prefix = `${scopeId}:`;
  for (const key of latestSeqByRecord.keys()) {
    if (key.startsWith(prefix)) {
      latestSeqByRecord.delete(key);
    }
  }
}

export type ServiceStatusFilter = "all" | "booked" | "completed";
export type ServicePeriodFilter = "week" | "month" | "all";
export type ServiceDashboardCardKey = "posted" | "responses" | "hired" | "completed";

/** Maps each ServiceDashboard Overview card to its authoritative service screen destination. */
export function getServiceDashboardCardRoute(
  key: ServiceDashboardCardKey,
  period: ServicePeriodFilter = "all",
):
  | { pathname: "/service-profile" }
  | {
      pathname: "/service-requests";
      params: {
        tab: "received";
        filter: ServiceStatusFilter;
        period: ServicePeriodFilter;
      };
    } {
  if (key === "posted") {
    return { pathname: "/service-profile" };
  }
  const filter: ServiceStatusFilter =
    key === "hired" ? "booked" : key === "completed" ? "completed" : "all";
  return {
    pathname: "/service-requests",
    params: { tab: "received", filter, period },
  };
}

/** Filters received service requests with the same period and status semantics as /services/provider/stats. */
export function filterReceivedServiceRequests(
  items: ServiceConnection[],
  options: {
    serviceId?: string | null;
    statusFilter?: ServiceStatusFilter;
    period?: ServicePeriodFilter;
    nowSec?: number;
  } = {},
): ServiceConnection[] {
  const {
    serviceId = null,
    statusFilter = "all",
    period = "all",
    nowSec = Math.floor(Date.now() / 1000),
  } = options;
  const since =
    period === "all" ? 0 : nowSec - (period === "week" ? 7 : 30) * 86400;

  return items.filter((item) => {
    if (serviceId && item.serviceId !== serviceId) return false;
    if (since > 0 && Number(item.createdAt || 0) < since) return false;
    if (statusFilter === "booked") {
      return (
        item.status === "ACCEPTED" ||
        item.status === "IN_PROGRESS" ||
        item.status === "COMPLETED"
      );
    }
    if (statusFilter === "completed") {
      return item.status === "COMPLETED";
    }
    return true;
  });
}

export type ServiceRequestStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "CANCELLED"
  | "COMPLETED"
  | "IN_PROGRESS"
  | "WITHDRAWN"
  | "CANCELLED_BY_SEEKER"
  | "CANCELLED_BY_PROVIDER";

export interface ServiceConnection {
  id: string;
  kind: string;
  jobId: string | null;
  serviceId: string | null;
  status: ServiceRequestStatus;
  ownerId: string;
  workerId: string;
  title: string;
  otherId: string;
  otherName: string;
  otherPhone: string | null;
  otherPhotoUrl: string | null;
  otherRating?: number | null;
  otherTotalReviews?: number;
  area: string;
  createdAt: number;
  scheduledAt?: number | null;
  details?: string;
  reviewed?: boolean;
  myRating?: number | null;
  ownerConfirmedAt?: number | null;
  workerConfirmedAt?: number | null;
  cancellationReason?: string | null;
}

export function normalizeServiceRequestsResponse(payload: unknown): ServiceConnection[] {
  const rawList = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? Array.isArray((payload as { items?: unknown }).items)
        ? (payload as { items: unknown[] }).items
        : Array.isArray((payload as { interactions?: unknown }).interactions)
          ? (payload as { interactions: unknown[] }).interactions
          : null
      : null;

  if (!rawList) {
    throw new Error("Unexpected service requests response format.");
  }

  return rawList
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) &&
        typeof item === "object" &&
        (!("kind" in item) || !item.kind || item.kind === "service"),
    )
    .map((row) => ({
      id: String(row.id || ""),
      kind: "service",
      jobId: row.jobId ? String(row.jobId) : null,
      serviceId: row.serviceId ? String(row.serviceId) : null,
      status: String(row.status || "PENDING") as ServiceRequestStatus,
      ownerId: String(row.ownerId || ""),
      workerId: String(row.workerId || ""),
      title: String(row.title || "Service Request"),
      otherId: String(row.otherId || ""),
      otherName: row.otherName ? String(row.otherName) : "",
      otherPhone: row.otherPhone ? String(row.otherPhone) : null,
      otherPhotoUrl: row.otherPhotoUrl ? String(row.otherPhotoUrl) : null,
      otherRating: typeof row.otherRating === "number" ? row.otherRating : null,
      otherTotalReviews:
        typeof row.otherTotalReviews === "number" ? row.otherTotalReviews : 0,
      area: row.area ? String(row.area) : "",
      createdAt: Number(row.createdAt || 0),
      scheduledAt:
        typeof row.scheduledAt === "number" ? row.scheduledAt : null,
      details: row.details ? String(row.details) : "",
      reviewed: Boolean(row.reviewed),
      myRating: typeof row.myRating === "number" ? row.myRating : null,
      ownerConfirmedAt:
        typeof row.ownerConfirmedAt === "number" ? row.ownerConfirmedAt : null,
      workerConfirmedAt:
        typeof row.workerConfirmedAt === "number" ? row.workerConfirmedAt : null,
      cancellationReason: row.cancellationReason
        ? String(row.cancellationReason)
        : null,
    }))
    .filter((item) => item.id.length > 0);
}

export async function fetchServiceRequests(options?: {
  token?: string | null;
  role?: "seeker" | "provider";
  serviceId?: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<ServiceConnection[]> {
  const params = new URLSearchParams({ kind: "service" });
  if (options?.role) params.set("role", options.role);
  if (options?.serviceId) params.set("serviceId", options.serviceId);
  if (typeof options?.limit === "number") params.set("limit", String(options.limit));

  const res = await api<unknown>(
    `/interactions?${params.toString()}`,
    undefined,
    "GET",
    options?.token,
    options?.signal ? { signal: options.signal } : undefined,
  );
  return normalizeServiceRequestsResponse(res);
}

export async function executeServiceRequestAction(params: {
  id: string;
  action: string;
  reason?: string;
  token?: string | null;
  scopeId?: string;
  signal?: AbortSignal;
}) {
  const lockKey = `${params.scopeId || params.token || "active"}:${params.id}`;
  if (recordActionLocks.has(lockKey)) {
    throw new ApiError(
      "An update for this request is already in progress.",
      "ACTION_IN_PROGRESS",
    );
  }
  recordActionLocks.add(lockKey);
  try {
    return await api(
      `/applications/${encodeURIComponent(params.id)}/action`,
      {
        action: params.action,
        ...(params.reason !== undefined ? { reason: params.reason } : {}),
      },
      "POST",
      params.token,
      params.signal ? { signal: params.signal } : undefined,
    );
  } finally {
    recordActionLocks.delete(lockKey);
  }
}

export function applyOptimisticServiceRequestUpdate(
  items: ServiceConnection[] | undefined,
  params: {
    id: string;
    action: string;
    reason?: string;
    isProvider: boolean;
    nowSec?: number;
  },
): ServiceConnection[] | undefined {
  if (!Array.isArray(items)) return items;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  return items.map((item) => {
    if (item.id !== params.id) return item;
    if (params.action === "confirm") {
      const otherConfirmed = params.isProvider
        ? item.workerConfirmedAt
        : item.ownerConfirmedAt;
      return {
        ...item,
        status: otherConfirmed ? "COMPLETED" : "IN_PROGRESS",
        ...(params.isProvider
          ? { ownerConfirmedAt: item.ownerConfirmedAt || nowSec }
          : { workerConfirmedAt: item.workerConfirmedAt || nowSec }),
      };
    }

    let nextStatus: ServiceRequestStatus = item.status;
    if (params.action === "accept") nextStatus = "ACCEPTED";
    else if (params.action === "reject") nextStatus = "REJECTED";
    else if (params.action === "withdraw") nextStatus = "WITHDRAWN";
    else if (params.action === "cancel") {
      nextStatus = params.isProvider
        ? "CANCELLED_BY_PROVIDER"
        : "CANCELLED_BY_SEEKER";
    }

    return {
      ...item,
      status: nextStatus,
      ...(params.reason ? { cancellationReason: params.reason } : {}),
    };
  });
}

export function rollbackSingleServiceRequest(
  items: ServiceConnection[] | undefined,
  previousItem: ServiceConnection | null | undefined,
): ServiceConnection[] | undefined {
  if (!Array.isArray(items) || !previousItem) return items;
  return items.map((item) => (item.id === previousItem.id ? previousItem : item));
}

export function applyOptimisticServiceRequestCaches(
  client: QueryClient,
  scopeId: string,
  params: {
    id: string;
    action: string;
    reason?: string;
    isProvider: boolean;
    serviceId?: string | null;
  },
): {
  previousItem: ServiceConnection | null;
  previousDetail: Record<string, unknown> | null;
  affectedListingKeys: Array<readonly unknown[]>;
  mutationSeq: number;
} {
  const recordKey = `${scopeId}:${params.id}`;
  const mutationSeq = ++nextActionSeq;
  recordMutationSeq(recordKey, mutationSeq);

  const interactionsKey = ["service-requests-interactions", scopeId] as const;
  const activitySummaryKey = ["service-activity-summary", scopeId] as const;
  const dashboardRecentKey = ["service-dashboard-recent-split", scopeId] as const;
  const connectionKey = ["connection", params.id, scopeId] as const;

  const listingQueries = client.getQueriesData<ServiceConnection[]>({
    predicate: ({ queryKey }) =>
      queryKey[0] === "service-requests" &&
      queryKey[1] === scopeId &&
      (!params.serviceId || queryKey[2] === params.serviceId),
  });
  const affectedListingKeys = listingQueries.map(([k]) => k as readonly unknown[]);

  let previousItem: ServiceConnection | null = null;
  const allCandidates: Array<ServiceConnection[] | undefined> = [
    client.getQueryData<ServiceConnection[]>(interactionsKey),
    client.getQueryData<ServiceConnection[]>(activitySummaryKey),
    client.getQueryData<ServiceConnection[]>(dashboardRecentKey),
    ...listingQueries.map(([, data]) => data),
  ];
  for (const list of allCandidates) {
    if (!Array.isArray(list)) continue;
    const match = list.find((item) => item.id === params.id);
    if (match) {
      previousItem = { ...match };
      break;
    }
  }

  const prevDetail = client.getQueryData<Record<string, unknown>>(connectionKey);
  const previousDetail =
    prevDetail && typeof prevDetail === "object" ? { ...prevDetail } : null;

  const updateFn = (old: ServiceConnection[] | undefined) =>
    applyOptimisticServiceRequestUpdate(old, params);

  client.setQueryData<ServiceConnection[]>(interactionsKey, updateFn);
  client.setQueryData<ServiceConnection[]>(activitySummaryKey, updateFn);
  client.setQueryData<ServiceConnection[]>(dashboardRecentKey, updateFn);
  for (const listingKey of affectedListingKeys) {
    client.setQueryData<ServiceConnection[]>(listingKey, updateFn);
  }

  if (previousDetail) {
    const updatedDetailRow = applyOptimisticServiceRequestUpdate(
      [
        {
          id: params.id,
          kind: "service",
          jobId: null,
          serviceId: params.serviceId ?? null,
          status: String(previousDetail.status || "PENDING") as ServiceRequestStatus,
          ownerId: "",
          workerId: "",
          title: String(previousDetail.title || ""),
          otherId: String(previousDetail.otherId || ""),
          otherName: String(previousDetail.otherName || ""),
          otherPhone: null,
          otherPhotoUrl: null,
          area: String(previousDetail.area || ""),
          createdAt: Number(previousDetail.createdAt || 0),
          ownerConfirmedAt: (previousDetail.ownerConfirmedAt as number | null) ?? null,
          workerConfirmedAt: (previousDetail.workerConfirmedAt as number | null) ?? null,
        },
      ],
      params,
    )?.[0];
    if (updatedDetailRow) {
      client.setQueryData<Record<string, unknown>>(connectionKey, (old) =>
        old
          ? {
              ...old,
              status: updatedDetailRow.status,
              ownerConfirmedAt: updatedDetailRow.ownerConfirmedAt,
              workerConfirmedAt: updatedDetailRow.workerConfirmedAt,
              ...(updatedDetailRow.cancellationReason
                ? { cancellationReason: updatedDetailRow.cancellationReason }
                : {}),
            }
          : old,
      );
    }
  }

  return { previousItem, previousDetail, affectedListingKeys, mutationSeq };
}

export function rollbackServiceRequestCaches(
  client: QueryClient,
  scopeId: string,
  previousItem: ServiceConnection | null | undefined,
  affectedListingKeys: Array<readonly unknown[]> = [],
  options?: {
    mutationSeq?: number;
    previousDetail?: Record<string, unknown> | null;
    recordId?: string;
  },
): void {
  const targetId = previousItem?.id || options?.recordId;
  if (!targetId) return;
  if (
    options?.mutationSeq !== undefined &&
    latestSeqByRecord.get(`${scopeId}:${targetId}`) !== options.mutationSeq
  ) {
    // A newer action or success superseded this failed attempt; never clobber newer state.
    return;
  }

  if (previousItem) {
    const restoreFn = (old: ServiceConnection[] | undefined) =>
      rollbackSingleServiceRequest(old, previousItem);

    client.setQueryData<ServiceConnection[]>(
      ["service-requests-interactions", scopeId],
      restoreFn,
    );
    client.setQueryData<ServiceConnection[]>(
      ["service-activity-summary", scopeId],
      restoreFn,
    );
    client.setQueryData<ServiceConnection[]>(
      ["service-dashboard-recent-split", scopeId],
      restoreFn,
    );

    if (affectedListingKeys.length > 0) {
      for (const listingKey of affectedListingKeys) {
        client.setQueryData<ServiceConnection[]>(listingKey, restoreFn);
      }
    } else {
      const listingQueries = client.getQueriesData<ServiceConnection[]>({
        predicate: ({ queryKey }) =>
          queryKey[0] === "service-requests" && queryKey[1] === scopeId,
      });
      for (const [listingKey] of listingQueries) {
        client.setQueryData<ServiceConnection[]>(listingKey, restoreFn);
      }
    }
  }

  if (options?.previousDetail) {
    client.setQueryData(["connection", targetId, scopeId], options.previousDetail);
  }
}

const SCOPED_SERVICE_REFRESH_HEADS = new Set([
  "service-requests-interactions",
  "service-requests",
  "service-dashboard-recent-split",
  "service-activity-summary",
  "service-stats",
  "service-provider-stats",
  "activity",
  "notifications",
]);

export async function invalidateScopedServiceRequestCaches(
  client: QueryClient,
  scopeId: string,
  options?: { serviceId?: string | null; connectionId?: string | null },
): Promise<void> {
  await client.invalidateQueries({
    predicate: ({ queryKey }) => {
      const head = String(queryKey[0]);
      if (head === "connection") {
        if (options?.connectionId && queryKey[1] !== options.connectionId) {
          return false;
        }
        return !queryKey[2] || queryKey[2] === scopeId;
      }
      if (!SCOPED_SERVICE_REFRESH_HEADS.has(head)) return false;
      if (head === "service-requests" && options?.serviceId) {
        return queryKey[1] === scopeId && queryKey[2] === options.serviceId;
      }
      return queryKey[1] === scopeId;
    },
  });
}
