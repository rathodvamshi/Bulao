export type NotificationRole = "seeker" | "provider";
export type NotificationContext = "work" | "hire" | "service";

export type PushDestination = {
  notificationId: string;
  recipientUserId?: string;
  role: NotificationRole;
  context: NotificationContext;
  type?: string;
  jobId?: string;
  interactionId?: string;
  serviceId?: string;
  organizationId?: string;
  ratingId?: string;
};

export type NotificationNavigationTarget =
  | { pathname: "/jobs/[id]"; params: { id: string } }
  | {
      pathname: "/activity";
      params: {
        filter: "interested" | "hired" | "completed";
        jobId?: string;
        completionInteractionId?: string;
      };
    }
  | {
      pathname: "/find-work";
      params: {
        tab: "applications";
        applicationId?: string;
        completionInteractionId?: string;
      };
    }
  | { pathname: "/requests/[id]"; params: { id: string; kind: "job" | "service" } }
  | { pathname: "/rating-received"; params: { interactionId: string; role: NotificationRole } }
  | { pathname: "/service-details"; params: { id: string } }
  | { pathname: "/organization/[id]"; params: { id: string } }
  | { pathname: "/organization/manage"; params: { id: string } }
  | {
      pathname: "/notifications";
      params: {
        role: NotificationRole;
        context: NotificationContext;
        notificationId?: string;
      };
    };

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseNotificationData(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

export function destinationFromPushData(data: unknown): PushDestination | null {
  const obj = parseNotificationData(data);
  const notificationId = nonEmptyString(obj.notificationId);
  if (
    !notificationId ||
    (obj.role !== "seeker" && obj.role !== "provider") ||
    (obj.context !== "work" && obj.context !== "hire" && obj.context !== "service")
  ) {
    return null;
  }

  return {
    notificationId,
    recipientUserId: nonEmptyString(obj.recipientUserId) ?? nonEmptyString(obj.userId),
    role: obj.role,
    context: obj.context,
    type: nonEmptyString(obj.type),
    jobId: nonEmptyString(obj.jobId),
    interactionId: nonEmptyString(obj.interactionId),
    serviceId: nonEmptyString(obj.serviceId),
    organizationId: nonEmptyString(obj.organizationId),
    ratingId: nonEmptyString(obj.ratingId),
  };
}

export function resolveNotificationTarget(input: {
  role: NotificationRole;
  type?: string;
  jobId?: string;
  interactionId?: string;
  serviceId?: string;
  organizationId?: string;
}): NotificationNavigationTarget | null {
  const { role, type } = input;
  const jobId = nonEmptyString(input.jobId);
  const interactionId = nonEmptyString(input.interactionId);
  const serviceId = nonEmptyString(input.serviceId);
  const organizationId = nonEmptyString(input.organizationId);

  if (!type && !jobId && !interactionId && !serviceId && !organizationId) {
    return null;
  }

  // 1. Nearby job alert -> open job details directly
  if (type === "NEW_JOB_NEARBY" && jobId) {
    return { pathname: "/jobs/[id]", params: { id: jobId } };
  }

  // 2. Applicant created -> provider views applicants for that job posting
  if (type === "APPLICATION_CREATED" && role === "provider" && jobId) {
    return { pathname: "/activity", params: { filter: "interested", jobId } };
  }

  // 3. Application accepted -> seeker views their accepted applications
  if (type === "APPLICATION_ACCEPTED" && role === "seeker" && interactionId) {
    return {
      pathname: "/find-work",
      params: { tab: "applications", applicationId: interactionId },
    };
  }

  // 4. Rejected & cancelled application updates -> interaction request details
  if (
    (type === "APPLICATION_REJECTED" ||
      type === "APPLICATION_CANCELLED_BY_SEEKER" ||
      type === "APPLICATION_CANCELLED_BY_PROVIDER" ||
      (type && type.includes("CANCELLED"))) &&
    interactionId
  ) {
    return { pathname: "/requests/[id]", params: { id: interactionId, kind: "job" } };
  }

  // 5. Job review received -> rating details screen
  if (type === "REVIEW_RECEIVED" && interactionId) {
    return { pathname: "/rating-received", params: { interactionId, role } };
  }

  // 6. Service review received -> interaction rating details if available, else service details & reviews
  if (type === "SERVICE_REVIEW_RECEIVED") {
    if (interactionId) {
      return { pathname: "/rating-received", params: { interactionId, role } };
    }
    if (serviceId) {
      return { pathname: "/service-details", params: { id: serviceId } };
    }
  }

  // 7. Job completion confirmation, completed, or completion disputed
  if (
    type === "JOB_COMPLETION_CONFIRMATION" ||
    type === "JOB_COMPLETED" ||
    type === "JOB_COMPLETION_REJECTED"
  ) {
    if (type === "JOB_COMPLETED" && role === "provider" && interactionId) {
      return {
        pathname: "/activity",
        params: { filter: "completed", completionInteractionId: interactionId },
      };
    }
    if (type === "JOB_COMPLETION_REJECTED" && interactionId) {
      if (role === "seeker") {
        return {
          pathname: "/find-work",
          params: { tab: "applications", completionInteractionId: interactionId },
        };
      }
      return { pathname: "/requests/[id]", params: { id: interactionId, kind: "job" } };
    }
    if (role === "provider" && jobId) {
      return { pathname: "/activity", params: { filter: "hired", jobId } };
    }
    if (role === "seeker" && interactionId) {
      return {
        pathname: "/find-work",
        params: { tab: "applications", completionInteractionId: interactionId },
      };
    }
    if (interactionId) {
      return { pathname: "/requests/[id]", params: { id: interactionId, kind: "job" } };
    }
  }

  // 8. Worksite location or job details updated
  if (type === "JOB_LOCATION_UPDATED" || type === "JOB_UPDATED") {
    if (interactionId) {
      return { pathname: "/requests/[id]", params: { id: interactionId, kind: "job" } };
    }
    if (jobId) {
      return { pathname: "/jobs/[id]", params: { id: jobId } };
    }
  }

  // 9. Organization / business notifications
  if ((type && type.startsWith("ORGANIZATION_")) || (organizationId && !jobId && !interactionId && !serviceId)) {
    if (organizationId) {
      if (type?.includes("MANAGE") || type === "ORGANIZATION_ACTION_REQUIRED") {
        return { pathname: "/organization/manage", params: { id: organizationId } };
      }
      return { pathname: "/organization/[id]", params: { id: organizationId } };
    }
  }

  // 10. Service requests, updates & offline payments
  if (type && type.startsWith("SERVICE_")) {
    if (interactionId) {
      return { pathname: "/requests/[id]", params: { id: interactionId, kind: "service" } };
    }
    if (serviceId) {
      return { pathname: "/service-details", params: { id: serviceId } };
    }
  }

  // 11. Safe identifier fallbacks
  if (role === "provider" && jobId) {
    return { pathname: "/activity", params: { filter: "interested", jobId } };
  }
  if (interactionId) {
    return {
      pathname: "/requests/[id]",
      params: { id: interactionId, kind: type?.startsWith("SERVICE_") ? "service" : "job" },
    };
  }
  if (jobId) {
    return { pathname: "/jobs/[id]", params: { id: jobId } };
  }
  if (serviceId) {
    return { pathname: "/service-details", params: { id: serviceId } };
  }
  if (organizationId) {
    return { pathname: "/organization/[id]", params: { id: organizationId } };
  }

  return null;
}

export type AuthSnapshot = {
  status: "bootstrapping" | "authenticated" | "unauthenticated";
  userId: string | null;
  canEnterApp: boolean;
  topSegment?: string | null;
};

export interface NotificationCoordinatorDeps {
  getAuth: () => AuthSnapshot;
  navigate: (target: NotificationNavigationTarget) => void;
  navigateAuth: () => void;
  markRead: (item: PushDestination) => Promise<void>;
  fetchNotification: (item: PushDestination) => Promise<{
    userId?: string | null;
    type?: string;
    data?: unknown;
  } | null>;
  invalidateNotificationCaches: () => void;
  onUnavailableRecord?: (message: string) => void;
  dedupeWindowMs?: number;
  now?: () => number;
}

export function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: unknown }).status;
  const code = (error as { code?: unknown }).code;
  return status === 404 || code === "NOTIFICATION_NOT_FOUND" || code === "NOT_FOUND";
}

export function createNotificationCoordinator(deps: NotificationCoordinatorDeps) {
  const dedupeWindowMs = deps.dedupeWindowMs ?? 10_000;
  const now = deps.now ?? (() => Date.now());

  let pending: PushDestination | null = null;
  let lastTapSignature = "";
  let lastTapAt = 0;
  const handledColdKeys = new Map<string, number>();
  let inFlightRouting = false;
  let lastObservedUserId: string | null = deps.getAuth().userId;

  function pruneHandled(currentTs: number): void {
    if (handledColdKeys.size <= 100) return;
    for (const [k, ts] of handledColdKeys) {
      if (currentTs - ts > 60 * 60 * 1000) handledColdKeys.delete(k);
    }
    while (handledColdKeys.size > 100) {
      const oldestKey = handledColdKeys.keys().next().value;
      if (!oldestKey) break;
      handledColdKeys.delete(oldestKey);
    }
  }

  function resetAccountState(nextUserId: string | null, status: AuthSnapshot["status"]): void {
    if (status === "unauthenticated") {
      // If an authenticated session just logged out, cancel any pending deep link immediately.
      // Only preserve a pending tap that originated while already signed out (and carries recipientUserId).
      if (lastObservedUserId !== null || (pending && !pending.recipientUserId)) {
        pending = null;
      }
      lastObservedUserId = null;
      return;
    }

    if (lastObservedUserId && nextUserId !== lastObservedUserId) {
      pending = null;
      lastTapSignature = "";
      lastTapAt = 0;
      handledColdKeys.clear();
    } else if (nextUserId && pending?.recipientUserId && pending.recipientUserId !== nextUserId) {
      pending = null;
    }
    if (nextUserId) {
      lastObservedUserId = nextUserId;
    }
  }

  async function drainPending(): Promise<void> {
    if (inFlightRouting) return;
    const item = pending;
    if (!item) return;

    const auth = deps.getAuth();
    if (auth.status === "bootstrapping") {
      return;
    }

    if (auth.status === "unauthenticated") {
      // Logged-out notification tap -> route safely to /auth once (no loop if already there).
      if (!item.recipientUserId) {
        pending = null;
      }
      if (auth.topSegment !== "auth") {
        deps.navigateAuth();
      }
      return;
    }

    if (!auth.userId) {
      pending = null;
      return;
    }

    // Strict account isolation before any API call or screen push
    if (item.recipientUserId && item.recipientUserId !== auth.userId) {
      pending = null;
      return;
    }

    // Do not bypass mandatory name onboarding or location confirmation gate
    if (!auth.canEnterApp) {
      return;
    }

    pending = null;
    inFlightRouting = true;
    try {
      const startedUserId = auth.userId;

      // Verify ownership and availability if payload omitted recipientUserId OR has no direct identifiers
      let resolvedType = item.type;
      let resolvedJobId = item.jobId;
      let resolvedInteractionId = item.interactionId;
      let resolvedServiceId = item.serviceId;
      let resolvedOrgId = item.organizationId;

      const needsServerLookup =
        !item.recipientUserId ||
        (!resolvedType && !resolvedJobId && !resolvedInteractionId && !resolvedServiceId && !resolvedOrgId);

      if (needsServerLookup) {
        try {
          const serverNotification = await deps.fetchNotification(item);
          if (deps.getAuth().status !== "authenticated" || deps.getAuth().userId !== startedUserId) {
            return;
          }
          if (serverNotification) {
            if (serverNotification.userId && serverNotification.userId !== startedUserId) {
              return;
            }
            const parsed = parseNotificationData(serverNotification.data);
            resolvedType = resolvedType || nonEmptyString(serverNotification.type);
            resolvedJobId = resolvedJobId || nonEmptyString(parsed.jobId);
            resolvedInteractionId = resolvedInteractionId || nonEmptyString(parsed.interactionId);
            resolvedServiceId = resolvedServiceId || nonEmptyString(parsed.serviceId);
            resolvedOrgId = resolvedOrgId || nonEmptyString(parsed.organizationId);
          }
        } catch (err) {
          if (deps.getAuth().status !== "authenticated" || deps.getAuth().userId !== startedUserId) {
            return;
          }
          if (isNotFoundError(err)) {
            deps.invalidateNotificationCaches();
            deps.onUnavailableRecord?.("This notification is no longer available.");
            deps.navigate({
              pathname: "/notifications",
              params: { role: item.role, context: item.context },
            });
            return;
          }
          // Transient error when target metadata was omitted -> open notifications inbox safely
        }
      }

      if (deps.getAuth().status !== "authenticated" || deps.getAuth().userId !== startedUserId || !deps.getAuth().canEnterApp) {
        return;
      }

      void deps.markRead(item).catch(() => {});
      deps.invalidateNotificationCaches();

      const target = resolveNotificationTarget({
        role: item.role,
        type: resolvedType,
        jobId: resolvedJobId,
        interactionId: resolvedInteractionId,
        serviceId: resolvedServiceId,
        organizationId: resolvedOrgId,
      });

      if (target) {
        deps.navigate(target);
        return;
      }

      deps.navigate({
        pathname: "/notifications",
        params: {
          role: item.role,
          context: item.context,
          notificationId: item.notificationId,
        },
      });
    } finally {
      inFlightRouting = false;
      // If another distinct notification arrived while routing finished, drain it cleanly
      if (pending) {
        void drainPending();
      }
    }
  }

  async function handleNotificationData(
    rawData: unknown,
    options?: { source?: "listener" | "initial"; responseIdentifier?: string },
  ): Promise<boolean> {
    const destination = destinationFromPushData(rawData);
    if (!destination) return false;

    const currentTs = now();
    const signature = `${destination.recipientUserId ?? ""}:${destination.notificationId}:${destination.role}:${destination.context}`;

    if (options?.source === "initial" && handledColdKeys.has(signature)) {
      return false;
    }
    if (lastTapSignature === signature && currentTs - lastTapAt < dedupeWindowMs) {
      return false;
    }

    const auth = deps.getAuth();
    if (auth.status === "authenticated" && destination.recipientUserId && auth.userId && destination.recipientUserId !== auth.userId) {
      return false;
    }

    lastTapSignature = signature;
    lastTapAt = currentTs;
    handledColdKeys.set(signature, currentTs);
    pruneHandled(currentTs);

    pending = destination;
    await drainPending();
    return true;
  }

  async function syncAuthState(snapshot?: AuthSnapshot): Promise<void> {
    const current = snapshot ?? deps.getAuth();
    resetAccountState(current.userId, current.status);
    await drainPending();
  }

  function clearAll(): void {
    pending = null;
    lastTapSignature = "";
    lastTapAt = 0;
    handledColdKeys.clear();
  }

  return {
    handleNotificationData,
    syncAuthState,
    clearAll,
    hasPending: () => pending !== null,
  };
}
