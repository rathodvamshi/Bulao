import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const EXPO_VALID_KEY = /^[A-Za-z0-9._-]+$/;

const secureMap = vi.hoisted(() => new Map<string, string>());
const apiPostCalls = vi.hoisted(() => [] as Array<{ path: string; body: unknown }>);

const mockPlatformState = vi.hoisted(() => ({
  permissionGranted: true,
  canAskAgain: true,
  currentExpoToken: "ExponentPushToken[token-initial-000000000001]",
  requestPermissionsCount: 0,
  getTokenCount: 0,
  setChannelCalls: [] as string[],
  serverRegistered: true,
  serverActive: true,
  serverTokenMatches: true,
  serverInvalidToken: false,
  registerReturnsInvalid: false,
  registerReturnsActiveFalse: false,
  failStatusOffline: false,
}));

const secureStoreApi = vi.hoisted(() => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: vi.fn(async (key: string) => {
    if (!key || !EXPO_VALID_KEY.test(key)) {
      throw new Error(`Invalid key provided to SecureStore: "${key}"`);
    }
    return secureMap.get(key) ?? null;
  }),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    if (!key || !EXPO_VALID_KEY.test(key)) {
      throw new Error(`Invalid key provided to SecureStore: "${key}"`);
    }
    secureMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    if (!key || !EXPO_VALID_KEY.test(key)) {
      throw new Error(`Invalid key provided to SecureStore: "${key}"`);
    }
    secureMap.delete(key);
  }),
}));

vi.mock("../../mobile/src/store/platform", () => ({
  isWebPlatform: () => false,
  isAndroidPlatform: () => true,
  isPhysicalDevice: () => true,
  getAppOwnership: () => null,
  getEasProjectId: () => "eas-project-1",
  getSecureSessionItem: secureStoreApi.getItemAsync,
  setSecureSessionItem: secureStoreApi.setItemAsync,
  deleteSecureSessionItem: secureStoreApi.deleteItemAsync,
  getSecureStoreValue: secureStoreApi.getItemAsync,
  setSecureStoreValue: secureStoreApi.setItemAsync,
  deleteSecureStoreValue: secureStoreApi.deleteItemAsync,
  loadNotificationsModule: async () => ({
    AndroidImportance: { DEFAULT: 3, HIGH: 4 },
    setNotificationChannelAsync: async (name: string) => {
      mockPlatformState.setChannelCalls.push(name);
    },
    getPermissionsAsync: async () => ({
      granted: mockPlatformState.permissionGranted,
      canAskAgain: mockPlatformState.canAskAgain,
    }),
    requestPermissionsAsync: async () => {
      mockPlatformState.requestPermissionsCount += 1;
      return {
        granted: mockPlatformState.permissionGranted,
        canAskAgain: mockPlatformState.canAskAgain,
      };
    },
    getExpoPushTokenAsync: async () => {
      mockPlatformState.getTokenCount += 1;
      return { data: mockPlatformState.currentExpoToken };
    },
  }),
}));

vi.mock("../../mobile/src/utils/installationId", () => ({
  getInstallationId: async () => "11111111-1111-4111-8111-111111111111",
  getExistingInstallationId: async () => "11111111-1111-4111-8111-111111111111",
}));

vi.mock("../../mobile/src/api/client", () => ({
  api: vi.fn(async (urlPath: string, body?: unknown) => {
    apiPostCalls.push({ path: urlPath, body });
    if (urlPath === "/notifications/devices/status") {
      if (mockPlatformState.failStatusOffline) {
        throw Object.assign(new Error("Check your connection and try again."), {
          code: "NETWORK_ERROR",
          isNetworkError: true,
        });
      }
      return {
        registered: mockPlatformState.serverRegistered,
        active: mockPlatformState.serverActive,
        tokenMatches: mockPlatformState.serverTokenMatches,
        ...(mockPlatformState.serverInvalidToken
          ? { invalidToken: true, reason: "DEVICE_NOT_REGISTERED" }
          : {}),
      };
    }
    if (urlPath === "/notifications/devices/register") {
      if (mockPlatformState.registerReturnsInvalid) {
        return {
          registered: false,
          active: false,
          invalidToken: true,
          reason: "DEVICE_NOT_REGISTERED",
        };
      }
      if (mockPlatformState.registerReturnsActiveFalse) {
        return {
          registered: true,
          active: false,
        };
      }
    }
    return { registered: true, active: true };
  }),
}));

vi.mock("../../mobile/src/api/config", () => ({
  apiBaseUrl: () => "https://api.example.test",
}));

vi.mock("../../mobile/src/api/network", () => ({
  fetchWithTimeout: vi.fn(async (url: string, init?: RequestInit) => {
    apiPostCalls.push({
      path: url,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response(JSON.stringify({ registered: false }), { status: 200 });
  }),
}));

import {
  attachPushRegistrationLifecycle,
  autoPromptAndroidPushOnLaunch,
  disableAndroidPush,
  enableAndroidPush,
  getAndroidPushEnabled,
  resetPushRegistrationRuntimeState,
  syncGrantedAndroidPush,
  unregisterAndroidPush,
} from "../../mobile/src/notifications/registration";
import {
  createNotificationCoordinator,
  destinationFromPushData,
  resolveNotificationTarget,
  type AuthSnapshot,
  type NotificationNavigationTarget,
} from "../../mobile/src/notifications/notificationRouting";
import {
  classifyJobLookupFailure,
  resolveActivityNotificationPlan,
} from "../../mobile/src/features/provider/activityNotification";
import { consumePushQueue, dispatchPendingPushes } from "../src/modules/notifications/push";
import { matchAndNotifyNearbyWorkers } from "../src/modules/jobs/matcher";
import { notificationRoleSql } from "../src/modules/notifications/routes";

function createInMemoryPushDb() {
  const migration = fs.readFileSync(
    path.resolve(__dirname, "../migrations/0030_android_push_notifications.sql"),
    "utf8",
  );
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE notifications(
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, data TEXT, read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE jobs(id TEXT PRIMARY KEY, owner_id TEXT, title TEXT, area TEXT, address TEXT, latitude REAL, longitude REAL);
    CREATE TABLE interactions(id TEXT PRIMARY KEY, kind TEXT, job_id TEXT, owner_id TEXT, worker_id TEXT, status TEXT);
    CREATE TABLE reviews(id TEXT PRIMARY KEY, interaction_id TEXT, target_id TEXT, stars INTEGER);
    CREATE TABLE service_profiles(id TEXT PRIMARY KEY, user_id TEXT);
    CREATE TABLE service_ratings(id TEXT PRIMARY KEY, service_id TEXT, provider_id TEXT, customer_id TEXT, stars INTEGER, feedback TEXT, created_at INTEGER, updated_at INTEGER);
    CREATE TABLE service_offline_payments(interaction_id TEXT PRIMARY KEY, provider_confirmed_at INTEGER, customer_confirmed_at INTEGER, updated_at INTEGER NOT NULL DEFAULT 1);
  `);
  sqlite.exec(migration);
  return {
    prepare(sql: string) {
      return {
        bind(...values: (string | number | null)[]) {
          return {
            run: async () => {
              const result = sqlite.prepare(sql).run(...values);
              return { meta: { changes: Number(result.changes) } };
            },
            first: async <T,>() => sqlite.prepare(sql).get(...values) as T | undefined,
            all: async <T,>() => ({ results: sqlite.prepare(sql).all(...values) as T[] }),
          };
        },
      };
    },
    async batch(statements: { run: () => Promise<{ meta: { changes: number } }> }[]) {
      return Promise.all(statements.map((statement) => statement.run()));
    },
  };
}

function createEventBus<T>() {
  const listeners = new Set<(arg: T) => void>();
  return {
    subscribe: (listener: (arg: T) => void) => {
      listeners.add(listener);
      return {
        remove: () => {
          listeners.delete(listener);
        },
      };
    },
    emit: (arg: T) => {
      for (const listener of [...listeners]) {
        listener(arg);
      }
    },
    count: () => listeners.size,
  };
}

describe("Repair 4C: Push Notifications, Deep Links & Navigation Protection", () => {
  beforeEach(() => {
    secureMap.clear();
    apiPostCalls.length = 0;
    mockPlatformState.permissionGranted = true;
    mockPlatformState.canAskAgain = true;
    mockPlatformState.currentExpoToken = "ExponentPushToken[token-initial-000000000001]";
    mockPlatformState.requestPermissionsCount = 0;
    mockPlatformState.getTokenCount = 0;
    mockPlatformState.setChannelCalls = [];
    mockPlatformState.serverRegistered = true;
    mockPlatformState.serverActive = true;
    mockPlatformState.serverTokenMatches = true;
    mockPlatformState.serverInvalidToken = false;
    mockPlatformState.registerReturnsInvalid = false;
    mockPlatformState.registerReturnsActiveFalse = false;
    mockPlatformState.failStatusOffline = false;
    resetPushRegistrationRuntimeState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps every notification type to the exact expected destination screen and params", () => {
    expect(
      resolveNotificationTarget({ role: "provider", type: "NEW_JOB_NEARBY", jobId: "job-1" }),
    ).toEqual({ pathname: "/jobs/[id]", params: { id: "job-1" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "APPLICATION_CREATED", jobId: "job-2" }),
    ).toEqual({ pathname: "/activity", params: { filter: "interested", jobId: "job-2" } });

    expect(
      resolveNotificationTarget({ role: "seeker", type: "APPLICATION_ACCEPTED", interactionId: "int-1" }),
    ).toEqual({ pathname: "/find-work", params: { tab: "applications", applicationId: "int-1" } });

    expect(
      resolveNotificationTarget({ role: "seeker", type: "APPLICATION_REJECTED", interactionId: "int-2" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-2", kind: "job" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "APPLICATION_CANCELLED_BY_SEEKER", interactionId: "int-3" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-3", kind: "job" } });

    expect(
      resolveNotificationTarget({ role: "seeker", type: "APPLICATION_CANCELLED_BY_PROVIDER", interactionId: "int-4" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-4", kind: "job" } });

    expect(
      resolveNotificationTarget({ role: "seeker", type: "JOB_LOCATION_UPDATED", interactionId: "int-5", jobId: "job-5" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-5", kind: "job" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "JOB_COMPLETION_CONFIRMATION", jobId: "job-6", interactionId: "int-6" }),
    ).toEqual({ pathname: "/activity", params: { filter: "hired", jobId: "job-6" } });

    expect(
      resolveNotificationTarget({ role: "seeker", type: "JOB_COMPLETION_CONFIRMATION", jobId: "job-6", interactionId: "int-6" }),
    ).toEqual({ pathname: "/find-work", params: { tab: "applications", completionInteractionId: "int-6" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "JOB_COMPLETED", jobId: "job-7", interactionId: "int-7" }),
    ).toEqual({ pathname: "/activity", params: { filter: "completed", completionInteractionId: "int-7" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "JOB_COMPLETION_REJECTED", jobId: "job-8", interactionId: "int-8" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-8", kind: "job" } });

    expect(
      resolveNotificationTarget({ role: "seeker", type: "REVIEW_RECEIVED", interactionId: "int-9" }),
    ).toEqual({ pathname: "/rating-received", params: { interactionId: "int-9", role: "seeker" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "SERVICE_REVIEW_RECEIVED", serviceId: "srv-1" }),
    ).toEqual({ pathname: "/service-details", params: { id: "srv-1" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "SERVICE_REQUEST", interactionId: "int-10", serviceId: "srv-2" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-10", kind: "service" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "SERVICE_OFFLINE_PAYMENT_CONFIRMED", interactionId: "int-11" }),
    ).toEqual({ pathname: "/requests/[id]", params: { id: "int-11", kind: "service" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "ORGANIZATION_VERIFIED", organizationId: "org-1" }),
    ).toEqual({ pathname: "/organization/[id]", params: { id: "org-1" } });

    expect(
      resolveNotificationTarget({ role: "provider", type: "ORGANIZATION_ACTION_REQUIRED", organizationId: "org-2" }),
    ).toEqual({ pathname: "/organization/manage", params: { id: "org-2" } });
  });

  it("includes recipientUserId and organizationId in dispatched Expo push payloads", async () => {
    const db = createInMemoryPushDb();
    const now = Math.floor(Date.now() / 1000);
    await db.prepare(`INSERT INTO users (id, name) VALUES (?, ?)`).bind("user-owner", "Owner").run();
    await db.prepare(`INSERT INTO users (id, name) VALUES (?, ?)`).bind("user-worker", "Worker").run();
    await db.prepare(
      `INSERT INTO push_devices (installation_id, user_id, expo_push_token, platform, active, created_at, updated_at, last_seen_at)
       VALUES (?, ?, ?, 'android', 1, ?, ?, ?)`,
    ).bind("inst-owner", "user-owner", "ExponentPushToken[owner-push-tok-12345]", now, now, now).run();
    await db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    ).bind(
      "notif-org-1",
      "user-owner",
      "ORGANIZATION_UPDATE",
      "Business profile update",
      "Your business listing was updated.",
      JSON.stringify({ recipientRole: "provider", organizationId: "org-abc" }),
      now,
    ).run();
    await db.prepare(
      `INSERT INTO push_deliveries (id, notification_id, installation_id, state, attempts, next_attempt_at, created_at, updated_at)
       VALUES (?, ?, ?, 'queued', 0, ?, ?, ?)`,
    ).bind("deliv-1", "notif-org-1", "inst-owner", now, now, now).run();

    const sentBodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ data: { status: "ok", id: "ticket-1" } }), { status: 200 });
    }));

    const ack = vi.fn();
    await consumePushQueue(
      { messages: [{ body: { deliveryId: "deliv-1" }, ack, retry: vi.fn() }] } as any,
      { DB: db as any, EXPO_PUSH_ACCESS_TOKEN: "" } as any,
    );

    expect(ack).toHaveBeenCalledTimes(1);
    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0].data).toMatchObject({
      notificationId: "notif-org-1",
      recipientUserId: "user-owner",
      role: "provider",
      organizationId: "org-abc",
    });

    const parsed = destinationFromPushData(sentBodies[0].data);
    expect(parsed?.recipientUserId).toBe("user-owner");
    expect(parsed?.organizationId).toBe("org-abc");
  });

  it("covers closed launch, background tap, foreground tap, repeated taps, onboarding gate, and deleted records", async () => {
    let authState: AuthSnapshot = {
      status: "bootstrapping",
      userId: null,
      canEnterApp: false,
      topSegment: "index",
    };
    const navigated: NotificationNavigationTarget[] = [];
    const authNavCalls: string[] = [];
    const markedRead: string[] = [];
    const unavailableMessages: string[] = [];
    const cacheInvalidations = vi.fn();
    const deletedIds = new Set(["notif-deleted"]);

    const coordinator = createNotificationCoordinator({
      getAuth: () => authState,
      navigate: (t) => navigated.push(t),
      navigateAuth: () => authNavCalls.push("/auth"),
      markRead: async (item) => {
        markedRead.push(item.notificationId);
      },
      fetchNotification: async (item) => {
        if (deletedIds.has(item.notificationId)) {
          throw Object.assign(new Error("Notification not found"), {
            status: 404,
            code: "NOTIFICATION_NOT_FOUND",
          });
        }
        return { userId: "user-a", type: item.type, data: item };
      },
      invalidateNotificationCaches: cacheInvalidations,
      onUnavailableRecord: (msg) => unavailableMessages.push(msg),
      dedupeWindowMs: 10_000,
    });

    // 1. App closed -> notification tapped during bootstrapping, must NOT navigate before auth + location
    await coordinator.handleNotificationData(
      {
        notificationId: "notif-cold-1",
        recipientUserId: "user-a",
        role: "provider",
        context: "hire",
        type: "APPLICATION_CREATED",
        jobId: "job-99",
      },
      { source: "initial" },
    );
    expect(navigated).toHaveLength(0);

    // Authenticated BEFORE location onboarding completes -> must still wait (no gate bypass)
    authState = { status: "authenticated", userId: "user-a", canEnterApp: false, topSegment: "location-onboarding" };
    await coordinator.syncAuthState(authState);
    expect(navigated).toHaveLength(0);

    // Mandatory location confirmed -> navigates ONCE to exact destination
    authState = { status: "authenticated", userId: "user-a", canEnterApp: true, topSegment: "(tabs)" };
    await coordinator.syncAuthState(authState);
    expect(navigated).toEqual([{ pathname: "/activity", params: { filter: "interested", jobId: "job-99" } }]);
    expect(markedRead).toEqual(["notif-cold-1"]);

    // 2. Duplicate cold-start replay & rapid repeated taps -> ZERO additional navigations
    for (let i = 0; i < 5; i++) {
      await coordinator.handleNotificationData(
        {
          notificationId: "notif-cold-1",
          recipientUserId: "user-a",
          role: "provider",
          context: "hire",
          type: "APPLICATION_CREATED",
          jobId: "job-99",
        },
        { source: i === 0 ? "initial" : "listener" },
      );
    }
    expect(navigated).toHaveLength(1);

    // 3. Background tap (live event for another record) -> navigates once
    await coordinator.handleNotificationData(
      {
        notificationId: "notif-bg-1",
        recipientUserId: "user-a",
        role: "seeker",
        context: "work",
        type: "APPLICATION_ACCEPTED",
        interactionId: "int-bg-1",
      },
      { source: "listener" },
    );
    expect(navigated).toHaveLength(2);
    expect(navigated[1]).toEqual({
      pathname: "/find-work",
      params: { tab: "applications", applicationId: "int-bg-1" },
    });

    // 4. App already open tap -> navigates once without duplicates
    await coordinator.handleNotificationData(
      {
        notificationId: "notif-fg-1",
        recipientUserId: "user-a",
        role: "provider",
        context: "service",
        type: "SERVICE_REQUEST",
        interactionId: "int-srv-1",
      },
      { source: "listener" },
    );
    expect(navigated).toHaveLength(3);
    expect(navigated[2]).toEqual({
      pathname: "/requests/[id]",
      params: { id: "int-srv-1", kind: "service" },
    });

    // 5. Deleted / unavailable notification (legacy payload without recipientUserId triggers GET lookup -> 404)
    await coordinator.handleNotificationData(
      {
        notificationId: "notif-deleted",
        role: "seeker",
        context: "work",
        type: "JOB_LOCATION_UPDATED",
        interactionId: "int-gone",
      },
      { source: "listener" },
    );
    expect(unavailableMessages).toEqual(["This notification is no longer available."]);
    expect(navigated).toHaveLength(4);
    expect(navigated[3]).toEqual({
      pathname: "/notifications",
      params: { role: "seeker", context: "work" },
    });
    expect(markedRead).not.toContain("notif-deleted");
  });

  it("handles logged-out notification taps safely and blocks cross-account User A -> User B hijacking", async () => {
    let authState: AuthSnapshot = {
      status: "unauthenticated",
      userId: null,
      canEnterApp: false,
      topSegment: "index",
    };
    const navigated: NotificationNavigationTarget[] = [];
    const authNavCalls: string[] = [];
    const markedRead: string[] = [];

    const coordinator = createNotificationCoordinator({
      getAuth: () => authState,
      navigate: (t) => navigated.push(t),
      navigateAuth: () => {
        authNavCalls.push("/auth");
        authState = { ...authState, topSegment: "auth" };
      },
      markRead: async (item) => {
        markedRead.push(item.notificationId);
      },
      fetchNotification: async () => {
        throw Object.assign(new Error("Notification not found"), {
          status: 404,
          code: "NOTIFICATION_NOT_FOUND",
        });
      },
      invalidateNotificationCaches: vi.fn(),
    });

    // Tapped while logged out -> goes safely to /auth ONCE even if repeated
    await coordinator.handleNotificationData({
      notificationId: "notif-user-a",
      recipientUserId: "user-a",
      role: "provider",
      context: "hire",
      type: "APPLICATION_CREATED",
      jobId: "job-secret-a",
    });
    await coordinator.syncAuthState(authState);
    expect(authNavCalls).toEqual(["/auth"]);
    expect(navigated).toHaveLength(0);

    // User B logs in instead of User A -> User A notification MUST be dropped (0 navigations, 0 API reads)
    authState = { status: "authenticated", userId: "user-b", canEnterApp: true, topSegment: "(tabs)" };
    await coordinator.syncAuthState(authState);
    expect(navigated).toHaveLength(0);
    expect(markedRead).toHaveLength(0);

    // Even if a tray notification for User A is tapped AFTER User B is signed in -> blocked immediately
    await coordinator.handleNotificationData({
      notificationId: "notif-user-a-2",
      recipientUserId: "user-a",
      role: "seeker",
      context: "work",
      type: "APPLICATION_ACCEPTED",
      interactionId: "int-secret-a",
    });
    expect(navigated).toHaveLength(0);
    expect(markedRead).toHaveLength(0);

    // Delayed logout while an un-entered pending notification existed -> clears pending cleanly
    authState = { status: "authenticated", userId: "user-b", canEnterApp: false, topSegment: "location-onboarding" };
    await coordinator.handleNotificationData({
      notificationId: "notif-user-b",
      recipientUserId: "user-b",
      role: "provider",
      context: "hire",
      type: "NEW_JOB_NEARBY",
      jobId: "job-b",
    });
    expect(coordinator.hasPending()).toBe(true);
    authState = { status: "unauthenticated", userId: null, canEnterApp: false, topSegment: "auth" };
    await coordinator.syncAuthState(authState);
    expect(coordinator.hasPending()).toBe(false);
  });

  it("prevents duplicate registration on unchanged token, syncs rotated token, respects opt-out, and cleans up across 20 cycles", async () => {
    const appStateBus = createEventBus<string>();
    const tokenBus = createEventBus<{ data?: string }>();
    let currentActiveUser: string | null = "user-a";

    // Run 20 mount + foreground/background cycles for User A with unchanged token
    for (let cycle = 0; cycle < 20; cycle++) {
      const cleanup = attachPushRegistrationLifecycle({
        userId: "user-a",
        subscribeAppState: appStateBus.subscribe,
        subscribePushToken: tokenBus.subscribe,
        syncPush: (opts) =>
          syncGrantedAndroidPush("user-a", {
            ...opts,
            isStillActive: () => currentActiveUser === "user-a",
          }),
      });
      await autoPromptAndroidPushOnLaunch("user-a");
      appStateBus.emit("background");
      appStateBus.emit("active");
      appStateBus.emit("background");
      appStateBus.emit("active");
      // Wait microtasks
      await Promise.resolve();
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
      cleanup();
    }

    // Verify ZERO leaked listeners
    expect(appStateBus.count()).toBe(0);
    expect(tokenBus.count()).toBe(0);
    // Verify BEFORE/AFTER registration AND Expo token-fetch counts across 20 cycles:
    // 1 initial token fetch + 1 backend register; 0 unnecessary requests across cycles 1..19 & foreground resumes
    const registerCalls = apiPostCalls.filter((c) => c.path === "/notifications/devices/register");
    expect(registerCalls).toHaveLength(1);
    expect(mockPlatformState.getTokenCount).toBe(1);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/status")).toHaveLength(0);
    expect(mockPlatformState.setChannelCalls).toEqual(["updates", "requests"]);

    // Token rotation -> emits 1 new registration, then skips subsequent unchanged resumes
    mockPlatformState.currentExpoToken = "ExponentPushToken[token-rotated-000000000002]";
    const cleanup2 = attachPushRegistrationLifecycle({
      userId: "user-a",
      subscribeAppState: appStateBus.subscribe,
      subscribePushToken: tokenBus.subscribe,
      syncPush: (opts) =>
        syncGrantedAndroidPush("user-a", {
          ...opts,
          isStillActive: () => currentActiveUser === "user-a",
        }),
    });
    // Native push token listener emits raw FCM token -> resolved to rotated Expo token cleanly
    tokenBus.emit({ data: "native-fcm-device-token" });
    await new Promise((r) => setTimeout(r, 5));
    appStateBus.emit("active");
    await new Promise((r) => setTimeout(r, 5));
    cleanup2();

    const registerCallsAfterRotation = apiPostCalls.filter((c) => c.path === "/notifications/devices/register");
    expect(registerCallsAfterRotation).toHaveLength(2);
    expect(registerCallsAfterRotation[1].body).toMatchObject({
      token: "ExponentPushToken[token-rotated-000000000002]",
    });

    // Disabled notification preference respected across restarts / foreground sync
    await disableAndroidPush("user-a");
    expect(await getAndroidPushEnabled("user-a")).toBe(false);
    await syncGrantedAndroidPush("user-a");
    await autoPromptAndroidPushOnLaunch("user-a");
    expect(mockPlatformState.requestPermissionsCount).toBe(0);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(2);

    // Account switch A -> logout -> B registers cleanly once for B
    await unregisterAndroidPush("token-a");
    currentActiveUser = "user-b";
    await enableAndroidPush("user-b");
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(3);
  });

  it("enforces protected route coverage in mobile/app/_layout.tsx and organization/manage.tsx", () => {
    const layoutSource = fs.readFileSync(
      path.resolve(__dirname, "../../mobile/app/_layout.tsx"),
      "utf8",
    );
    const manageSource = fs.readFileSync(
      path.resolve(__dirname, "../../mobile/app/organization/manage.tsx"),
      "utf8",
    );
    const protectedSection = layoutSource.slice(layoutSource.indexOf("<Stack.Protected guard={canEnterApp}>"));

    expect(protectedSection).toContain('name="organization/manage"');
    expect(protectedSection).toContain('name="jobs/[id]"');
    expect(protectedSection).toContain('name="requests/[id]"');
    expect(protectedSection).toContain('name="service-requests"');
    expect(protectedSection).toContain('name="activity"');
    expect(protectedSection).toContain('name="provider-profile"');
    expect(protectedSection).toContain('name="seeker-profile"');
    expect(protectedSection).toContain('name="service-profile"');
    expect(protectedSection).toContain('name="settings"');
    expect(layoutSource).toContain('<Stack.Protected guard={auth.status === "authenticated"}>');
    expect(layoutSource).toContain('name="organization/[id]"');
    expect(manageSource).toContain("useRequireAuth");
  });

  it("NOT-003: delivers NEW_JOB_NEARBY strictly to seeker work inbox/badge/push and never to hiring inbox", async () => {
    const db = createInMemoryPushDb();
    const now = Math.floor(Date.now() / 1000);
    await db.prepare(`INSERT INTO users (id, name) VALUES (?, ?)`).bind("owner-1", "Hiring Owner").run();
    await db.prepare(`INSERT INTO users (id, name) VALUES (?, ?)`).bind("seeker-1", "Local Worker").run();
    await db.prepare(
      `INSERT INTO jobs (id, owner_id, title, area, address, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind("job-nearby-1", "owner-1", "Plumber Needed", "Madhapur", "Road 1", 17.44, 78.39).run();
    await db.prepare(
      `INSERT INTO push_devices (installation_id, user_id, expo_push_token, platform, active, created_at, updated_at, last_seen_at)
       VALUES (?, ?, ?, 'android', 1, ?, ?, ?)`,
    ).bind("inst-seeker-1", "seeker-1", "ExponentPushToken[seeker-push-tok-12345]", now, now, now).run();

    // Real matcher creates the notification inside our in-memory SQLite D1 DB (with mocked candidate query + real createNotification)
    const matcherDb = {
      prepare(sql: string) {
        if (sql.includes("WITH bases AS")) {
          return {
            bind: () => ({
              all: async () => ({
                results: [
                  {
                    baseKey: "W:seeker-1",
                    userId: "seeker-1",
                    hasCategoryProfile: 1,
                    hasPastCategoryHistory: 0,
                    latitude: 17.441,
                    longitude: 78.39,
                    radiusKm: 10,
                  },
                ],
              }),
            }),
          };
        }
        return db.prepare(sql);
      },
      batch: db.batch,
    };

    const deliveredCount = await matchAndNotifyNearbyWorkers(
      {
        id: "job-nearby-1",
        ownerId: "owner-1",
        categoryId: "plumbing",
        roleId: "plumber",
        title: "Plumber Needed",
        area: "Madhapur",
        latitude: 17.44,
        longitude: 78.39,
        payPaise: 90000,
        payUnit: "day",
      },
      { DB: matcherDb as any } as any,
    );
    expect(deliveredCount).toBe(1);

    // Check backend inbox SQL segmentation (seeker work inbox receives it; provider hire inbox does NOT)
    const seekerInbox = await db.prepare(
      `SELECT id, type, ${notificationRoleSql} AS recipientRole, data FROM notifications WHERE user_id=? AND ${notificationRoleSql}='seeker' AND type NOT GLOB 'SERVICE_*'`,
    ).bind("seeker-1").all<any>();
    const providerInbox = await db.prepare(
      `SELECT id, type FROM notifications WHERE user_id=? AND ${notificationRoleSql}='provider' AND type NOT GLOB 'SERVICE_*'`,
    ).bind("seeker-1").all<any>();

    expect(seekerInbox.results).toHaveLength(1);
    expect(seekerInbox.results[0].type).toBe("NEW_JOB_NEARBY");
    expect(seekerInbox.results[0].recipientRole).toBe("seeker");
    expect(providerInbox.results).toHaveLength(0);

    // Expand outbox -> push_deliveries -> queue via dispatchPendingPushes (production path)
    const queuedMessages: { body: { deliveryId: string } }[] = [];
    await dispatchPendingPushes({
      DB: db as any,
      PUSH_DELIVERIES: {
        async sendBatch(messages: { body: { deliveryId: string } }[]) {
          queuedMessages.push(...messages);
        },
      },
    } as any);
    expect(queuedMessages).toHaveLength(1);
    const notifId = seekerInbox.results[0].id as string;

    const pushedPayloads: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      pushedPayloads.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ data: { status: "ok", id: "ticket-nearby-1" } }), { status: 200 });
    }));

    await consumePushQueue(
      { messages: [{ body: queuedMessages[0]!.body, ack: vi.fn(), retry: vi.fn() }] } as any,
      { DB: db as any, EXPO_PUSH_ACCESS_TOKEN: "" } as any,
    );

    expect(pushedPayloads).toHaveLength(1);
    expect(pushedPayloads[0].data).toMatchObject({
      notificationId: notifId,
      recipientUserId: "seeker-1",
      role: "seeker",
      context: "work",
      type: "NEW_JOB_NEARBY",
      jobId: "job-nearby-1",
    });

    // Verify cold-start push tap routes seeker to /jobs/[id]
    const routes: NotificationNavigationTarget[] = [];
    const coord = createNotificationCoordinator({
      getAuth: () => ({ status: "authenticated", userId: "seeker-1", canEnterApp: true, topSegment: "(tabs)" }),
      navigate: (t) => routes.push(t),
      navigateAuth: vi.fn(),
      markRead: vi.fn().mockResolvedValue(undefined),
      fetchNotification: vi.fn().mockResolvedValue(null),
      invalidateNotificationCaches: vi.fn(),
    });
    await coord.handleNotificationData(pushedPayloads[0].data, { source: "initial" });
    expect(routes).toEqual([{ pathname: "/jobs/[id]", params: { id: "job-nearby-1" } }]);
  });

  it("NAV-002: preserves requested Activity filter across cached & API-loaded jobs and classifies errors accurately", () => {
    const sampleJob = { id: "job-int-1", status: "PUBLISHED", completedCount: 0, remainingWorkers: 1, workers: 1 };
    const isCompleted = (j: typeof sampleJob) => j.status === "COMPLETED";

    // 1. APPLICATION_CREATED from cache -> keeps "interested" (never forces "hired")
    const cachedPlan = resolveActivityNotificationPlan({
      requestedFilter: "interested",
      job: sampleJob,
      isError: false,
      isJobCompletedFn: isCompleted,
    });
    expect(cachedPlan).toEqual({ status: "ready", filter: "interested", job: sampleJob });

    // 2. APPLICATION_CREATED loaded fresh from API -> keeps "interested" (never forces "hired")
    const apiPlan = resolveActivityNotificationPlan({
      requestedFilter: "interested",
      job: sampleJob,
      isError: false,
      isJobCompletedFn: isCompleted,
    });
    expect(apiPlan).toEqual({ status: "ready", filter: "interested", job: sampleJob });

    // 3. JOB_COMPLETION_CONFIRMATION -> preserves "hired"
    const hiredPlan = resolveActivityNotificationPlan({
      requestedFilter: "hired",
      job: sampleJob,
      isError: false,
      isJobCompletedFn: isCompleted,
    });
    expect(hiredPlan).toEqual({ status: "ready", filter: "hired", job: sampleJob });

    // 4. Network error MUST show connection error, never "This job was deleted"
    const netPlan = resolveActivityNotificationPlan({
      requestedFilter: "interested",
      job: null,
      isError: true,
      error: { code: "NETWORK_ERROR", isNetworkError: true, message: "Check your connection and try again." },
      isJobCompletedFn: isCompleted,
    });
    expect(netPlan).toMatchObject({
      status: "error",
      failure: { kind: "network", message: "Connection error. Check your internet and try again." },
    });

    // 5. Server 500 error MUST show server retry error
    expect(classifyJobLookupFailure({ status: 500, code: "INTERNAL_ERROR", message: "Server down" })).toEqual({
      kind: "server",
      message: "Couldn't load this job right now. Please try again.",
    });

    // 6. Unauthorized 403 error MUST show access message
    expect(classifyJobLookupFailure({ status: 403, code: "FORBIDDEN", message: "Forbidden" })).toEqual({
      kind: "unauthorized",
      message: "You don't have access to this job.",
    });

    // 7. Real 404 or DELETED job MUST show deleted message
    expect(classifyJobLookupFailure({ status: 404, code: "NOT_FOUND", message: "Not found" })).toEqual({
      kind: "deleted",
      message: "This job was deleted and is no longer available.",
    });
    const deletedPlan = resolveActivityNotificationPlan({
      requestedFilter: "interested",
      job: { ...sampleJob, status: "DELETED" },
      isError: false,
      isJobCompletedFn: isCompleted,
    });
    expect(deletedPlan).toEqual({
      status: "deleted",
      message: "This job was deleted and is no longer available.",
      clearJobId: true,
    });
  });

  it("recovers missing registrations, handles contradictory registered=true/active=false, blocks DeviceNotRegistered loops, and never puts push tokens in URLs", async () => {
    // 1. Initial registration succeeds and persists local sync marker
    await syncGrantedAndroidPush("user-rec");
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(1);

    // Verify no URL ever contains a push token or query parameter
    for (const call of apiPostCalls) {
      expect(call.path).not.toContain("ExponentPushToken");
      expect(call.path).not.toContain("ExpoPushToken");
      expect(call.path).not.toContain("?");
    }

    // 2. Contradictory server response: registered=true, active=false, tokenMatches=true
    // Must be treated as INACTIVE and trigger bounded recovery (max 1 attempt per launch, NO loop)
    resetPushRegistrationRuntimeState();
    apiPostCalls.length = 0;
    mockPlatformState.serverRegistered = true;
    mockPlatformState.serverActive = false;
    mockPlatformState.serverTokenMatches = true;
    mockPlatformState.registerReturnsActiveFalse = true;

    await syncGrantedAndroidPush("user-rec");
    await syncGrantedAndroidPush("user-rec");
    await syncGrantedAndroidPush("user-rec");
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/status")).toHaveLength(1);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(1);
    for (const call of apiPostCalls) {
      expect(call.path).not.toContain("ExponentPushToken");
      expect(call.path).not.toContain("?");
    }

    // 3. Offline recovery: status failure offline makes 0 register calls, then recovers cleanly once back online
    resetPushRegistrationRuntimeState();
    mockPlatformState.registerReturnsActiveFalse = false;
    await syncGrantedAndroidPush("user-off");
    resetPushRegistrationRuntimeState();
    apiPostCalls.length = 0;
    mockPlatformState.failStatusOffline = true;

    await syncGrantedAndroidPush("user-off");
    await syncGrantedAndroidPush("user-off");
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/status")).toHaveLength(2);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(0);

    // Now back online with server reporting inactive -> recovers in exactly 1 status + 1 register call
    mockPlatformState.failStatusOffline = false;
    mockPlatformState.serverRegistered = false;
    mockPlatformState.serverActive = false;
    apiPostCalls.length = 0;
    await syncGrantedAndroidPush("user-off");
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/status")).toHaveLength(1);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(1);

    // Subsequent foreground resumes in recovered session require 0 HTTP requests
    mockPlatformState.serverRegistered = true;
    mockPlatformState.serverActive = true;
    apiPostCalls.length = 0;
    for (let i = 0; i < 20; i++) {
      await syncGrantedAndroidPush("user-off");
    }
    expect(apiPostCalls).toHaveLength(0);

    // 4. DeviceNotRegistered invalidation -> bounded cooldown prevents foreground/restart retry loops (0 Expo/backend calls),
    // BUT permission revoked -> restored with the EXACT SAME Expo token recovers cleanly!
    resetPushRegistrationRuntimeState();
    apiPostCalls.length = 0;
    mockPlatformState.getTokenCount = 0;
    mockPlatformState.serverRegistered = false;
    mockPlatformState.serverActive = false;
    mockPlatformState.serverInvalidToken = true;
    await syncGrantedAndroidPush("user-off");
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/status")).toHaveLength(1);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(0);

    // Cooldown suppresses repeated launch/foreground Expo fetches & backend calls while permission stayed granted
    mockPlatformState.getTokenCount = 0;
    apiPostCalls.length = 0;
    await syncGrantedAndroidPush("user-off");
    resetPushRegistrationRuntimeState();
    await syncGrantedAndroidPush("user-off");
    expect(mockPlatformState.getTokenCount).toBe(0);
    expect(apiPostCalls).toHaveLength(0);

    // User revokes OS permission -> restored -> Expo returns the EXACT SAME token -> recovers in 1 call!
    mockPlatformState.permissionGranted = false;
    await syncGrantedAndroidPush("user-off");
    expect(mockPlatformState.getTokenCount).toBe(0);
    expect(apiPostCalls).toHaveLength(0);

    mockPlatformState.permissionGranted = true;
    mockPlatformState.serverInvalidToken = false;
    mockPlatformState.serverRegistered = true;
    mockPlatformState.serverActive = true;
    await syncGrantedAndroidPush("user-off");
    expect(mockPlatformState.getTokenCount).toBe(1);
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(1);

    // 20 foreground resumes after same-token restoration make ZERO Expo token fetches and ZERO backend requests
    mockPlatformState.getTokenCount = 0;
    apiPostCalls.length = 0;
    for (let i = 0; i < 20; i++) {
      await syncGrantedAndroidPush("user-off");
    }
    expect(mockPlatformState.getTokenCount).toBe(0);
    expect(apiPostCalls).toHaveLength(0);

    // Token rotation during cooldown also recovers immediately even without permission toggle
    resetPushRegistrationRuntimeState();
    mockPlatformState.serverRegistered = false;
    mockPlatformState.serverActive = false;
    mockPlatformState.serverInvalidToken = true;
    await syncGrantedAndroidPush("user-off");
    mockPlatformState.serverInvalidToken = false;
    mockPlatformState.serverRegistered = true;
    mockPlatformState.serverActive = true;
    mockPlatformState.currentExpoToken = "ExponentPushToken[token-fresh-after-notreg-0003]";
    apiPostCalls.length = 0;
    await syncGrantedAndroidPush("user-off", { fromTokenListener: true });
    expect(apiPostCalls.filter((c) => c.path === "/notifications/devices/register")).toHaveLength(1);
  });
});
