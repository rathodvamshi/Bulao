export type ActivityFilter = "active" | "interested" | "hired" | "completed";

export type ClassifiedFailure = {
  kind: "network" | "unauthorized" | "deleted" | "server";
  message: string;
};

export function normalizeActivityFilter(raw?: string | null): ActivityFilter | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "history" || trimmed === "completed") return "completed";
  if (trimmed === "interested" || trimmed === "hired" || trimmed === "active") {
    return trimmed;
  }
  return undefined;
}

export function classifyJobLookupFailure(error: unknown): ClassifiedFailure | null {
  if (!error || typeof error !== "object") {
    return {
      kind: "server",
      message: "Couldn't load this job right now. Please try again.",
    };
  }

  const err = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
    name?: unknown;
    isCancelled?: unknown;
    isNetworkError?: unknown;
    isTimeout?: unknown;
  };

  if (err.isCancelled === true || err.code === "REQUEST_CANCELLED" || err.name === "AbortError") {
    return null;
  }

  const status = typeof err.status === "number" ? err.status : undefined;
  const code = typeof err.code === "string" ? err.code : "";
  const msg = typeof err.message === "string" ? err.message : "";

  if (
    err.isNetworkError === true ||
    err.isTimeout === true ||
    code === "NETWORK_ERROR" ||
    code === "REQUEST_TIMEOUT" ||
    status === 0 ||
    (!status && /network request failed|timed out|offline|fetch failed/i.test(msg))
  ) {
    return {
      kind: "network",
      message: "Connection error. Check your internet and try again.",
    };
  }

  if (status === 401 || status === 403 || code === "UNAUTHORIZED" || code === "FORBIDDEN") {
    return {
      kind: "unauthorized",
      message: "You don't have access to this job.",
    };
  }

  if (
    status === 404 ||
    code === "NOT_FOUND" ||
    code === "JOB_NOT_FOUND" ||
    code === "NOTIFICATION_NOT_FOUND"
  ) {
    return {
      kind: "deleted",
      message: "This job was deleted and is no longer available.",
    };
  }

  return {
    kind: "server",
    message: "Couldn't load this job right now. Please try again.",
  };
}

export type ActivityNotificationPlan<TJob extends { id: string; status: string }> =
  | { status: "loading" }
  | { status: "error"; failure: ClassifiedFailure; clearJobId: boolean }
  | { status: "deleted"; message: string; clearJobId: true }
  | { status: "ready"; filter: ActivityFilter; job: TJob };

export function resolveActivityNotificationPlan<TJob extends { id: string; status: string }>(params: {
  requestedFilter?: string | null;
  job?: TJob | null;
  isError: boolean;
  error?: unknown;
  isJobCompletedFn: (job: TJob) => boolean;
}): ActivityNotificationPlan<TJob> {
  if (params.job) {
    if (params.job.status === "DELETED") {
      return {
        status: "deleted",
        message: "This job was deleted and is no longer available.",
        clearJobId: true,
      };
    }
    const explicitFilter = normalizeActivityFilter(params.requestedFilter);
    const derivedFilter: ActivityFilter = explicitFilter
      ? explicitFilter
      : params.isJobCompletedFn(params.job)
        ? "completed"
        : params.job.status === "FILLED"
          ? "hired"
          : "interested";
    return {
      status: "ready",
      filter: derivedFilter,
      job: params.job,
    };
  }

  if (params.isError) {
    const failure = classifyJobLookupFailure(params.error);
    if (!failure) {
      return { status: "loading" };
    }
    return {
      status: "error",
      failure,
      clearJobId: true,
    };
  }

  return { status: "loading" };
}
