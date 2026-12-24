import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  Keyboard,
  Pressable,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  BackHandler,
  Modal,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { colors } from "./ui";
import { Skeleton, SkeletonCircle } from "./SkeletonLoader";
import { api } from "../api/client";
import {
  applyNotificationBulkDeletion,
  bulkDeleteSelectedNotifications,
  getNotificationInbox,
  mergeNotificationInboxPage,
  type BulkDeletePartialError,
  type NotificationInbox,
} from "../api/notifications";
import { useAuth } from "../auth";
import {
  CACHE_TIERS,
  queryKeys,
  queryScopeId,
} from "../api/queryConfig";
import { resolveNotificationTarget } from "../notifications/notificationRouting";
import type { AppNotification } from "../api/types";

const EMPTY_NOTIFICATIONS: NotificationInbox["items"] = [];

export interface NotificationsScreenProps {
  onBack: () => void;
  context?: "hire" | "service" | "work";
  role: "seeker" | "provider";
  initialNotificationId?: string;
  onSelectJob?: (jobId: string, type?: string) => void;
  onSelectProfile?: (workerId: string) => void;
  onSelectRequest?: (requestId: string, kind?: string) => void;
  onSelectService?: (serviceId: string) => void;
  onSelectProviderRatingQueue?: (jobId: string) => void;
  onSelectReceivedRating?: (interactionId: string) => void;
  onSelectAcceptedApplication?: (interactionId: string) => void;
  onSelectCompletionPrompt?: (interactionId: string) => void;
  onSelectProviderFeedback?: (interactionId: string) => void;
  onSelectOrganization?: (organizationId: string, manage?: boolean) => void;
}
function relativeTime(timestamp: number) {
  const diff = Math.max(0, Date.now() / 1000 - timestamp);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(timestamp * 1000).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
function groupLabel(timestamp: number) {
  const date = new Date(timestamp * 1000).toDateString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return date === new Date().toDateString()
    ? "Today"
    : date === yesterday.toDateString()
      ? "Yesterday"
      : "Earlier";
}
function notificationIcon(type: string) {
  if (type.startsWith("SERVICE_"))
    return {
      name: "construct-outline" as const,
      color: "#087653",
      bg: "#E4F4EC",
      label: "Service",
    };
  if (type === "NEW_JOB_NEARBY")
    return {
      name: "flash-outline" as const,
      color: "#087653",
      bg: "#E4F4EC",
      label: "Jobs",
    };
  if (type.startsWith("APPLICATION_"))
    return {
      name: type === "APPLICATION_CREATED" ? "briefcase-outline" as const : "checkmark-circle-outline" as const,
      color: type === "APPLICATION_CREATED" ? "#4765B6" : "#087653",
      bg: type === "APPLICATION_CREATED" ? "#ECF0FF" : "#E4F4EC",
      label: "Applications",
    };
  if (type.startsWith("JOB_"))
    return {
      name: type === "JOB_COMPLETED" ? "star-outline" as const : type.includes("COMPLET") ? "checkmark-done-circle-outline" as const : "briefcase-outline" as const,
      color: type === "JOB_COMPLETED" ? "#A66A12" : "#087653",
      bg: type === "JOB_COMPLETED" ? "#FFF4DE" : "#E4F4EC",
      label: "Jobs",
    };
  if (type === "APPLICATION_ACCEPTED")
    return {
      name: "checkmark-circle-outline" as const,
      color: "#087653",
      bg: "#E4F4EC",
      label: "Application update",
    };
  if (type.includes("CANCELLED") || type.includes("REJECTED"))
    return {
      name: "alert-circle-outline" as const,
      color: "#B76828",
      bg: "#FFF1E4",
      label: "Status update",
    };
  if (type === "APPLICATION_CREATED")
    return {
      name: "briefcase-outline" as const,
      color: "#4765B6",
      bg: "#ECF0FF",
      label: "New application",
    };
  return {
    name: "notifications-outline" as const,
    color: "#087653",
    bg: "#E4F4EC",
    label: "Update",
  };
}
function notificationTarget(
  item: AppNotification,
  key: "jobId" | "workerId" | "interactionId" | "serviceId" | "organizationId",
): string | undefined {
  try {
    const data =
      typeof item.data === "string" ? JSON.parse(item.data) : item.data;
    return typeof data?.[key] === "string" && data[key].trim()
      ? data[key].trim()
      : undefined;
  } catch {
    return undefined;
  }
}
const jobIdFor = (item: AppNotification) => notificationTarget(item, "jobId");
function notificationSearchText(item: AppNotification) {
  const values: unknown[] = [
    item.title,
    item.message,
    notificationIcon(item.type).label,
    item.searchMetadata?.title,
    item.searchMetadata?.location,
    item.searchMetadata?.price,
    item.searchMetadata?.ownerName,
  ];
  try {
    const data = typeof item.data === "string" ? JSON.parse(item.data) : item.data;
    if (data && typeof data === "object") {
      for (const [key, value] of Object.entries(data)) {
        if (/(title|location|area|price|pay|owner|provider|worker|name)/i.test(key)) {
          values.push(value);
        }
      }
    }
  } catch {
    // Search the notification fields even when legacy metadata is malformed.
  }
  return values.filter((value) => value != null).join(" ").toLocaleLowerCase();
}
export function NotificationsScreen({
  onBack,
  role,
  context = role === "provider" ? "hire" : "work",
  onSelectJob,
  onSelectProfile,
  onSelectRequest,
  onSelectService,
  onSelectProviderRatingQueue,
  onSelectReceivedRating,
  onSelectAcceptedApplication,
  onSelectCompletionPrompt,
  onSelectProviderFeedback,
  onSelectOrganization,
  initialNotificationId,
}: NotificationsScreenProps) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { session, user } = useAuth();
  const scopeId = queryScopeId(user?.id || session?.userId, session?.token);
  const scope = context === "service" ? "service" : "work";
  const scopeKey = `${scopeId}:${role}:${scope}`;
  const activeScopeKeyRef = useRef(scopeKey);
  activeScopeKeyRef.current = scopeKey;
  const scopeAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeAbortRef.current?.abort();
    };
  }, []);
  const inboxKey = useMemo(
    () => queryKeys.notifications(scopeId, role, scope),
    [role, scope, scopeId],
  );
  const inboxQuery = useQuery<NotificationInbox>({
    queryKey: inboxKey,
    enabled: Boolean(session?.token),
    staleTime: CACHE_TIERS.feed.staleTime,
    gcTime: CACHE_TIERS.feed.gcTime,
    queryFn: ({ signal }) =>
      getNotificationInbox(role, scope, undefined, { signal }, session?.token),
  });
  const inbox = inboxQuery.data;
  const notifications = inbox?.items ?? EMPTY_NOTIFICATIONS;
  const unreadCount = inbox?.unreadCount ?? 0;
  const nextCursor = inbox?.nextCursor ?? null;
  const loading = Boolean(session?.token) && inboxQuery.isPending && !inbox;
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actionError, setActionError] = useState("");
  const error =
    actionError ||
    (inboxQuery.error ? "Couldn't load notifications. Pull down to try again." : "");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [searchVisible, setSearchVisible] = useState(false);
  const [headerWidth, setHeaderWidth] = useState(0);
  const searchProgress = useRef(new Animated.Value(0)).current;
  const searchInputRef = useRef<TextInput>(null);
  const [selected, setSelected] = useState<AppNotification | null>(null);
  const [inlineDeleteConfirm, setInlineDeleteConfirm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const openSearch = () => {
    setSearchVisible(true);
    searchProgress.stopAnimation();
    searchProgress.setValue(0);
    Animated.timing(searchProgress, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) searchInputRef.current?.focus();
    });
  };

  const closeSearch = () => {
    Keyboard.dismiss();
    searchProgress.stopAnimation();
    Animated.timing(searchProgress, {
      toValue: 0,
      duration: 220,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) {
        setQuery("");
        setSearchVisible(false);
      }
    });
  };

  // Selection & Bulk Delete state
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const openOptions = (item: AppNotification) => {
    setInlineDeleteConfirm(false);
    setSelected(item);
  };
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const request = useRef(0);
  const enterSelectionMode = useCallback((initialId: string) => {
    setIsSelectionMode(true);
    setSelectedIds(new Set([initialId]));
    setSelected(null);
  }, []);

  const exitSelectionMode = useCallback(() => {
    setIsSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isSelectionMode) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      exitSelectionMode();
      return true;
    });
    return () => listener.remove();
  }, [isSelectionMode, exitSelectionMode]);

  useEffect(() => {
    scopeAbortRef.current?.abort();
    scopeAbortRef.current = new AbortController();
    setQuery("");
    setFilter("All");
    setSelected(null);
    setInlineDeleteConfirm(false);
    setIsSelectionMode(false);
    setSelectedIds(new Set());
    setShowDeleteConfirm(false);
    setExpandedId(null);
    setActionError("");
    setLoadingMore(false);
    request.current++;
    return () => {
      scopeAbortRef.current?.abort();
    };
  }, [scopeKey]);

  const refresh = async () => {
    if (lock.current || refreshing || loadingMore || !session?.token) return;
    const expectedScopeKey = scopeKey;
    setActionError("");
    setRefreshing(true);
    try {
      const result = await inboxQuery.refetch();
      if (result.error && mountedRef.current && activeScopeKeyRef.current === expectedScopeKey) {
        setActionError("Couldn't load notifications. Pull down to try again.");
      }
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  };

  const loadMore = async () => {
    if (!nextCursor || lock.current || refreshing || loadingMore || !session?.token) return;
    const expectedScopeKey = scopeKey;
    const targetInboxKey = inboxKey;
    const cursorToLoad = nextCursor;
    const targetToken = session?.token;
    const signal = scopeAbortRef.current?.signal;
    setActionError("");
    setLoadingMore(true);
    try {
      const page = await getNotificationInbox(
        role,
        scope,
        cursorToLoad,
        signal ? { signal } : undefined,
        targetToken,
      );
      if (!mountedRef.current || activeScopeKeyRef.current !== expectedScopeKey) return;
      queryClient.setQueryData<NotificationInbox>(targetInboxKey, (current) =>
        mergeNotificationInboxPage(current, page),
      );
    } catch {
      if (mountedRef.current && activeScopeKeyRef.current === expectedScopeKey) {
        setActionError("Couldn't load older notifications. Try again.");
      }
    } finally {
      if (mountedRef.current) setLoadingMore(false);
    }
  };

  // Commit only successful writes, so failures never hide or mislabel an item.
  const mutate = async (
    action: "read" | "unread" | "delete" | "read-all",
    item?: AppNotification,
  ) => {
    if (lock.current || refreshing || loadingMore) return false;
    const expectedScopeKey = scopeKey;
    const targetInboxKey = inboxKey;
    const targetRole = role;
    const targetScope = scope;
    const targetToken = session?.token ?? null;
    const signal = scopeAbortRef.current?.signal;
    lock.current = true;
    if (action !== "delete") setSelected(null);
    setBusy(true);
    setActionError("");
    request.current++;
    try {
      const path =
        action === "read-all"
          ? "/notifications/read-all"
          : `/notifications/${encodeURIComponent(item!.id)}${action === "delete" ? "" : `/${action}`}`;
      await api(
        `${path}?role=${targetRole}&scope=${targetScope}`,
        undefined,
        action === "delete" ? "DELETE" : "POST",
        targetToken,
        signal ? { signal } : undefined,
      );
      if (activeScopeKeyRef.current !== expectedScopeKey) return false;

      queryClient.setQueryData<NotificationInbox>(targetInboxKey, (current) => {
        if (!current) return current;
        const items =
          action === "read-all"
            ? current.items.map((n) => ({ ...n, read: true }))
            : action === "delete"
              ? current.items.filter((n) => n.id !== item!.id)
              : current.items.map((n) =>
                  n.id === item!.id ? { ...n, read: action === "read" } : n,
                );
        const nextUnread =
          action === "read-all"
            ? 0
            : Math.max(
                0,
                current.unreadCount +
                  (action === "delete"
                    ? !item!.read
                      ? -1
                      : 0
                    : action === "unread"
                      ? item!.read
                        ? 1
                        : 0
                      : !item!.read
                        ? -1
                        : 0),
              );
        return { ...current, items, unreadCount: nextUnread };
      });
      if (mountedRef.current) setSelected(null);
      return true;
    } catch {
      if (mountedRef.current && activeScopeKeyRef.current === expectedScopeKey) {
        setActionError("Couldn't save that change. Please try again.");
      }
      return false;
    } finally {
      lock.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const executeBulkDelete = async (
    idsToDelete: string[],
    target: {
      role: "seeker" | "provider";
      scope: "service" | "work";
      inboxKey: ReturnType<typeof queryKeys.notifications>;
      scopeKey: string;
      token: string | null;
    },
  ) => {
    if (lock.current || refreshing || loadingMore || idsToDelete.length === 0) return false;
    const controller = scopeAbortRef.current;
    const signal = controller?.signal;
    const isStillTargetScope = () =>
      mountedRef.current &&
      activeScopeKeyRef.current === target.scopeKey &&
      !signal?.aborted;

    lock.current = true;
    setBusy(true);
    setActionError("");
    request.current++;
    try {
      const result = await bulkDeleteSelectedNotifications({
        role: target.role,
        scope: target.scope,
        ids: idsToDelete,
        tokenOverride: target.token,
        signal,
        shouldContinue: isStillTargetScope,
        reconcile: async () => {
          if (!isStillTargetScope()) {
            throw new Error("Scope changed before reconciliation.");
          }
          const fresh = await getNotificationInbox(
            target.role,
            target.scope,
            undefined,
            signal ? { signal } : undefined,
            target.token,
          );
          if (isStillTargetScope()) {
            queryClient.setQueryData<NotificationInbox>(target.inboxKey, fresh);
          }
          return fresh;
        },
      });

      if (!isStillTargetScope()) return false;

      if (result.reconciledInbox) {
        queryClient.setQueryData<NotificationInbox>(target.inboxKey, result.reconciledInbox);
      } else {
        queryClient.setQueryData<NotificationInbox>(target.inboxKey, (current) =>
          current ? applyNotificationBulkDeletion(current, result.requestedIds) : current,
        );
      }

      exitSelectionMode();
      return true;
    } catch (err) {
      if (isStillTargetScope()) {
        const partial = err as BulkDeletePartialError | null;
        if (partial?.reconciledInbox) {
          const surviving = new Set(partial.reconciledInbox.items.map((item) => item.id));
          setSelectedIds((prev) => new Set(Array.from(prev).filter((id) => surviving.has(id))));
        } else if (partial?.committedIds?.length) {
          const committedSet = new Set(partial.committedIds);
          queryClient.setQueryData<NotificationInbox>(target.inboxKey, (current) =>
            current ? applyNotificationBulkDeletion(current, partial.committedIds!) : current,
          );
          setSelectedIds((prev) => new Set(Array.from(prev).filter((id) => !committedSet.has(id))));
        }
        setActionError(
          partial?.reconciledInbox
            ? "Deletion couldn't be confirmed. Your notification list has been refreshed."
            : partial?.committedIds?.length
              ? "Some selected notifications couldn't be deleted. Please try again."
              : "Couldn't delete selected notifications. Please try again.",
        );
      }
      return false;
    } finally {
      lock.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const confirmBulkDelete = async () => {
    if (lock.current || busy || refreshing || loadingMore) return;
    const loadedIds = new Set(notifications.map((item) => item.id));
    const idsToDelete = Array.from(selectedIds).filter((id) => loadedIds.has(id));
    setShowDeleteConfirm(false);
    if (idsToDelete.length === 0) return;
    await executeBulkDelete(idsToDelete, {
      role,
      scope,
      inboxKey,
      scopeKey,
      token: session?.token ?? null,
    });
  };
  const openNotification = async (item: AppNotification) => {
    if (!item.read && !(await mutate("read", item))) return;
    const jobId = jobIdFor(item);
    const interactionId = notificationTarget(item, "interactionId");
    const serviceId = notificationTarget(item, "serviceId");
    const organizationId = notificationTarget(item, "organizationId");

    setSelected(null);

    const target = resolveNotificationTarget({
      role,
      type: item.type,
      jobId,
      interactionId,
      serviceId,
      organizationId,
    });

    if (target?.pathname === "/rating-received" && onSelectReceivedRating) {
      onSelectReceivedRating(target.params.interactionId);
      return;
    }
    if (target?.pathname === "/find-work" && target.params.applicationId && onSelectAcceptedApplication) {
      onSelectAcceptedApplication(target.params.applicationId);
      return;
    }
    if (target?.pathname === "/find-work" && target.params.completionInteractionId && onSelectCompletionPrompt) {
      onSelectCompletionPrompt(target.params.completionInteractionId);
      return;
    }
    if (target?.pathname === "/activity") {
      if (target.params.filter === "completed" && target.params.completionInteractionId && onSelectProviderFeedback) {
        onSelectProviderFeedback(target.params.completionInteractionId);
        return;
      }
      if (target.params.filter === "hired" && target.params.jobId && onSelectProviderRatingQueue) {
        onSelectProviderRatingQueue(target.params.jobId);
        return;
      }
      if (target.params.jobId && onSelectJob) {
        onSelectJob(target.params.jobId, item.type);
        return;
      }
    }
    if (target?.pathname === "/jobs/[id]" && onSelectJob) {
      onSelectJob(target.params.id, item.type);
      return;
    }
    if (target?.pathname === "/requests/[id]" && onSelectRequest) {
      onSelectRequest(target.params.id, target.params.kind);
      return;
    }
    if (target?.pathname === "/service-details" && onSelectService) {
      onSelectService(target.params.id);
      return;
    }
    if (target?.pathname === "/organization/manage" && onSelectOrganization) {
      onSelectOrganization(target.params.id, true);
      return;
    }
    if (target?.pathname === "/organization/[id]" && onSelectOrganization) {
      onSelectOrganization(target.params.id, false);
      return;
    }

    setExpandedId((prev) => (prev === item.id ? null : item.id));
  };
  const openProfile = async (item: AppNotification) => {
    const workerId = notificationTarget(item, "workerId");
    if (
      role !== "provider" ||
      item.type !== "APPLICATION_CREATED" ||
      !workerId ||
      !onSelectProfile
    )
      return;
    if (!item.read && !(await mutate("read", item))) return;
    setSelected(null);
    onSelectProfile(workerId);
  };
  const search = query.trim().toLocaleLowerCase();
  const tabs = context === "service"
    ? ["All", "Unread", "System", "Services"]
    : ["All", "Unread", "System", "Jobs", "Applications"];
  const filtered = notifications.filter(
    (n) =>
      (filter === "All" || (filter === "Unread" && !n.read) ||
        (filter === "System" && !n.type.startsWith("JOB_") && n.type !== "NEW_JOB_NEARBY" && !n.type.startsWith("APPLICATION_") && !n.type.startsWith("SERVICE_")) ||
        (filter === "Jobs" && (n.type.startsWith("JOB_") || n.type === "NEW_JOB_NEARBY")) ||
        (filter === "Applications" && n.type.startsWith("APPLICATION_")) ||
        (filter === "Services" && n.type.startsWith("SERVICE_"))) &&
      (!search || notificationSearchText(n).includes(search) ||
        notificationSearchText(n).replace(/[₹,\s]/g, "").includes(search.replace(/[₹,\s]/g, ""))),
  );

  const isAllSelected =
    filtered.length > 0 && filtered.every((item) => selectedIds.has(item.id));

  const handleToggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const item of filtered) {
          next.delete(item.id);
        }
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const item of filtered) {
          next.add(item.id);
        }
        return next;
      });
    }
  }, [isAllSelected, filtered]);
  const canOpen =
    selected &&
    Boolean(
      resolveNotificationTarget({
        role,
        type: selected.type,
        jobId: jobIdFor(selected),
        interactionId: notificationTarget(selected, "interactionId"),
        serviceId: notificationTarget(selected, "serviceId"),
        organizationId: notificationTarget(selected, "organizationId"),
      }),
    );
  const canOpenProfile =
    selected &&
    role === "provider" &&
    selected.type === "APPLICATION_CREATED" &&
    notificationTarget(selected, "workerId") &&
    onSelectProfile;
  const detailActionLabel = selected?.type.startsWith("SERVICE_")
    ? "View service request"
    : role === "provider" && selected?.type === "JOB_COMPLETED"
      ? "Share your feedback"
      : selected?.type === "JOB_COMPLETION_CONFIRMATION"
        ? "Confirm completed work"
      : selected && notificationTarget(selected, "interactionId")
        ? "View request"
        : "View job";
  const modeLabel = context === "service" ? "Find a service" : role === "provider" ? "Hire someone" : "Find work";
  const pageTitle = context === "service" ? "Service notifications" : role === "provider" ? "Hire notifications" : "Work notifications";
  return (
    <KeyboardAvoidingView
      style={styles.overlay}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View
        style={[
          styles.sheet,
          { paddingTop: insets.top + 20, paddingBottom: 16 },
        ]}
      >
        {isSelectionMode ? (
          <View style={styles.selectionToolbar}>
            <View style={styles.selectionLeft}>
              <Pressable
                style={styles.iconButton}
                onPress={exitSelectionMode}
                accessibilityRole="button"
                accessibilityLabel="Cancel selection"
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.ink} />
              </Pressable>
              <Text style={styles.selectionCount}>
                {selectedIds.size} Selected
              </Text>
            </View>

            <View style={styles.selectionRight}>
              <Pressable
                onPress={handleToggleSelectAll}
                accessibilityRole="button"
                style={styles.selectAllButton}
                hitSlop={8}
              >
                <Text style={styles.selectAllText}>
                  {isAllSelected ? "Deselect All" : "Select All"}
                </Text>
              </Pressable>

              <Pressable
                disabled={selectedIds.size === 0 || busy || refreshing || loadingMore}
                onPress={() => {
                  if (!lock.current && !busy && !refreshing && !loadingMore) {
                    setShowDeleteConfirm(true);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Delete selected notifications"
                style={[
                  styles.deleteIconButton,
                  (selectedIds.size === 0 || busy) && styles.disabled,
                ]}
                hitSlop={8}
              >
                <Ionicons
                  name="trash-outline"
                  size={20}
                  color={selectedIds.size === 0 ? "#9CA3AF" : "#DC2626"}
                />
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={styles.header}
            onLayout={(event) => {
              const width = event.nativeEvent.layout.width;
              setHeaderWidth((current) => Math.abs(current - width) > 1 ? width : current);
            }}
          >
            <Pressable
              style={styles.iconButton}
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.ink} />
            </Pressable>
            <Animated.Text
              style={[
                styles.modeLabel,
                {
                  opacity: searchProgress.interpolate({
                    inputRange: [0, 0.35, 1],
                    outputRange: [1, 0, 0],
                  }),
                  transform: [{
                    translateX: searchProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -8],
                    }),
                  }],
                },
              ]}
              numberOfLines={1}
            >
              {modeLabel}
            </Animated.Text>
            <Animated.View
              style={[
                styles.headerSearchArea,
                {
                  width: searchProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [44, Math.max(44, headerWidth - 92)],
                  }),
                },
              ]}
            >
              {searchVisible ? (
                <View style={styles.inlineSearch}>
                  <Ionicons name="search-outline" size={18} color={colors.muted} />
                  <TextInput
                    ref={searchInputRef}
                    style={styles.searchInput}
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Title, location, price, owner"
                    placeholderTextColor="#7A8882"
                    accessibilityLabel="Search notifications"
                    autoCorrect={false}
                    returnKeyType="search"
                    selectionColor={colors.green}
                  />
                  {!!query ? (
                    <Pressable onPress={() => setQuery("")} style={styles.inlineSearchAction} accessibilityRole="button" accessibilityLabel="Clear search">
                      <Ionicons name="close-circle" size={18} color={colors.muted} />
                    </Pressable>
                  ) : null}
                  <Pressable onPress={closeSearch} style={styles.inlineSearchAction} accessibilityRole="button" accessibilityLabel="Close search">
                    <Ionicons name="close" size={19} color={colors.ink} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  style={styles.headerSearchButton}
                  onPress={openSearch}
                  accessibilityRole="button"
                  accessibilityLabel="Search notifications"
                >
                  <Ionicons name="search-outline" size={21} color={colors.ink} />
                </Pressable>
              )}
            </Animated.View>
          </View>
        )}
        <View style={styles.heading}>
          <Text style={styles.title}>{pageTitle}</Text>
          <View style={styles.statusRow}>
            <View style={styles.statusText}>
              <View style={[styles.statusDot, !unreadCount && styles.quietDot]} />
              <Text style={styles.statusLabel}>
                {loading ? "Loading your updates" : "You're all caught up"}
              </Text>
            </View>
            <Pressable
              disabled={!unreadCount || busy || loading || refreshing}
              onPress={() => void mutate("read-all")}
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              style={[styles.readAll, (!unreadCount || busy || loading || refreshing) && styles.disabled]}
            >
              <Ionicons name="checkmark-done-outline" size={15} color={colors.green} />
              <Text style={styles.readAllText}>Read all</Text>
            </Pressable>
          </View>
        </View>
        <ScrollView style={styles.tabsViewport} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
            {tabs.map((value) => (
              <Pressable
                key={value}
                onPress={() => setFilter(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: filter === value }}
                style={[styles.tab, filter === value && styles.activeTab]}
              >
                <Text
                  style={[
                    styles.tabText,
                    filter === value && styles.activeTabText,
                  ]}
                >
                  {value === "Unread" && unreadCount ? `Unread (${unreadCount})` : value}
                </Text>
              </Pressable>
            ))}
        </ScrollView>
        {!!error && (
          <View style={styles.error} accessibilityRole="alert">
            <Ionicons name="alert-circle-outline" size={18} color="#9D422F" />
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => void refresh()}
              disabled={busy || refreshing}
              accessibilityRole="button"
            >
              <Text style={styles.markAllText}>Retry</Text>
            </Pressable>
          </View>
        )}
        {busy && (
          <ActivityIndicator color={colors.green} style={{ marginBottom: 8 }} />
        )}
        {loading ? (
          <View style={{ gap: 10, paddingBottom: 20 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[0, 1, 2, 3].map((item) => (
              <View key={item} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: "#E8EEE9" }}>
                <SkeletonCircle size={42} />
                <View style={{ flex: 1, gap: 8, paddingTop: 2 }}>
                  <Skeleton width="58%" height={13} borderRadius={5} />
                  <Skeleton width="94%" height={12} borderRadius={4} />
                  <Skeleton width="76%" height={12} borderRadius={4} />
                  <Skeleton width={72} height={10} borderRadius={4} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <FlatList
            extraData={{ selectedId: selected?.id, expandedId, isSelectionMode, selectedIdsCount: selectedIds.size, selectedIds }}
            onScrollBeginDrag={() => setSelected(null)}
            onMomentumScrollBegin={() => setSelected(null)}
            data={filtered}
            keyExtractor={(item) => item.id}
            style={styles.flex}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={colors.green}
                colors={[colors.green]}
              />
            }
            ListFooterComponent={
              nextCursor ? (
                <View style={{ paddingVertical: 14, alignItems: "center" }}>
                  <Pressable
                    style={[styles.reset, (busy || refreshing || loadingMore) && styles.disabled]}
                    disabled={busy || refreshing || loadingMore}
                    onPress={() => void loadMore()}
                    accessibilityRole="button"
                  >
                    {loadingMore ? (
                      <ActivityIndicator size="small" color={colors.green} />
                    ) : (
                      <Text style={styles.markAllText}>Load older notifications</Text>
                    )}
                  </Pressable>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name={
                      search ? "search-outline" : "notifications-off-outline"
                    }
                    size={34}
                    color={colors.green}
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {search
                    ? "No matching updates"
                    : filter === "Unread"
                      ? "You're all caught up"
                      : "A little quiet here"}
                </Text>
                <Text style={styles.emptyText}>
                  {search
                    ? "Try a title, location, price or owner name."
                    : filter === "Unread"
                      ? "You've read all your recent notifications."
                      : role === "provider"
                        ? "New applications and job updates will appear here."
                        : "Application responses and job updates will appear here."}
                </Text>
                {(!!query || filter !== "All") && (
                  <Pressable
                    style={styles.reset}
                    onPress={() => {
                      setQuery("");
                      setFilter("All");
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.markAllText}>
                      View all notifications
                    </Text>
                  </Pressable>
                )}
              </View>
            }
            renderItem={({ item, index }) => {
              const icon = notificationIcon(item.type);
              const group = groupLabel(item.createdAt);
              const isSelected = selectedIds.has(item.id);
              return (
                <View>
                  {(index === 0 ||
                    groupLabel(filtered[index - 1]!.createdAt) !== group) && (
                    <Text style={styles.group}>{group}</Text>
                  )}
                  <View style={[
                    styles.card,
                    !item.read && styles.unreadCard,
                    isSelectionMode && isSelected && styles.selectedCard,
                  ]}>
                    <View style={styles.cardMain}>
                      {isSelectionMode && (
                        <Pressable
                          hitSlop={6}
                          onPress={() => toggleSelect(item.id)}
                          style={styles.checkboxWrapper}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isSelected }}
                        >
                          <Ionicons
                            name={
                              isSelected
                                ? "checkmark-circle"
                                : "ellipse-outline"
                            }
                            size={22}
                            color={isSelected ? colors.green : "#9CA3AF"}
                          />
                        </Pressable>
                      )}
                      <Pressable
                        disabled={busy || refreshing}
                        delayLongPress={220}
                        onLongPress={() => {
                          if (isSelectionMode) {
                            toggleSelect(item.id);
                          } else {
                            enterSelectionMode(item.id);
                          }
                        }}
                        onPress={() => {
                          if (isSelectionMode) {
                            toggleSelect(item.id);
                          } else {
                            void openNotification(item);
                          }
                        }}
                        style={styles.cardBody}
                        accessibilityRole="button"
                        accessibilityState={{
                          expanded: !isSelectionMode && expandedId === item.id,
                          selected: isSelectionMode && isSelected,
                        }}
                        accessibilityLabel={`${item.read ? "" : "Unread: "}${item.title}. ${item.message}`}
                      >
                        <View
                          style={[
                            styles.cardIcon,
                            { backgroundColor: icon.bg },
                          ]}
                        >
                          <Ionicons
                            name={icon.name}
                            size={23}
                            color={icon.color}
                          />
                        </View>
                        <View style={styles.cardCopy}>
                          <View style={styles.cardTitleRow}>
                            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
                            {!item.read && <View style={styles.dot} />}
                          </View>
                          <Text
                            style={styles.message}
                            numberOfLines={
                              expandedId === item.id ? undefined : 2
                            }
                          >
                            {item.message}
                          </Text>
                        </View>
                      </Pressable>
                      <View style={styles.cardEnd}>
                        <Text style={styles.compactTime}>{relativeTime(item.createdAt).replace(" ago", "")}</Text>
                        <Pressable
                          disabled={busy || refreshing}
                          style={[
                            styles.more,
                            selected?.id === item.id && styles.moreActive,
                          ]}
                          onPress={() => {
                            if (isSelectionMode) {
                              toggleSelect(item.id);
                            } else {
                              openOptions(item);
                            }
                          }}
                          accessibilityRole="button"
                          accessibilityState={{
                            expanded: selected?.id === item.id,
                          }}
                          accessibilityLabel={`Options for ${item.title}`}
                        >
                          <Ionicons name="ellipsis-horizontal" size={21} color={colors.green} />
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </View>
              );
            }}
          />
        )}
        <Modal
          visible={!!selected}
          transparent
          animationType="slide"
          statusBarTranslucent
          onRequestClose={() => { if (!busy) setSelected(null); }}
        >
          <View style={styles.actionSheetOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => { if (!busy) setSelected(null); }}
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification options"
            />
            <View
              style={[styles.actionSheet, { paddingBottom: Math.max(insets.bottom, 14) }]}
              accessibilityViewIsModal
            >
              <View style={styles.actionSheetHandle} />
              <View style={styles.actionSheetHeader}>
                <View style={styles.actionSheetHeadingCopy}>
                  <Text style={styles.actionSheetTitle}>Notification options</Text>
                  {!!selected && <Text numberOfLines={1} style={styles.actionSheetSubtitle}>{selected.title}</Text>}
                </View>
                <Pressable
                  onPress={() => setSelected(null)}
                  disabled={busy}
                  style={styles.actionSheetClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close notification options"
                >
                  <Ionicons name="close" size={20} color="#596A60" />
                </Pressable>
              </View>
              {selected && (
                <ScrollView
                  style={styles.actionSheetOptions}
                  contentContainerStyle={styles.actionSheetContent}
                  bounces={false}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {!!canOpen && (
                    <Pressable
                      style={({ pressed }) => [styles.sheetOption, pressed && styles.sheetOptionPressed]}
                      disabled={busy}
                      onPress={() => void openNotification(selected)}
                      accessibilityRole="button"
                    >
                      <View style={styles.sheetOptionMain}>
                        <View style={styles.sheetOptionIcon}><Ionicons name={selected.type.startsWith("SERVICE_") ? "construct-outline" : "briefcase-outline"} size={18} color={colors.green} /></View>
                        <Text style={styles.sheetOptionText}>{detailActionLabel}</Text>
                      </View>
                    </Pressable>
                  )}
                  {!!canOpenProfile && (
                    <Pressable
                      style={({ pressed }) => [styles.sheetOption, pressed && styles.sheetOptionPressed]}
                      disabled={busy}
                      onPress={() => void openProfile(selected)}
                      accessibilityRole="button"
                    >
                      <View style={styles.sheetOptionMain}>
                        <View style={styles.sheetOptionIcon}><Ionicons name="person-outline" size={18} color={colors.green} /></View>
                        <Text style={styles.sheetOptionText}>View profile</Text>
                      </View>
                    </Pressable>
                  )}
                  <Pressable
                    style={({ pressed }) => [styles.sheetOption, pressed && styles.sheetOptionPressed]}
                    onPress={() => {
                      setExpandedId(selected.id);
                      setSelected(null);
                    }}
                    accessibilityRole="button"
                  >
                    <View style={styles.sheetOptionMain}>
                      <View style={styles.sheetOptionIcon}><Ionicons name="reader-outline" size={18} color={colors.green} /></View>
                      <Text style={styles.sheetOptionText}>View details</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.sheetOption, pressed && styles.sheetOptionPressed]}
                    disabled={busy}
                    onPress={() => void mutate(selected.read ? "unread" : "read", selected)}
                    accessibilityRole="button"
                  >
                    <View style={styles.sheetOptionMain}>
                      <View style={styles.sheetOptionIcon}>
                        <Ionicons name={selected.read ? "mail-unread-outline" : "checkmark-done-outline"} size={18} color={colors.green} />
                      </View>
                      <Text style={styles.sheetOptionText}>Mark as {selected.read ? "unread" : "read"}</Text>
                    </View>
                  </Pressable>
                  <View style={styles.sheetOptionDivider} />
                  {!inlineDeleteConfirm ? (
                    <Pressable
                      style={({ pressed }) => [styles.sheetOption, styles.sheetDeleteOption, pressed && styles.sheetOptionPressed]}
                      disabled={busy}
                      onPress={() => setInlineDeleteConfirm(true)}
                      accessibilityRole="button"
                    >
                      <View style={styles.sheetOptionMain}>
                        <View style={[styles.sheetOptionIcon, styles.sheetDeleteIcon]}><Ionicons name="trash-outline" size={18} color="#BB4439" /></View>
                        <Text style={[styles.sheetOptionText, styles.sheetDeleteText]}>Delete notification</Text>
                      </View>
                    </Pressable>
                  ) : (
                    <View style={styles.inlineDeleteConfirm}>
                      <Text style={styles.inlineDeletePrompt}>Delete this notification?</Text>
                      {!!error && <Text style={styles.inlineDeleteError}>{error}</Text>}
                      <View style={styles.inlineDeleteActions}>
                        <Pressable
                          style={styles.inlineCancelButton}
                          disabled={busy}
                          onPress={() => setInlineDeleteConfirm(false)}
                          accessibilityRole="button"
                        >
                          <Text style={styles.inlineCancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          style={styles.inlineDeleteButton}
                          disabled={busy}
                          onPress={() => void mutate("delete", selected)}
                          accessibilityRole="button"
                        >
                          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.inlineDeleteText}>Delete</Text>}
                        </Pressable>
                      </View>
                    </View>
                  )}
                </ScrollView>
              )}
            </View>
          </View>
        </Modal>

        <Modal
          visible={showDeleteConfirm}
          transparent
          animationType="fade"
          onRequestClose={() => setShowDeleteConfirm(false)}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setShowDeleteConfirm(false)}
          >
            <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalIconCircle}>
                <Ionicons name="trash-outline" size={22} color="#DC2626" />
              </View>
              <Text style={styles.modalTitle}>
                {`Delete ${selectedIds.size} notification${selectedIds.size === 1 ? "" : "s"}?`}
              </Text>
              <Text style={styles.modalMessage}>
                {selectedIds.size === 1
                  ? "This notification will be removed from your notification list."
                  : "These notifications will be removed from your notification list."}
              </Text>
              <View style={styles.modalActions}>
                <Pressable
                  style={styles.modalCancelBtn}
                  disabled={busy}
                  onPress={() => setShowDeleteConfirm(false)}
                  hitSlop={6}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.modalDeleteBtn, busy && styles.disabled]}
                  disabled={busy}
                  onPress={() => void confirmBulkDelete()}
                  hitSlop={6}
                >
                  <Text style={styles.modalDeleteText}>Delete</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  overlay: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
  },
  sheet: {
    width: "100%",
    maxWidth: 640,
    flex: 1,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  modeLabel: {
    flex: 1,
    color: "#596A60",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  title: {
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.8,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  headerSearchButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  headerSearchArea: { height: 44, flexShrink: 0, justifyContent: "center", overflow: "hidden" },
  heading: { paddingHorizontal: 22, paddingTop: 17, paddingBottom: 7 },
  statusRow: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 3,
  },
  statusText: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#199467" },
  quietDot: { backgroundColor: "#A7B2AA" },
  statusLabel: { color: "#758279", fontSize: 12 },
  readAll: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 4 },
  readAllText: { color: colors.green, fontSize: 12, fontWeight: "600" },
  inlineSearch: {
    width: "100%",
    height: 42,
    paddingLeft: 12,
    paddingRight: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#DCE8E0",
    backgroundColor: "#F8FAF8",
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    paddingVertical: 0,
    fontSize: 14,
    color: colors.ink,
  },
  inlineSearchAction: {
    width: 30,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  tabsViewport: {
    height: 48,
    flexGrow: 0,
    flexShrink: 0,
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEE9",
  },
  tabs: {
    paddingHorizontal: 22,
    gap: 25,
    minHeight: 47,
    alignItems: "stretch",
  },
  tab: {
    minHeight: 47,
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  activeTab: { borderBottomColor: "#087653" },
  tabText: { fontSize: 13, fontWeight: "600", color: "#728078" },
  activeTabText: { color: "#087653", fontWeight: "700" },
  markAllText: { color: colors.green, fontSize: 12, fontWeight: "700" },
  disabled: { opacity: 0.4 },
  list: { paddingHorizontal: 18, paddingBottom: 20, flexGrow: 1 },
  group: {
    fontSize: 12,
    fontWeight: "700",
    color: "#758279",
    marginTop: 20,
    marginBottom: 12,
    marginLeft: 2,
    letterSpacing: 0.6,
  },
  card: {
    backgroundColor: "transparent",
    borderRadius: 14,
    marginBottom: 16,
  },
  cardMain: { flexDirection: "row" },
  unreadCard: { backgroundColor: "#F7FBF8" },
  cardBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
    paddingLeft: 5,
    gap: 12,
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cardCopy: { flex: 1, minWidth: 0 },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#199467" },
  cardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#203D30",
    lineHeight: 20,
    flex: 1,
  },
  message: { fontSize: 12, color: "#6A796F", lineHeight: 18, marginTop: 3 },
  cardEnd: { width: 47, alignItems: "center", justifyContent: "space-between", alignSelf: "stretch", paddingTop: 5, paddingBottom: 1 },
  compactTime: { fontSize: 9, color: "#7A8980" },
  more: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
    borderRadius: 12,
    backgroundColor: "#EFF4F0",
  },
  moreActive: { backgroundColor: "#DDEEE3" },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    minHeight: 240,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 28,
    backgroundColor: "#E7F3EC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: "#203D30",
    textAlign: "center",
  },
  emptyText: {
    color: "#758279",
    fontSize: 13,
    lineHeight: 21,
    marginTop: 9,
    textAlign: "center",
    maxWidth: 260,
  },
  reset: { padding: 16 },
  error: {
    marginHorizontal: 22,
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFF0E9",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  errorText: { flex: 1, fontSize: 12, lineHeight: 18, color: "#9D422F" },
  actionSheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    backgroundColor: "rgba(15, 33, 25, 0.38)",
  },
  actionSheet: {
    width: "100%",
    maxWidth: 640,
    maxHeight: "52%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 9,
    paddingHorizontal: 20,
    shadowColor: "#193D2E",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 16,
  },
  actionSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#DCE4DF",
    alignSelf: "center",
    marginBottom: 10,
  },
  actionSheetHeader: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2EF",
  },
  actionSheetHeadingCopy: { flex: 1, minWidth: 0 },
  actionSheetTitle: { color: "#193C2E", fontSize: 16, fontWeight: "700" },
  actionSheetSubtitle: { color: "#7B8980", fontSize: 11, marginTop: 2 },
  actionSheetClose: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "#F1F5F2",
    alignItems: "center",
    justifyContent: "center",
  },
  actionSheetOptions: { flexShrink: 1 },
  actionSheetContent: { paddingTop: 7, paddingBottom: 4 },
  sheetOption: {
    width: "100%",
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 11,
    paddingHorizontal: 8,
    borderRadius: 14,
    marginVertical: 3,
    backgroundColor: "#FAFCFA",
    borderWidth: 1,
    borderColor: "#E8EEE9",
  },
  sheetOptionMain: { flex: 1, minWidth: 0, minHeight: 50, flexDirection: "row", alignItems: "center", gap: 13 },
  sheetOptionPressed: { backgroundColor: "#F3F7F4" },
  sheetOptionIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: "#EDF5F0",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetOptionText: { flex: 1, color: "#203D30", fontSize: 14, fontWeight: "600" },
  sheetOptionDivider: { height: 1, backgroundColor: "#EDF1EE", marginVertical: 7, marginLeft: 51 },
  sheetDeleteOption: { marginTop: 3, backgroundColor: "#FFF8F7", borderColor: "#F4E4E1" },
  sheetDeleteIcon: { backgroundColor: "#FFF0ED" },
  sheetDeleteText: { color: "#BB4439" },
  inlineDeleteConfirm: { marginTop: 3, padding: 12, borderRadius: 14, backgroundColor: "#FFF8F7", borderWidth: 1, borderColor: "#F4E4E1", gap: 10 },
  inlineDeletePrompt: { color: "#7A302B", fontSize: 13, fontWeight: "600" },
  inlineDeleteError: { color: "#A73B32", fontSize: 11, lineHeight: 15 },
  inlineDeleteActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  inlineCancelButton: { minWidth: 76, minHeight: 36, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "#F2F4F2", paddingHorizontal: 12 },
  inlineCancelText: { color: "#53645A", fontSize: 12, fontWeight: "700" },
  inlineDeleteButton: { minWidth: 76, minHeight: 36, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "#C9443A", paddingHorizontal: 12 },
  inlineDeleteText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  selectionToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    minHeight: 44,
  },
  selectionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  selectionCount: {
    fontSize: 16,
    fontWeight: "700",
    color: "#203D30",
    letterSpacing: -0.3,
  },
  selectionRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  selectAllButton: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  selectAllText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.green,
  },
  deleteIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxWrapper: {
    paddingLeft: 8,
    paddingRight: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  selectedCard: {
    backgroundColor: "#EBF5F0",
    borderRadius: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 22,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 10,
  },
  modalIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1F2937",
    textAlign: "center",
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  modalMessage: {
    fontSize: 13,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#4B5563",
  },
  modalDeleteBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center",
  },
  modalDeleteText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
