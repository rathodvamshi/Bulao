import { api, ApiError, type ApiRequestOptions } from "./client";
import type { AppNotification } from "./types";

export type NotificationRole = "seeker" | "provider";
export type NotificationScope = "service" | "work";
export interface NotificationInbox {
  role: NotificationRole;
  scope: NotificationScope;
  scopeVerified: boolean;
  items: (AppNotification & { recipientRole: NotificationRole })[];
  unreadCount: number;
  nextCursor?: string | null;
}

function belongsToScope(type: string, scope: NotificationScope) {
  const isServiceEvent = type.startsWith("SERVICE_");
  return scope === "service" ? isServiceEvent : !isServiceEvent;
}

// Never trust a combined/old API response just because the request had a role.
// Use the same check for the inbox and both home-screen badges.
export function validateNotificationInbox(
  value: unknown,
  role: NotificationRole,
  scope: NotificationScope = "work",
): NotificationInbox {
  const inbox = value as Partial<NotificationInbox> | null;
  if (
    !inbox ||
    inbox.role !== role ||
    !Array.isArray(inbox.items) ||
    inbox.items.some(
      (item) =>
        !item ||
        item.recipientRole !== role ||
        typeof item.id !== "string" ||
        !item.id.trim() ||
        typeof item.type !== "string" ||
        typeof item.title !== "string" ||
        typeof item.message !== "string" ||
        !Number.isSafeInteger(item.createdAt) ||
        item.createdAt < 0 ||
        ![true, false, 0, 1].includes(item.read),
    ) ||
    typeof inbox.unreadCount !== "number" ||
    !Number.isInteger(inbox.unreadCount) ||
    inbox.unreadCount < 0 ||
    (inbox.nextCursor != null &&
      (typeof inbox.nextCursor !== "string" || !inbox.nextCursor.trim()))
  ) {
    throw new ApiError(
      "Your notification inbox couldn't be verified. Please refresh and try again.",
      "NOTIFICATION_SCOPE_MISMATCH",
    );
  }
  const scopeVerified = inbox.scope === scope;
  if (
    inbox.scope != null &&
    (!scopeVerified || inbox.items.some((item) => !belongsToScope(item.type, scope)))
  ) {
    throw new ApiError(
      "The notification feed scope did not match this page. Please refresh and try again.",
      "NOTIFICATION_SCOPE_MISMATCH",
    );
  }
  const scopedItems = inbox.items.filter((item) => belongsToScope(item.type, scope));
  return {
    ...inbox,
    scope,
    scopeVerified,
    unreadCount: scopeVerified
      ? inbox.unreadCount!
      : scopedItems.filter((item) => !item.read).length,
    items: Array.from(
      new Map(
        scopedItems.map((item) => [
          item.id,
          { ...item, read: Boolean(item.read) },
        ]),
      ).values(),
    ),
  } as NotificationInbox;
}

export const BULK_DELETE_BATCH_LIMIT = 100;

export interface BulkDeleteNotificationsResult {
  requestedIds: string[];
  deletedCount: number;
  reconciled: boolean;
  reconciledSuccess: boolean;
  reconciledInbox?: NotificationInbox;
}

export type BulkDeletePartialError = ApiError & {
  committedIds?: string[];
  reconciledInbox?: NotificationInbox;
};

export function dedupeNotifications<T extends { id: string }>(items: readonly T[]): T[] {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

export function mergeNotificationInboxPage(
  current: NotificationInbox | undefined,
  page: NotificationInbox,
): NotificationInbox {
  if (!current) return page;
  return {
    ...page,
    scopeVerified: Boolean(current.scopeVerified && page.scopeVerified),
    items: dedupeNotifications([...current.items, ...page.items]),
  };
}

export function applyNotificationBulkDeletion(
  inbox: NotificationInbox,
  deletedIds: readonly string[],
): NotificationInbox {
  const toDelete = new Set(deletedIds);
  if (toDelete.size === 0) return inbox;
  const deletedUnread = inbox.items.filter((item) => toDelete.has(item.id) && !item.read).length;
  return {
    ...inbox,
    items: inbox.items.filter((item) => !toDelete.has(item.id)),
    unreadCount: Math.max(0, inbox.unreadCount - deletedUnread),
  };
}

function isUncertainBulkDeleteError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return (
      error.isTimeout ||
      error.isNetworkError ||
      error.status === 408 ||
      error.code === "BULK_DELETE_UNCERTAIN_RESPONSE"
    );
  }
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return (
      code === "REQUEST_TIMEOUT" ||
      code === "NETWORK_ERROR" ||
      code === "BULK_DELETE_UNCERTAIN_RESPONSE"
    );
  }
  return false;
}

function parseBulkDeleteCount(response: unknown, batchLength: number): number {
  if (
    !response ||
    typeof response !== "object" ||
    (response as { success?: unknown }).success !== true
  ) {
    throw new ApiError(
      "Couldn't delete selected notifications. Please try again.",
      "BULK_DELETE_INVALID_RESPONSE",
    );
  }
  const count = (response as { count?: unknown }).count;
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > batchLength
  ) {
    throw new ApiError(
      "Deletion couldn't be confirmed. Refreshing your notifications.",
      "BULK_DELETE_UNCERTAIN_RESPONSE",
    );
  }
  return count;
}

function isVerifiedScopedInbox(
  inbox: NotificationInbox | undefined,
  expectedRole: NotificationRole,
  expectedScope: NotificationScope,
): inbox is NotificationInbox {
  return Boolean(
    inbox &&
      inbox.scopeVerified === true &&
      inbox.role === expectedRole &&
      inbox.scope === expectedScope,
  );
}

function isFullDeletionProvenInInbox(
  inbox: NotificationInbox | undefined,
  requestedIds: readonly string[],
  expectedRole: NotificationRole,
  expectedScope: NotificationScope,
): inbox is NotificationInbox {
  if (!isVerifiedScopedInbox(inbox, expectedRole, expectedScope)) {
    return false;
  }
  if (inbox.nextCursor) {
    return false;
  }
  const remainingIds = new Set(inbox.items.map((item) => item.id));
  return requestedIds.every((id) => !remainingIds.has(id));
}

/**
 * Deletes an explicit, frozen list of notification IDs within a single
 * `(role, scope)` inbox without ever escalating to `{ all: true }` or
 * fanning out into per-item `DELETE` requests on failure.
 */
export async function bulkDeleteSelectedNotifications(params: {
  role: NotificationRole;
  scope: NotificationScope;
  ids: readonly string[];
  tokenOverride?: string | null;
  signal?: AbortSignal;
  shouldContinue?: () => boolean;
  request?: typeof api;
  reconcile?: () => Promise<NotificationInbox>;
}): Promise<BulkDeleteNotificationsResult> {
  const {
    role,
    scope,
    ids,
    tokenOverride,
    signal,
    shouldContinue,
    request = api,
    reconcile,
  } = params;

  const ensureActiveScope = () => {
    if (signal?.aborted || (shouldContinue && !shouldContinue())) {
      throw new ApiError("Notification scope changed before deletion completed.", "REQUEST_CANCELLED");
    }
  };

  const uniqueIds = Array.from(
    new Set(
      ids
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  );
  if (uniqueIds.length === 0) {
    return {
      requestedIds: [],
      deletedCount: 0,
      reconciled: false,
      reconciledSuccess: true,
    };
  }

  let deletedCount = 0;
  let committedBatches = 0;
  let hasUncertainBatchCount = false;
  const fullyCommittedIds: string[] = [];

  for (let offset = 0; offset < uniqueIds.length; offset += BULK_DELETE_BATCH_LIMIT) {
    ensureActiveScope();
    const batch = uniqueIds.slice(offset, offset + BULK_DELETE_BATCH_LIMIT);
    try {
      const response = await request<{ success?: boolean; count?: number }>(
        `/notifications/bulk-delete?role=${role}&scope=${scope}`,
        { ids: batch },
        "POST",
        tokenOverride,
        signal ? { signal } : undefined,
      );
      const batchCount = parseBulkDeleteCount(response, batch.length);
      if (batchCount === batch.length) {
        committedBatches += 1;
        fullyCommittedIds.push(...batch);
      } else {
        // Without exact deleted IDs from the server, any partial batch count is
        // uncertain; never mark its IDs as committed.
        hasUncertainBatchCount = true;
      }
      deletedCount += batchCount;
    } catch (error) {
      ensureActiveScope();
      if (
        reconcile &&
        (committedBatches > 0 || hasUncertainBatchCount || isUncertainBulkDeleteError(error))
      ) {
        let reconciledInbox: NotificationInbox | undefined;
        try {
          ensureActiveScope();
          reconciledInbox = await reconcile();
          ensureActiveScope();
        } catch (reconcileErr) {
          if (reconcileErr instanceof ApiError && reconcileErr.isCancelled) {
            throw reconcileErr;
          }
          if (error instanceof ApiError) {
            (error as BulkDeletePartialError).committedIds =
              fullyCommittedIds.length > 0 ? [...fullyCommittedIds] : undefined;
          }
          throw error;
        }
        if (isFullDeletionProvenInInbox(reconciledInbox, uniqueIds, role, scope)) {
          return {
            requestedIds: uniqueIds,
            deletedCount: uniqueIds.length,
            reconciled: true,
            reconciledSuccess: true,
            reconciledInbox,
          };
        }
        const reconciledErr = new ApiError(
          "Deletion couldn't be confirmed. Your notification list has been refreshed.",
          "BULK_DELETE_RECONCILED",
        ) as BulkDeletePartialError;
        reconciledErr.reconciledInbox = reconciledInbox;
        reconciledErr.committedIds =
          fullyCommittedIds.length > 0 ? [...fullyCommittedIds] : undefined;
        throw reconciledErr;
      }
      throw error;
    }
  }

  // Whenever any batch returned fewer deleted rows than requested, deletion of
  // every selected ID is unconfirmed until verified reconciliation proves it.
  if (hasUncertainBatchCount || deletedCount < uniqueIds.length) {
    if (!reconcile) {
      const incompleteErr = new ApiError(
        "Some selected notifications couldn't be deleted. Please try again.",
        "BULK_DELETE_INCOMPLETE",
      ) as BulkDeletePartialError;
      incompleteErr.committedIds =
        fullyCommittedIds.length > 0 ? [...fullyCommittedIds] : undefined;
      throw incompleteErr;
    }

    ensureActiveScope();
    let reconciledInbox: NotificationInbox | undefined;
    try {
      reconciledInbox = await reconcile();
      ensureActiveScope();
    } catch (reconcileErr) {
      if (reconcileErr instanceof ApiError && reconcileErr.isCancelled) {
        throw reconcileErr;
      }
      if (reconcileErr instanceof ApiError) {
        (reconcileErr as BulkDeletePartialError).committedIds =
          fullyCommittedIds.length > 0 ? [...fullyCommittedIds] : undefined;
      }
      throw reconcileErr;
    }

    if (isFullDeletionProvenInInbox(reconciledInbox, uniqueIds, role, scope)) {
      return {
        requestedIds: uniqueIds,
        deletedCount,
        reconciled: true,
        reconciledSuccess: true,
        reconciledInbox,
      };
    }

    const reconciledErr = new ApiError(
      "Some selected notifications couldn't be deleted. Your notification list has been refreshed.",
      "BULK_DELETE_RECONCILED",
    ) as BulkDeletePartialError;
    reconciledErr.reconciledInbox = reconciledInbox;
    reconciledErr.committedIds =
      fullyCommittedIds.length > 0 ? [...fullyCommittedIds] : undefined;
    throw reconciledErr;
  }

  return {
    requestedIds: uniqueIds,
    deletedCount,
    reconciled: false,
    reconciledSuccess: true,
  };
}

export async function getNotificationInbox(
  role: NotificationRole,
  scope: NotificationScope = "work",
  cursor?: string,
  options?: Pick<ApiRequestOptions, "signal">,
  tokenOverride?: string | null,
) {
  return validateNotificationInbox(
    await api(
      `/notifications?role=${role}&scope=${scope}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      undefined,
      "GET",
      tokenOverride,
      options,
    ),
    role,
    scope,
  );
}
