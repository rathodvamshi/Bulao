import { useCallback, useEffect, useRef } from "react";
import { Alert, AppState, Platform } from "react-native";
import type { NotificationResponse } from "expo-notifications";
import { router, useSegments } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth";
import { api } from "../api/client";
import type { AppNotification } from "../api/types";
import { isValidLocation, useLocation } from "../store/location";
import {
  attachPushRegistrationLifecycle,
  autoPromptAndroidPushOnLaunch,
  isExpoGo,
  syncGrantedAndroidPush,
} from "./registration";
import {
  createNotificationCoordinator,
  type NotificationNavigationTarget,
  type PushDestination,
} from "./notificationRouting";

const NOTIFICATION_CACHE_ROOTS = new Set([
  "notifications",
  "provider-notifications",
  "seeker-notifications",
  "service-notifications",
  "activity",
]);

function navigateFromTarget(target: NotificationNavigationTarget): void {
  switch (target.pathname) {
    case "/jobs/[id]":
      router.push({ pathname: "/jobs/[id]", params: target.params });
      return;
    case "/activity":
      router.push({ pathname: "/activity", params: target.params });
      return;
    case "/find-work":
      router.push({ pathname: "/find-work", params: target.params });
      return;
    case "/requests/[id]":
      router.push({ pathname: "/requests/[id]", params: target.params });
      return;
    case "/rating-received":
      router.push({ pathname: "/rating-received", params: target.params });
      return;
    case "/service-details":
      router.push({ pathname: "/service-details", params: target.params });
      return;
    case "/organization/[id]":
      router.push({ pathname: "/organization/[id]", params: target.params });
      return;
    case "/organization/manage":
      router.push({ pathname: "/organization/manage", params: target.params });
      return;
    case "/notifications":
      router.push({ pathname: "/notifications", params: target.params });
      return;
  }
}

export function PushNotificationsManager() {
  const auth = useAuth();
  const segments = useSegments();
  const queryClient = useQueryClient();

  const location = useLocation((state) => state.location);
  const activeLocationUserId = useLocation((state) => state.activeUserId);
  const confirmedLocationUserId = useLocation((state) => state.confirmedUserId);
  const locationHydrated = useLocation((state) => state.hydrated);

  const canEnterApp =
    auth.status === "authenticated" &&
    Boolean(auth.user?.id) &&
    locationHydrated &&
    confirmedLocationUserId === auth.user?.id &&
    activeLocationUserId === auth.user?.id &&
    isValidLocation(location) &&
    Boolean(location.address?.trim());

  const topSegment = (segments as string[])[0] ?? null;

  const authSnapshotRef = useRef({
    status: auth.status,
    userId: auth.user?.id ?? null,
    canEnterApp,
    topSegment,
  });
  authSnapshotRef.current = {
    status: auth.status,
    userId: auth.user?.id ?? null,
    canEnterApp,
    topSegment,
  };

  const invalidateNotificationCaches = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) => NOTIFICATION_CACHE_ROOTS.has(String(queryKey[0])),
    });
  }, [queryClient]);

  const coordinatorRef = useRef<ReturnType<typeof createNotificationCoordinator> | null>(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = createNotificationCoordinator({
      getAuth: () => authSnapshotRef.current,
      navigate: navigateFromTarget,
      navigateAuth: () => {
        router.push("/auth");
      },
      markRead: (item: PushDestination) => {
        const scope = item.context === "service" ? "service" : "work";
        return api(
          `/notifications/${encodeURIComponent(item.notificationId)}/read?role=${item.role}&scope=${scope}`,
          undefined,
          "POST",
        );
      },
      fetchNotification: (item: PushDestination) => {
        const scope = item.context === "service" ? "service" : "work";
        return api<AppNotification & { userId?: string | null }>(
          `/notifications/${encodeURIComponent(item.notificationId)}?role=${item.role}&scope=${scope}`,
        );
      },
      invalidateNotificationCaches,
      onUnavailableRecord: (message: string) => {
        Alert.alert("Notification Unavailable", message);
      },
    });
  }

  // Drain/clear pending deep links safely whenever auth, user identity, or onboarding gate changes
  useEffect(() => {
    void coordinatorRef.current?.syncAuthState({
      status: auth.status,
      userId: auth.user?.id ?? null,
      canEnterApp,
      topSegment,
    });
  }, [auth.status, auth.user?.id, canEnterApp, topSegment]);

  // Synchronize Android push device registration on login/foreground/token rotation (never pre-auth)
  useEffect(() => {
    if (
      Platform.OS !== "android" ||
      isExpoGo() ||
      auth.status !== "authenticated" ||
      !auth.user?.id
    ) {
      return;
    }

    const currentUserId = auth.user.id;
    let disposed = false;
    let cleanupLifecycle: (() => void) | undefined;
    let promptTimer: ReturnType<typeof setTimeout> | null = null;

    void import("expo-notifications")
      .then((Notifications) => {
        if (disposed || authSnapshotRef.current.userId !== currentUserId) return;
        cleanupLifecycle = attachPushRegistrationLifecycle({
          userId: currentUserId,
          subscribeAppState: (listener) => AppState.addEventListener("change", listener),
          subscribePushToken: (listener) => Notifications.addPushTokenListener(listener),
          syncPush: (opts) =>
            syncGrantedAndroidPush(currentUserId, {
              ...opts,
              isStillActive: () =>
                !disposed &&
                authSnapshotRef.current.status === "authenticated" &&
                authSnapshotRef.current.userId === currentUserId &&
                (opts?.isStillActive ? opts.isStillActive() : true),
            }),
        });

        promptTimer = setTimeout(() => {
          promptTimer = null;
          if (
            disposed ||
            authSnapshotRef.current.status !== "authenticated" ||
            authSnapshotRef.current.userId !== currentUserId
          ) {
            return;
          }
          void autoPromptAndroidPushOnLaunch(currentUserId, {
            isStillActive: () =>
              !disposed &&
              authSnapshotRef.current.status === "authenticated" &&
              authSnapshotRef.current.userId === currentUserId,
          });
        }, 400);
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (promptTimer) {
        clearTimeout(promptTimer);
        promptTimer = null;
      }
      cleanupLifecycle?.();
    };
  }, [auth.status, auth.user?.id]);

  // Attach notification tap & foreground listeners once (cleaned up cleanly on unmount)
  useEffect(() => {
    if (Platform.OS !== "android" || isExpoGo()) return;
    let active = true;
    let responseSubscription: { remove: () => void } | undefined;
    let receivedSubscription: { remove: () => void } | undefined;

    const handleResponse = (
      response: NotificationResponse | null,
      source: "listener" | "initial",
    ) => {
      if (!active || !response) return;
      const data = response.notification.request.content.data;
      const responseIdentifier = response.notification.request.identifier;
      void coordinatorRef.current?.handleNotificationData(data, {
        source,
        responseIdentifier,
      });
    };

    void import("expo-notifications")
      .then((Notifications) => {
        if (!active) return;
        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
          }),
        });

        responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
          handleResponse(response, "listener");
          void Notifications.clearLastNotificationResponseAsync().catch(() => {});
        });

        receivedSubscription = Notifications.addNotificationReceivedListener(() => {
          invalidateNotificationCaches();
        });

        void Notifications.getLastNotificationResponseAsync()
          .then((initialResponse) => {
            if (!active || !initialResponse) return;
            handleResponse(initialResponse, "initial");
            void Notifications.clearLastNotificationResponseAsync().catch(() => {});
          })
          .catch(() => {});
      })
      .catch(() => {});

    return () => {
      active = false;
      responseSubscription?.remove();
      receivedSubscription?.remove();
    };
  }, [invalidateNotificationCaches]);

  return null;
}
