import type { InfiniteData } from "@tanstack/react-query";
import { classifyJobLookupFailure } from "../features/provider/activityNotification";
import type { SeekerApplicationsPage } from "../api/seekerApplications";

/**
 * Ensures one action produces at most one navigation and cancels pending
 * delayed redirects on manual navigation, screen exit, logout, or account switch.
 */
export function createSingleNavigationController() {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let hasNavigated = false;
  let cancelled = false;
  let activeScopeId: string | null = null;

  const clearPendingTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    beginSession(scopeId: string | null) {
      clearPendingTimer();
      hasNavigated = false;
      cancelled = false;
      activeScopeId = scopeId;
    },

    scheduleRedirect(
      delayMs: number,
      getCurrentScopeId: () => string | null,
      navigate: () => void,
    ): boolean {
      clearPendingTimer();
      const expectedScopeId = activeScopeId;
      if (cancelled || hasNavigated || getCurrentScopeId() !== expectedScopeId) {
        return false;
      }
      timer = setTimeout(() => {
        timer = null;
        if (cancelled || hasNavigated || getCurrentScopeId() !== expectedScopeId) {
          return;
        }
        hasNavigated = true;
        navigate();
      }, delayMs);
      return true;
    },

    navigateNow(getCurrentScopeId: () => string | null, navigate: () => void): boolean {
      clearPendingTimer();
      const expectedScopeId = activeScopeId;
      if (cancelled || hasNavigated || getCurrentScopeId() !== expectedScopeId) {
        return false;
      }
      hasNavigated = true;
      navigate();
      return true;
    },

    cancel() {
      clearPendingTimer();
      cancelled = true;
    },

    hasPendingTimer(): boolean {
      return timer !== null;
    },

    hasNavigatedOnce(): boolean {
      return hasNavigated;
    },
  };
}

/**
 * Determines whether opening/updating a completion confirmation sheet should
 * initialize fresh state or preserve in-progress user ratings and feedback.
 */
export function resolveCompletionSheetTransition(params: {
  visible: boolean;
  interactionId?: string | null;
  interactionStatus?: string | null;
  activeInteractionId: string | null;
}):
  | { action: "initialize"; nextActiveInteractionId: string; initialStep: "prompt" | "rating" }
  | { action: "preserve" }
  | { action: "idle" } {
  if (!params.visible || !params.interactionId) {
    return { action: "idle" };
  }
  if (params.activeInteractionId === params.interactionId) {
    return { action: "preserve" };
  }
  return {
    action: "initialize",
    nextActiveInteractionId: params.interactionId,
    initialStep: params.interactionStatus === "COMPLETED" ? "rating" : "prompt",
  };
}

/**
 * Prevents failed/offline/job/interaction detail lookups from firing unrelated /services/:id fallbacks.
 * Requires explicit `fallbackTarget === "service_profile"` destination intent and a 404/NOT_FOUND lookup failure;
 * never assumes an interaction ID (whether kind is undefined, "job", or "service") is a service listing ID.
 */
export function shouldQueryServiceProfileFallback(params: {
  id?: string | null;
  kind?: string | null;
  fallbackTarget?: string | null;
  hasToken: boolean;
  detailsIsError: boolean;
  detailsError: unknown;
  detailsIsPending: boolean;
  detailsData: unknown;
}): boolean {
  if (!params.id || !params.hasToken) return false;
  if (params.fallbackTarget !== "service_profile") return false;
  if (params.kind === "job") return false;
  if (params.detailsData || params.detailsIsPending) return false;
  if (params.detailsIsError) {
    const classified = classifyJobLookupFailure(params.detailsError);
    return classified?.kind === "deleted";
  }
  return false;
}

/**
 * Routes "Review job" actions consistently to the job detail screen when jobId exists.
 */
export function resolveJobReviewDestination(interaction: {
  id?: string | null;
  jobId?: string | null;
}): { pathname: string; params?: { id: string; kind: "job" } } | null {
  if (interaction.jobId) {
    return { pathname: `/jobs/${interaction.jobId}` };
  }
  if (interaction.id) {
    return { pathname: "/requests/[id]", params: { id: interaction.id, kind: "job" } };
  }
  return null;
}

const CANCELLED_APP_STATUSES = new Set([
  "CANCELLED",
  "CANCELLED_BY_SEEKER",
  "CANCELLED_BY_PROVIDER",
  "WITHDRAWN",
]);

/**
 * Guards delayed cancelled-application cache cleanup against refreshes, reapplies,
 * unmounts, logouts, and account switches.
 */
export function removeCancelledApplicationIfSafe(params: {
  current: InfiniteData<SeekerApplicationsPage, unknown> | undefined;
  targetId: string;
  expectedEpoch: number;
  getCurrentEpoch: () => number;
  expectedScopeId: string;
  getCurrentScopeId: () => string | null;
}): InfiniteData<SeekerApplicationsPage, unknown> | undefined {
  if (
    !params.current ||
    params.getCurrentEpoch() !== params.expectedEpoch ||
    params.getCurrentScopeId() !== params.expectedScopeId
  ) {
    return params.current;
  }

  let changed = false;
  const nextPages = params.current.pages.map((page) => {
    const target = page.items.find((item) => item.id === params.targetId);
    if (!target || !CANCELLED_APP_STATUSES.has(target.status)) {
      return page;
    }
    changed = true;
    const nextItems = page.items.filter((item) => item.id !== params.targetId);
    return {
      ...page,
      items: nextItems,
      ...(typeof page.total === "number" ? { total: Math.max(0, page.total - 1) } : {}),
    };
  });

  return changed ? { ...params.current, pages: nextPages } : params.current;
}
