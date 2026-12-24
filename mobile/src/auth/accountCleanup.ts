import { clearServiceRequestTracking } from "../api/serviceRequests";
import { queryScopeId } from "../api/queryConfig";
import { useJobDraftStore } from "../features/post-job/store/useJobDraftStore";
import { useJobsNotification } from "../store/jobsNotification";
import { useLocation } from "../store/location";

export type SessionTransitionInfo = {
  prevUserId: string | null;
  nextUserId: string | null;
  prevToken: string | null;
  reason: "login" | "logout";
};

/**
 * Synchronously isolates all client-side account state on logout or user switch.
 * Runs before any network revocation so delayed responses or fast account changes
 * can never affect a newly signed-in account.
 */
export function cleanupScopedAccountState({
  prevUserId,
  nextUserId,
  prevToken,
}: Omit<SessionTransitionInfo, "reason">): void {
  const locationStore = useLocation.getState();
  if (locationStore.activeUserId !== nextUserId) {
    locationStore.setActiveUser(nextUserId);
  }

  const jobsNotificationStore = useJobsNotification.getState();
  if (jobsNotificationStore.activeUserId !== nextUserId) {
    jobsNotificationStore.setActiveUser(nextUserId);
  }

  void useJobDraftStore.getState().setActiveUser(nextUserId);

  if (prevUserId || prevToken) {
    clearServiceRequestTracking(queryScopeId(prevUserId, prevToken));
  }
}
