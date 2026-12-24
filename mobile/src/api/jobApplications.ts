import type { ApplyJobV2Input } from "@bulao/domain";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./client";
import type { SearchJobsResult } from "./jobApi";
import { queryKeys } from "./queryConfig";
import {
  type SeekerApplicationCounts,
  type SeekerApplicationsPage,
  doesApplicationMatchFilter,
  updateApplicationInPages,
} from "./seekerApplications";
import type { Job } from "./types";

export const ACTIVE_JOB_APPLICATION_STATUSES = new Set([
  "PENDING",
  "ACCEPTED",
  "IN_PROGRESS",
  "COMPLETED",
]);

export function isActiveJobApplicationStatus(status?: string | null): boolean {
  return Boolean(status && ACTIVE_JOB_APPLICATION_STATUSES.has(status));
}

export type JobApplicationSummary = {
  id: string;
  status: string;
  assignmentKey?: string | null;
};

export type ApplyToJobResponse = {
  id: string;
  status?: string;
  jobId?: string;
  assignmentKey?: string | null;
  demoOffered?: boolean;
};

export type CancelJobApplicationResponse = {
  id: string;
  status?: string;
};

export type SubmitJobApplicationParams = {
  queryClient: QueryClient;
  scopeId: string;
  expectedUserId: string | null;
  getCurrentScopeId?: () => string;
  getCurrentUserId?: () => string | null;
  jobId: string;
  ownerId?: string | null;
  jobSnapshot?: Partial<Job> | null;
  input?: ApplyJobV2Input;
  postApply?: (jobId: string, input?: ApplyJobV2Input) => Promise<ApplyToJobResponse>;
  fetchJobDetail?: (jobId: string) => Promise<Job>;
};

export type SubmitJobApplicationResult = {
  id: string;
  status: string;
  jobId: string;
  assignmentKey: string | null;
  demoOffered: boolean;
  recoveredFromTimeout?: boolean;
};

export type CancelJobApplicationParams = {
  queryClient: QueryClient;
  scopeId: string;
  expectedUserId: string | null;
  getCurrentScopeId?: () => string;
  getCurrentUserId?: () => string | null;
  interactionId: string;
  jobId?: string | null;
  ownerId?: string | null;
  previousStatus?: string | null;
  reason?: string;
  postCancel?: (interactionId: string, reason: string) => Promise<CancelJobApplicationResponse>;
};

type InFlightApplyEntry = {
  assignmentKey: string | null;
  promise: Promise<SubmitJobApplicationResult>;
};

const MAX_SEQ_ENTRIES = 500;
let pipelineEpoch = 1;
const inFlightApplications = new Map<string, InFlightApplyEntry>();
const inFlightCancellations = new Map<string, Promise<CancelJobApplicationResponse>>();
const mutationSeqByJobKey = new Map<string, number>();

function makeScopedJobKey(scopeId: string, jobId: string): string {
  return `${scopeId}::${jobId}`;
}

function nextMutationSeq(scopedJobKey: string): number {
  const next = (mutationSeqByJobKey.get(scopedJobKey) ?? 0) + 1;
  if (mutationSeqByJobKey.has(scopedJobKey)) {
    mutationSeqByJobKey.delete(scopedJobKey);
  }
  mutationSeqByJobKey.set(scopedJobKey, next);
  if (mutationSeqByJobKey.size > MAX_SEQ_ENTRIES) {
    const oldestKey = mutationSeqByJobKey.keys().next().value;
    if (oldestKey !== undefined) {
      mutationSeqByJobKey.delete(oldestKey);
    }
  }
  return next;
}

function isLatestJobMutation(scopedJobKey: string, seq: number): boolean {
  return (mutationSeqByJobKey.get(scopedJobKey) ?? 0) === seq;
}

export function isJobApplicationPending(scopeId: string, jobId: string): boolean {
  return inFlightApplications.has(makeScopedJobKey(scopeId, jobId));
}

export function clearJobApplicationPipelineState(): void {
  pipelineEpoch += 1;
  inFlightApplications.clear();
  inFlightCancellations.clear();
  mutationSeqByJobKey.clear();
}

function normalizeOwnerId(value?: string | null): string {
  return String(value ?? "").trim().toLowerCase();
}

function isAmbiguousCommitError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return (
      err.isTimeout ||
      err.isNetworkError ||
      err.status === 502 ||
      err.status === 503 ||
      err.status === 504
    );
  }
  const msg = String((err as any)?.message || "").toLowerCase();
  const code = String((err as any)?.code || "");
  return (
    code === "REQUEST_TIMEOUT" ||
    code === "NETWORK_ERROR" ||
    msg.includes("timed out") ||
    msg.includes("network")
  );
}

function isDuplicateApplyError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.code === "APPLICATION_EXISTS";
  }
  return String((err as any)?.code || "") === "APPLICATION_EXISTS";
}

function updateProfileActiveJobsData(
  old: any,
  jobId: string,
  nextApp: JobApplicationSummary | null,
  countDelta: number,
  acceptedDelta: number,
  expectedCurrentAppId?: string,
) {
  if (!old || typeof old !== "object") return old;
  let changed = false;
  const patchJobItem = (item: any) => {
    if (!item || item.id !== jobId) return item;
    if (
      expectedCurrentAppId !== undefined &&
      item.myApplicationId !== expectedCurrentAppId
    ) {
      return item;
    }
    changed = true;
    const prevAccepted = Number(item.acceptedCount || 0);
    const nextAccepted = Math.max(0, prevAccepted + acceptedDelta);
    const workers = Math.max(1, Number(item.workers || 1));
    return {
      ...item,
      myApplicationId: nextApp?.id ?? null,
      myApplicationStatus: nextApp?.status ?? null,
      applicantCount:
        countDelta !== 0
          ? Math.max(0, Number(item.applicantCount || 0) + countDelta)
          : item.applicantCount,
      acceptedCount: acceptedDelta !== 0 ? nextAccepted : item.acceptedCount,
      remainingWorkers:
        acceptedDelta !== 0
          ? Math.max(0, workers - nextAccepted)
          : item.remainingWorkers,
    };
  };

  const nextActiveJobs = Array.isArray(old.activeJobs)
    ? old.activeJobs.map(patchJobItem)
    : old.activeJobs;
  if (!changed) return old;
  return {
    ...old,
    activeJobs: nextActiveJobs,
  };
}

export function syncJobApplicationAcrossCaches(params: {
  queryClient: QueryClient;
  scopeId: string;
  jobId: string;
  application: JobApplicationSummary | null;
  applicantCountDelta?: number;
  acceptedCountDelta?: number;
  cancellationReason?: string;
  /** When rolling back optimistically, only revert items still holding this marker ID. */
  expectedCurrentAppId?: string;
}): void {
  const {
    queryClient,
    scopeId,
    jobId,
    application,
    applicantCountDelta = 0,
    acceptedCountDelta = 0,
    cancellationReason,
    expectedCurrentAppId,
  } = params;

  queryClient.setQueriesData<InfiniteData<SearchJobsResult, string | undefined>>(
    { queryKey: ["jobs-nearby", scopeId] },
    (old) => {
      if (!old) return old;
      let changed = false;
      const pages = old.pages.map((page) => ({
        ...page,
        items: (page.items ?? []).map((item) => {
          if (item.id !== jobId) return item;
          if (
            expectedCurrentAppId !== undefined &&
            item.myApplication?.id !== expectedCurrentAppId
          ) {
            return item;
          }
          changed = true;
          const prevAccepted = Number(item.acceptedCount || 0);
          const nextAccepted = Math.max(0, prevAccepted + acceptedCountDelta);
          const workers = Math.max(1, Number(item.workers || 1));
          return {
            ...item,
            myApplication: application,
            applicantCount:
              applicantCountDelta !== 0
                ? Math.max(0, Number(item.applicantCount || 0) + applicantCountDelta)
                : item.applicantCount,
            acceptedCount: acceptedCountDelta !== 0 ? nextAccepted : item.acceptedCount,
            remainingWorkers:
              acceptedCountDelta !== 0
                ? Math.max(0, workers - nextAccepted)
                : item.remainingWorkers,
          };
        }),
      }));
      return changed ? { ...old, pages } : old;
    },
  );

  queryClient.setQueryData<Job>(queryKeys.jobDetail(jobId, scopeId), (old) => {
    if (!old) return old;
    if (
      expectedCurrentAppId !== undefined &&
      old.myApplication?.id !== expectedCurrentAppId
    ) {
      return old;
    }
    const prevAccepted = Number(old.acceptedCount || 0);
    const nextAccepted = Math.max(0, prevAccepted + acceptedCountDelta);
    const workers = Math.max(1, Number(old.workers || 1));
    return {
      ...old,
      myApplication: application,
      applicantCount:
        applicantCountDelta !== 0
          ? Math.max(0, Number(old.applicantCount || 0) + applicantCountDelta)
          : old.applicantCount,
      acceptedCount: acceptedCountDelta !== 0 ? nextAccepted : old.acceptedCount,
      remainingWorkers:
        acceptedCountDelta !== 0
          ? Math.max(0, workers - nextAccepted)
          : old.remainingWorkers,
    };
  });

  queryClient.setQueriesData(
    {
      predicate: ({ queryKey }) =>
        queryKey[0] === "profile" && queryKey[2] === scopeId,
    },
    (old) =>
      updateProfileActiveJobsData(
        old,
        jobId,
        application,
        applicantCountDelta,
        acceptedCountDelta,
        expectedCurrentAppId,
      ),
  );

  if (application?.id && expectedCurrentAppId === undefined) {
    queryClient.setQueriesData<InfiniteData<SeekerApplicationsPage, unknown>>(
      { queryKey: ["seeker-applications", scopeId] },
      (old) =>
        updateApplicationInPages(old, application.id, (item) => ({
          ...item,
          status: application.status,
          ...(cancellationReason !== undefined ? { cancellationReason } : {}),
        })),
    );
  }
}

function invalidateDerivedJobQueries(
  queryClient: QueryClient,
  scopeId: string,
): void {
  const activeOnlyKeys = new Set([
    "seeker-applications",
    "seeker-application-target",
    "seeker-notifications",
    "seeker-completion-activity",
    "notifications",
    "activity",
    "activity-interactions",
    "provider-recent-jobs",
    "provider-stats",
    "my-jobs",
  ]);
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => {
      const head = String(queryKey[0]);
      if (!activeOnlyKeys.has(head)) return false;
      if (head.startsWith("seeker-") && queryKey.length > 1) {
        return queryKey[1] === scopeId;
      }
      return true;
    },
    refetchType: "active",
  });
}

function getCachedJobForApply(
  queryClient: QueryClient,
  scopeId: string,
  jobId: string,
): Partial<Job> | undefined {
  const detail = queryClient.getQueryData<Job>(queryKeys.jobDetail(jobId, scopeId));
  if (detail) return detail;
  const nearbyEntries = queryClient.getQueriesData<InfiniteData<SearchJobsResult, unknown>>({
    queryKey: ["jobs-nearby", scopeId],
  });
  for (const [, data] of nearbyEntries) {
    for (const page of data?.pages ?? []) {
      const match = (page.items ?? []).find((item) => item.id === jobId);
      if (match) return match;
    }
  }
  const profileEntries = queryClient.getQueriesData<any>({
    predicate: ({ queryKey }) =>
      queryKey[0] === "profile" && queryKey[2] === scopeId,
  });
  for (const [, data] of profileEntries) {
    const activeMatch = Array.isArray(data?.activeJobs)
      ? data.activeJobs.find((item: any) => item?.id === jobId)
      : undefined;
    if (activeMatch) {
      return {
        ...activeMatch,
        myApplication: activeMatch.myApplicationStatus
          ? {
              id: activeMatch.myApplicationId || activeMatch.id,
              status: activeMatch.myApplicationStatus,
            }
          : null,
      };
    }
  }
  return undefined;
}

export async function submitJobApplication(
  params: SubmitJobApplicationParams,
): Promise<SubmitJobApplicationResult> {
  const {
    queryClient,
    scopeId,
    expectedUserId,
    getCurrentScopeId,
    getCurrentUserId,
    jobId,
    input,
  } = params;

  const requestedAssignmentKey = input?.assignmentIds?.[0] ?? null;
  const lockKey = makeScopedJobKey(scopeId, jobId);
  const existingEntry = inFlightApplications.get(lockKey);
  if (existingEntry) {
    if (existingEntry.assignmentKey !== requestedAssignmentKey) {
      throw new ApiError(
        "Your application for another role opening on this job is currently in progress. Please wait.",
        "CONCURRENT_APPLICATION_CONFLICT",
      );
    }
    return existingEntry.promise;
  }

  const cachedJob = params.jobSnapshot ?? getCachedJobForApply(queryClient, scopeId, jobId);
  const effectiveOwnerId = params.ownerId ?? cachedJob?.ownerId ?? null;

  if (
    expectedUserId &&
    effectiveOwnerId &&
    normalizeOwnerId(expectedUserId) === normalizeOwnerId(effectiveOwnerId)
  ) {
    throw new Error("You are the owner of this job posting and cannot apply to it.");
  }

  if (isActiveJobApplicationStatus(cachedJob?.myApplication?.status)) {
    throw new Error("You have already applied to this job.");
  }

  if (cachedJob?.status && cachedJob.status !== "PUBLISHED") {
    throw new Error("This job is no longer accepting applications.");
  }
  if (
    typeof cachedJob?.remainingWorkers === "number" &&
    cachedJob.remainingWorkers <= 0
  ) {
    throw new Error("This job has already filled all available openings.");
  }

  const startEpoch = pipelineEpoch;
  const seq = nextMutationSeq(lockKey);
  const isSameContext = () => {
    if (pipelineEpoch !== startEpoch) return false;
    if (getCurrentScopeId && getCurrentScopeId() !== scopeId) return false;
    if (getCurrentUserId && getCurrentUserId() !== expectedUserId) return false;
    return isLatestJobMutation(lockKey, seq);
  };

  const postApplyFn =
    params.postApply ??
    ((targetJobId: string, body?: ApplyJobV2Input) =>
      api<ApplyToJobResponse>(`/jobs/${targetJobId}/apply`, body ?? {}, "POST"));
  const fetchJobDetailFn =
    params.fetchJobDetail ??
    ((targetJobId: string) => api<Job>(`/jobs/${encodeURIComponent(targetJobId)}`));

  const runPromise = (async (): Promise<SubmitJobApplicationResult> => {
    // Cancel only job-detail queries for this specific jobId so sibling jobs'
    // mutations/updates (e.g. Job B while Job A runs) are never disrupted.
    await queryClient.cancelQueries({ queryKey: queryKeys.jobDetail(jobId, scopeId) });

    if (!isSameContext()) {
      throw new ApiError("Account switched while submitting application.", "REQUEST_CANCELLED");
    }

    const previousAppForJob: JobApplicationSummary | null = cachedJob?.myApplication
      ? {
          id: cachedJob.myApplication.id,
          status: cachedJob.myApplication.status,
          assignmentKey: cachedJob.myApplication.assignmentKey ?? null,
        }
      : null;
    const optimisticId = `optimistic-${jobId}`;
    const applicantDelta = previousAppForJob ? 0 : 1;
    const countsKey = queryKeys.seekerApplicationCounts(scopeId);
    const hadCountsCache = Boolean(queryClient.getQueryData<SeekerApplicationCounts>(countsKey));

    syncJobApplicationAcrossCaches({
      queryClient,
      scopeId,
      jobId,
      application: {
        id: optimisticId,
        status: "PENDING",
        assignmentKey: requestedAssignmentKey,
      },
      applicantCountDelta: applicantDelta,
    });
    if (hadCountsCache) {
      queryClient.setQueryData<SeekerApplicationCounts>(countsKey, (curr) =>
        curr
          ? {
              ...curr,
              all: curr.all + 1,
              PENDING: curr.PENDING + 1,
            }
          : curr,
      );
    }

    // Surgical per-job rollback: never restore full-list snapshots so concurrent
    // Job B updates and counts remain completely intact if Job A fails later.
    const rollbackThisJobOnly = () => {
      syncJobApplicationAcrossCaches({
        queryClient,
        scopeId,
        jobId,
        application: previousAppForJob,
        applicantCountDelta: -applicantDelta,
        expectedCurrentAppId: optimisticId,
      });
      if (hadCountsCache) {
        queryClient.setQueryData<SeekerApplicationCounts>(countsKey, (curr) =>
          curr
            ? {
                ...curr,
                all: Math.max(0, curr.all - 1),
                PENDING: Math.max(0, curr.PENDING - 1),
              }
            : curr,
        );
      }
    };

    try {
      const created = await postApplyFn(jobId, input);
      if (!isSameContext()) {
        throw new ApiError("Account changed before application response.", "REQUEST_CANCELLED");
      }

      const authoritativeApp: JobApplicationSummary = {
        id: created.id,
        status: created.status || "PENDING",
        assignmentKey: created.assignmentKey ?? requestedAssignmentKey,
      };
      // Replace optimistic marker id with real server id without double-counting applicantCount.
      syncJobApplicationAcrossCaches({
        queryClient,
        scopeId,
        jobId,
        application: authoritativeApp,
        applicantCountDelta: 0,
      });
      invalidateDerivedJobQueries(queryClient, scopeId);

      return {
        id: authoritativeApp.id,
        status: authoritativeApp.status,
        jobId: created.jobId || jobId,
        assignmentKey: authoritativeApp.assignmentKey ?? null,
        demoOffered: Boolean(created.demoOffered),
      };
    } catch (err) {
      if (!isSameContext()) {
        throw err;
      }

      const ambiguousTimeout = isAmbiguousCommitError(err);
      const duplicateExists = isDuplicateApplyError(err);

      if (ambiguousTimeout || duplicateExists) {
        let verifiedJob: Job | null = null;
        try {
          verifiedJob = await fetchJobDetailFn(jobId);
        } catch {
          verifiedJob = null;
        }
        if (!isSameContext()) {
          throw err;
        }
        const latestApp = verifiedJob?.myApplication;
        if (latestApp?.id && isActiveJobApplicationStatus(latestApp.status)) {
          const assignmentMatches =
            !requestedAssignmentKey ||
            latestApp.assignmentKey === requestedAssignmentKey;

          // Sync the real server state for this job only so caches show truth,
          // preserving applicantCount increment only if we transitioned from non-active -> active.
          syncJobApplicationAcrossCaches({
            queryClient,
            scopeId,
            jobId,
            application: {
              id: latestApp.id,
              status: latestApp.status,
              assignmentKey: latestApp.assignmentKey ?? null,
            },
            applicantCountDelta: 0,
          });
          queryClient.setQueryData<Job>(queryKeys.jobDetail(jobId, scopeId), (prev) =>
            prev
              ? {
                  ...prev,
                  ...verifiedJob,
                  myApplication: {
                    id: latestApp.id,
                    status: latestApp.status,
                    assignmentKey: latestApp.assignmentKey ?? null,
                  },
                }
              : verifiedJob ?? prev,
          );
          invalidateDerivedJobQueries(queryClient, scopeId);

          if (ambiguousTimeout && assignmentMatches) {
            return {
              id: latestApp.id,
              status: latestApp.status,
              jobId,
              assignmentKey: latestApp.assignmentKey ?? requestedAssignmentKey,
              demoOffered: Boolean(verifiedJob?.v2?.demo?.offered),
              recoveredFromTimeout: true,
            };
          }

          if (ambiguousTimeout && !assignmentMatches) {
            // An older active application for another assignment existed; never report this as
            // a recovered commit for requestedAssignmentKey. Roll back counts bump if pre-existing.
            if (hadCountsCache) {
              queryClient.setQueryData<SeekerApplicationCounts>(countsKey, (curr) =>
                curr
                  ? {
                      ...curr,
                      all: Math.max(0, curr.all - 1),
                      PENDING: Math.max(0, curr.PENDING - 1),
                    }
                  : curr,
              );
            }
            throw new ApiError(
              "You already have an active application on another opening for this job.",
              "APPLICATION_EXISTS",
              undefined,
              undefined,
              409,
            );
          }

          // Genuine 409 APPLICATION_EXISTS: roll back the optimistic count bump since DB row already existed,
          // while leaving the synced real application record in cache.
          if (hadCountsCache) {
            queryClient.setQueryData<SeekerApplicationCounts>(countsKey, (curr) =>
              curr
                ? {
                    ...curr,
                    all: Math.max(0, curr.all - 1),
                    PENDING: Math.max(0, curr.PENDING - 1),
                  }
                : curr,
            );
          }
          throw err;
        }
      }

      if (isSameContext()) {
        rollbackThisJobOnly();
      }
      throw err;
    }
  })().finally(() => {
    const current = inFlightApplications.get(lockKey);
    if (current?.promise === runPromise) {
      inFlightApplications.delete(lockKey);
    }
  });

  inFlightApplications.set(lockKey, {
    assignmentKey: requestedAssignmentKey,
    promise: runPromise,
  });
  return runPromise;
}

export async function cancelJobApplication(
  params: CancelJobApplicationParams,
): Promise<CancelJobApplicationResponse> {
  const {
    queryClient,
    scopeId,
    expectedUserId,
    getCurrentScopeId,
    getCurrentUserId,
    interactionId,
    jobId,
    previousStatus,
    reason = "",
  } = params;

  const cancelLockKey = `${scopeId}::cancel::${interactionId}`;
  const existingPromise = inFlightCancellations.get(cancelLockKey);
  if (existingPromise) {
    return existingPromise;
  }

  const startEpoch = pipelineEpoch;
  const scopedJobKey = jobId ? makeScopedJobKey(scopeId, jobId) : null;
  const seq = scopedJobKey ? nextMutationSeq(scopedJobKey) : 0;
  const isSameContext = () => {
    if (pipelineEpoch !== startEpoch) return false;
    if (getCurrentScopeId && getCurrentScopeId() !== scopeId) return false;
    if (getCurrentUserId && getCurrentUserId() !== expectedUserId) return false;
    if (scopedJobKey && !isLatestJobMutation(scopedJobKey, seq)) return false;
    return true;
  };

  const postCancelFn =
    params.postCancel ??
    ((targetId: string, cancelReason: string) =>
      api<CancelJobApplicationResponse>(
        `/applications/${encodeURIComponent(targetId)}/action`,
        { action: "cancel", reason: cancelReason },
      ));

  const runPromise = (async (): Promise<CancelJobApplicationResponse> => {
    const res = await postCancelFn(interactionId, reason);
    if (!isSameContext()) {
      return res;
    }

    const cancelledApp: JobApplicationSummary = {
      id: interactionId,
      status: res.status || "CANCELLED_BY_SEEKER",
    };
    const wasAcceptedSeat =
      previousStatus === "ACCEPTED" || previousStatus === "IN_PROGRESS";

    if (jobId) {
      syncJobApplicationAcrossCaches({
        queryClient,
        scopeId,
        jobId,
        application: cancelledApp,
        applicantCountDelta: 0,
        acceptedCountDelta: wasAcceptedSeat ? -1 : 0,
        cancellationReason: reason,
      });
    } else {
      queryClient.setQueriesData<InfiniteData<SeekerApplicationsPage, unknown>>(
        { queryKey: ["seeker-applications", scopeId] },
        (prev) =>
          updateApplicationInPages(prev, interactionId, (item) => ({
            ...item,
            status: cancelledApp.status,
            cancellationReason: reason,
          })),
      );
    }

    queryClient.setQueryData<SeekerApplicationCounts>(
      queryKeys.seekerApplicationCounts(scopeId),
      (prev) => {
        if (!prev) return prev;
        const resolvedPrevStatus = previousStatus || "PENDING";
        return {
          ...prev,
          all: doesApplicationMatchFilter({ status: resolvedPrevStatus }, "all")
            ? Math.max(0, prev.all - 1)
            : prev.all,
          PENDING: resolvedPrevStatus === "PENDING" ? Math.max(0, prev.PENDING - 1) : prev.PENDING,
          ACCEPTED:
            resolvedPrevStatus === "ACCEPTED" || resolvedPrevStatus === "IN_PROGRESS"
              ? Math.max(0, prev.ACCEPTED - 1)
              : prev.ACCEPTED,
          CANCELLED: prev.CANCELLED + 1,
        };
      },
    );

    invalidateDerivedJobQueries(queryClient, scopeId);
    return {
      id: interactionId,
      status: cancelledApp.status,
    };
  })().finally(() => {
    if (inFlightCancellations.get(cancelLockKey) === runPromise) {
      inFlightCancellations.delete(cancelLockKey);
    }
  });

  inFlightCancellations.set(cancelLockKey, runPromise);
  return runPromise;
}
