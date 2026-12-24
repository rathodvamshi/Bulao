import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";

const EXPO_VALID_KEY = /^[A-Za-z0-9._-]+$/;

function assertExpoSecureStoreKey(key: string): void {
  if (!key || !EXPO_VALID_KEY.test(key)) {
    throw new Error(`Invalid key provided to SecureStore: "${key}"`);
  }
}

const secureMap = vi.hoisted(() => new Map<string, string>());
const storageFault = vi.hoisted(() => ({
  failNextRead: false,
  failNextWrite: false,
}));
const secureStoreApi = vi.hoisted(() => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: vi.fn(async (key: string) => {
    if (!key || !/^[A-Za-z0-9._-]+$/.test(key)) {
      throw new Error(`Invalid key provided to SecureStore: "${key}"`);
    }
    if (storageFault.failNextRead) {
      storageFault.failNextRead = false;
      throw new Error("Simulated SecureStore read failure (token=secret-tok-999)");
    }
    return secureMap.get(key) ?? null;
  }),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    if (!key || !/^[A-Za-z0-9._-]+$/.test(key)) {
      throw new Error(`Invalid key provided to SecureStore: "${key}"`);
    }
    if (storageFault.failNextWrite) {
      storageFault.failNextWrite = false;
      throw new Error("Simulated SecureStore write failure (token=secret-tok-999)");
    }
    secureMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    if (!key || !/^[A-Za-z0-9._-]+$/.test(key)) {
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
  getEasProjectId: () => "eas-proj-1",
  getSecureSessionItem: secureStoreApi.getItemAsync,
  setSecureSessionItem: secureStoreApi.setItemAsync,
  deleteSecureSessionItem: secureStoreApi.deleteItemAsync,
  getSecureStoreValue: secureStoreApi.getItemAsync,
  setSecureStoreValue: secureStoreApi.setItemAsync,
  deleteSecureStoreValue: secureStoreApi.deleteItemAsync,
  loadNotificationsModule: async () => ({
    setNotificationChannelAsync: vi.fn(async () => {}),
    getPermissionsAsync: vi.fn(async () => ({ granted: true, canAskAgain: true })),
    requestPermissionsAsync: vi.fn(async () => ({ granted: true, canAskAgain: false })),
    getExpoPushTokenAsync: vi.fn(async () => ({ data: "ExponentPushToken[mock]" })),
    AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  }),
}));
vi.mock("../../mobile/src/utils/installationId", () => ({
  getExistingInstallationId: vi.fn(async () => "install-id-1"),
  getInstallationId: vi.fn(async () => "install-id-1"),
}));
vi.mock("../../mobile/src/auth/authStorage", () => ({
  saveSession: vi.fn(async (session: { token: string; expiresAt: number; userId: string }) => {
    await secureStoreApi.setItemAsync("bulao_session_v1", JSON.stringify(session));
  }),
  getSession: vi.fn(async () => {
    const raw = await secureStoreApi.getItemAsync("bulao_session_v1");
    return raw ? JSON.parse(raw) : null;
  }),
  clearSession: vi.fn(async () => {
    await secureStoreApi.deleteItemAsync("bulao_session_v1");
  }),
  clearSessionIfMatches: vi.fn(async (expectedToken?: string | null) => {
    if (expectedToken === undefined) {
      await secureStoreApi.deleteItemAsync("bulao_session_v1");
      return true;
    }
    const raw = await secureStoreApi.getItemAsync("bulao_session_v1");
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { token?: string };
    if (parsed?.token && parsed.token !== expectedToken) return false;
    await secureStoreApi.deleteItemAsync("bulao_session_v1");
    return true;
  }),
  hasSession: vi.fn(async () => Boolean(await secureStoreApi.getItemAsync("bulao_session_v1"))),
}));

import {
  api,
  getAuthTokenChangeListenerCount,
  getInFlightRequestCount,
  setAuthExpiredHandler,
  setAuthTokenGetter,
} from "../../mobile/src/api/client";
import { uploadImage } from "../../mobile/src/api/uploadImage";
import {
  bootstrapAuth,
  completeLogin,
  markSessionFresh,
  performLogout,
  resetSessionValidationState,
} from "../../mobile/src/auth/authService";
import { clearSessionIfMatches, getSession, saveSession } from "../../mobile/src/auth/authStorage";
import { cleanupScopedAccountState } from "../../mobile/src/auth/accountCleanup";
import { createDefaultJobDraftV2 } from "@bulao/domain";
import { publishJobV2 } from "../../mobile/src/features/post-job/api/postJobApi";
import { useJobDraftStore } from "../../mobile/src/features/post-job/store/useJobDraftStore";
import { useJobsNotification } from "../../mobile/src/store/jobsNotification";
import { useLocation } from "../../mobile/src/store/location";
import {
  autoPromptAndroidPushOnLaunch,
  disableAndroidPush,
  enableAndroidPush,
  getAndroidPushEnabled,
  pushDisabledKey,
  unregisterAndroidPush,
} from "../../mobile/src/notifications/registration";
import {
  getSecurePreference,
  isValidSecureStoreKey,
  setSecurePreference,
  toSafeSecureStoreKeySegment,
} from "../../mobile/src/store/secureStorage";
import { queryKeys, queryScopeId } from "../../mobile/src/api/queryConfig";

describe("Repair 4B: Logout & Complete Account Isolation", () => {
  beforeEach(() => {
    secureMap.clear();
    storageFault.failNextRead = false;
    storageFault.failNextWrite = false;
    resetSessionValidationState();
    vi.clearAllMocks();
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.bulao.test/api/v1");
    setAuthExpiredHandler(() => {});
    setAuthTokenGetter(() => null);
    useLocation.setState({
      hydrated: true,
      activeUserId: null,
      confirmedUserId: null,
      location: null,
      locationsByUser: {},
      pendingLocation: null,
      savedLocations: [],
      isLocationSheetVisible: false,
    });
    useJobsNotification.setState({
      activeUserId: null,
      seenApplicantCounts: {},
      workerAdjustments: {},
      byUser: {},
    });
  });

  afterEach(() => {
    resetSessionValidationState();
    setAuthTokenGetter(() => null);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("normal & offline logout: clears visible/store state immediately, survives offline failure, and keeps session cleared on restart", async () => {
    const qc = new QueryClient();
    const sessionA = { token: "tok-A", expiresAt: Math.floor(Date.now() / 1000) + 86400, userId: "user-A" };
    await saveSession(sessionA);
    setAuthTokenGetter(() => sessionA.token);

    useLocation.getState().setActiveUser("user-A");
    useLocation.getState().setLocation({ area: "Madhapur", address: "Madhapur", latitude: 17.44, longitude: 78.39 });
    useLocation.getState().confirmForLaunch("user-A");
    useJobsNotification.getState().setActiveUser("user-A");
    useJobsNotification.getState().markJobSeen("job-1", 4);
    await useJobDraftStore.getState().setActiveUser("user-A");
    useJobDraftStore.getState().setCustomText({ customTitle: "User A Draft" });
    qc.setQueryData(queryKeys.me(queryScopeId("user-A", sessionA.token)), { id: "user-A", name: "User A" });

    // Simulate offline server during logout + push unregister
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Offline")));

    // Synchronous session clear & transition before network settles
    setAuthTokenGetter(() => null);
    cleanupScopedAccountState({ prevUserId: "user-A", nextUserId: null, prevToken: sessionA.token });
    await qc.cancelQueries();
    qc.clear();
    await Promise.all([unregisterAndroidPush(sessionA.token), performLogout(sessionA.token)]);

    expect(useLocation.getState().location).toBeNull();
    expect(useLocation.getState().confirmedUserId).toBeNull();
    expect(useJobsNotification.getState().seenApplicantCounts).toEqual({});
    expect(useJobDraftStore.getState().activeUserId).toBeNull();
    expect(useJobDraftStore.getState().draft.customTitle).toBeUndefined();
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    expect(await getSession()).toBeNull();

    // Restart after offline logout must NOT restore old session
    const bootAfterRestart = await bootstrapAuth();
    expect(bootAfterRestart).toEqual({ status: "unauthenticated", reason: "no_session" });
  });

  it("double-tap logout & User A delayed logout -> User B login: protects User B's cache and SecureStore session", async () => {
    const qc = new QueryClient();
    const clearSpy = vi.spyOn(qc, "clear");
    const sessionA = { token: "tok-A", expiresAt: Math.floor(Date.now() / 1000) + 86400, userId: "user-A" };
    const sessionB = { token: "tok-B", expiresAt: Math.floor(Date.now() / 1000) + 86400, userId: "user-B" };
    await saveSession(sessionA);
    setAuthTokenGetter(() => sessionA.token);
    qc.setQueryData(queryKeys.me(queryScopeId("user-A", sessionA.token)), { id: "user-A" });

    let finishLogoutA!: (r: Response) => void;
    let logoutApiCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes("/auth/logout")) {
          logoutApiCalls += 1;
          return new Promise<Response>((resolve) => {
            finishLogoutA = resolve;
          });
        }
        return Promise.resolve(Response.json({ success: true, data: { ok: true } }));
      }),
    );

    // 1. User A begins logout: cache cleared ONCE immediately, BEFORE awaiting server
    setAuthTokenGetter(() => null);
    cleanupScopedAccountState({ prevUserId: "user-A", nextUserId: null, prevToken: sessionA.token });
    await qc.cancelQueries();
    qc.clear();
    expect(clearSpy).toHaveBeenCalledTimes(1);
    const pendingLogoutA = performLogout(sessionA.token);
    const duplicateLogoutA = performLogout(sessionA.token);

    // Wait for logout POST to start (double-tap coalesces into 1 server call)
    await vi.waitFor(() => expect(typeof finishLogoutA).toBe("function"));
    expect(logoutApiCalls).toBe(1);

    // 2. User B logs in immediately BEFORE User A's delayed logout resolves!
    await saveSession(sessionB);
    markSessionFresh(sessionB, { id: "user-B", name: "User B", area: "Banjara" });
    setAuthTokenGetter(() => sessionB.token);
    cleanupScopedAccountState({ prevUserId: null, nextUserId: "user-B", prevToken: null });
    qc.setQueryData(queryKeys.me(queryScopeId("user-B", sessionB.token)), { id: "user-B", name: "User B" });

    // 3. User A's delayed logout finishes (also double-check clearSessionIfMatches directly)
    finishLogoutA(Response.json({ success: true, data: { revoked: true } }));
    await Promise.all([pendingLogoutA, duplicateLogoutA]);
    expect(logoutApiCalls).toBe(1);
    expect(await clearSessionIfMatches(sessionA.token)).toBe(false);

    // User B's session & QueryClient cache MUST remain intact!
    expect(await getSession()).toEqual(sessionB);
    expect(qc.getQueryData(queryKeys.me(queryScopeId("user-B", sessionB.token)))).toEqual({
      id: "user-B",
      name: "User B",
    });
    expect(clearSpy).toHaveBeenCalledTimes(1);
  });

  it("logout during active GET reads, photo upload, and job submission: aborts A and prevents User B mutations", async () => {
    const sessionA = { token: "tok-A", expiresAt: Math.floor(Date.now() / 1000) + 86400, userId: "user-A" };
    const sessionB = { token: "tok-B", expiresAt: Math.floor(Date.now() / 1000) + 86400, userId: "user-B" };
    setAuthTokenGetter(() => sessionA.token);

    // 1. Active GET read + active image upload under User A
    const abortedSignals: string[] = [];
    let uploadRequestStarted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/images/authorize")) {
          return Promise.resolve(
            Response.json({ success: true, data: { url: "https://cloud.test/upload", fields: { public_id: "img-a" } } }),
          );
        }
        if (url.includes("cloud.test/upload")) {
          uploadRequestStarted = true;
        }
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            abortedSignals.push(url);
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      }),
    );

    const pendingRead = api("/profiles/me");
    const pendingUpload = uploadImage(
      { uri: "file:///a.jpg", width: 800, height: 800, mimeType: "image/jpeg", fileSize: 1024 } as any,
      "profile",
      { expectedUserId: "user-A" },
    );

    await vi.waitFor(() => {
      expect(getInFlightRequestCount()).toBe(1);
      expect(uploadRequestStarted).toBe(true);
    });
    expect(getAuthTokenChangeListenerCount()).toBe(1);

    // User A logs out immediately mid-GET and mid-upload
    setAuthTokenGetter(() => null);

    await expect(pendingRead).rejects.toThrow();
    await expect(pendingUpload).rejects.toThrow(/Request was cancelled/i);
    expect(abortedSignals.some((u) => u.includes("/profiles/me"))).toBe(true);
    expect(abortedSignals.some((u) => u.includes("cloud.test/upload"))).toBe(true);
    expect(getInFlightRequestCount()).toBe(0);
    expect(getAuthTokenChangeListenerCount()).toBe(0);

    // 2. Logout during job submission must NOT clear User B's saved draft or state
    await useJobDraftStore.getState().setActiveUser("user-A");
    useJobDraftStore.getState().setSubcategory("school-tuition");
    useJobDraftStore.getState().setCustomText({ customTitle: "Draft A" });
    await useJobDraftStore.getState().saveDraftNow();

    setAuthTokenGetter(() => sessionA.token);
    let resolvePublishA!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => { resolvePublishA = resolve; })),
    );

    const draftA = useJobDraftStore.getState().draft;
    const subKeyA = useJobDraftStore.getState().submissionKey;
    const publishPromiseA = publishJobV2(draftA, subKeyA, sessionA.token);
    await vi.waitFor(() => expect(typeof resolvePublishA).toBe("function"));

    // User A logs out & User B logs in with User B's own draft while publishA is still in-flight!
    setAuthTokenGetter(() => sessionB.token);
    await useJobDraftStore.getState().setActiveUser("user-B");
    useJobDraftStore.getState().setSubcategory("school-tuition");
    useJobDraftStore.getState().setCustomText({ customTitle: "Draft B Must Survive" });
    await useJobDraftStore.getState().saveDraftNow();

    resolvePublishA(Response.json({ success: true, data: { id: "job-a", status: "OPEN", moderationStatus: "approved", schemaVersion: 2 } }));
    await publishPromiseA;

    // Attempting to clearSavedDraft scoped to user-A must leave user-B's active draft & hasUnsavedChanges untouched
    await useJobDraftStore.getState().clearSavedDraft("user-A");
    expect(useJobDraftStore.getState().activeUserId).toBe("user-B");
    expect(useJobDraftStore.getState().draft.customTitle).toBe("Draft B Must Survive");
    expect(useJobDraftStore.getState().hasUnsavedChanges).toBe(true);
    // And user-A's persisted draft was cleaned only for user-A key
    expect(secureMap.has("bulao_post_job_v2_draft_user-B")).toBe(true);
  });

  it("isolates push notification preferences with Expo-valid SecureStore keys, preserves opt-outs across restart, surfaces storage failures, and unregisters push before revoking token", async () => {
    // 1. Key validation & collision freedom across problematic IDs (including ':')
    const keys = [
      pushDisabledKey("user-a"),
      pushDisabledKey("user:a"),
      pushDisabledKey("user.a"),
      pushDisabledKey("user_a"),
    ];
    expect(keys[0]).toBe("bulao-push-disabled.user-a");
    for (const k of keys) {
      assertExpoSecureStoreKey(k);
      expect(isValidSecureStoreKey(k)).toBe(true);
    }
    expect(new Set(keys).size).toBe(4);
    expect(toSafeSecureStoreKeySegment("user:a")).not.toContain(":");
    await expect(setSecurePreference("bulao-push-disabled:user-a", "true")).rejects.toThrow(/Invalid secure storage key/i);

    // 2. Track exact server order: push unregister MUST complete while bearer token is still valid (before /auth/logout revokes it)
    const callSequence: string[] = [];
    let tokenRevokedOnServer = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/notifications/devices/unregister")) {
          callSequence.push("unregister");
          if (tokenRevokedOnServer) {
            return Response.json({ success: false, error: { code: "AUTH_REQUIRED" } }, { status: 401 });
          }
          return Response.json({ success: true, data: { unregistered: true } });
        }
        if (url.includes("/auth/logout")) {
          callSequence.push("logout");
          tokenRevokedOnServer = true;
          return Response.json({ success: true, data: { revoked: true } });
        }
        return Response.json({ success: true, data: { registered: true } });
      }),
    );

    // 3. User A disables notifications -> survives simulated app restart -> User B stays enabled -> User A signs back in & still disabled
    await enableAndroidPush("user-a");
    await disableAndroidPush("user-a");
    expect(secureMap.get("bulao-push-disabled.user-a")).toBe("true");
    // Simulate restart (clear runtime state only, keep persisted SecureStore map)
    resetSessionValidationState();
    expect(await getAndroidPushEnabled("user-a")).toBe(false);
    expect(await getAndroidPushEnabled("user-b")).toBe(true);
    expect(await getAndroidPushEnabled("user-a")).toBe(false);

    // 4a & 4b. Legacy global opt-out using REAL completeLogin -> registration sequence (even with zero User A location/notification history):
    // 1. User A disables notifications (legacy "bulao-push-disabled" = "true") and logs out.
    // 2. App upgrades -> User B signs in via completeLogin (saving User B session BEFORE push check runs).
    // 3. Conservative fallback keeps opt-out without assigning User B's personal key or deleting global flag.
    // 4. User B explicitly enables push -> User B stays enabled, global flag stays intact.
    // 5. User B logs out & User A signs back in -> User A retains opt-out and is NEVER silently enabled.
    const sharedUserA = "550e8400-e29b-41d4-a716-44665544000a";
    const sharedUserB = "550e8400-e29b-41d4-a716-44665544000b";
    secureMap.clear();
    secureMap.set("bulao-push-disabled", "true");

    // Step 3: User B signs in via real completeLogin (saves sessionB to bulao_session_v1 BEFORE notification check runs)
    const testFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/auth/verify-widget-otp")) {
        const bodyText = typeof init?.body === "string" ? init.body : "";
        const id = bodyText.includes("proof-user-B") ? sharedUserB : sharedUserA;
        return Response.json({
          success: true,
          data: {
            token: `tok-${id}`,
            expiresAt: Math.floor(Date.now() / 1000) + 86400,
            user: { id, name: "Member", area: "Madhapur" },
            isNewUser: false,
          },
        });
      }
      if (url.includes("/notifications/devices/unregister")) {
        callSequence.push("unregister");
        if (tokenRevokedOnServer) {
          return Response.json({ success: false, error: { code: "AUTH_REQUIRED" } }, { status: 401 });
        }
        return Response.json({ success: true, data: { unregistered: true } });
      }
      if (url.includes("/auth/logout")) {
        callSequence.push("logout");
        tokenRevokedOnServer = true;
        return Response.json({ success: true, data: { revoked: true } });
      }
      return Response.json({ success: true, data: { registered: true } });
    });
    vi.stubGlobal("fetch", testFetch);

    await completeLogin("+919800000002", "proof-user-B");
    expect((await getSession())?.userId).toBe(sharedUserB);
    // Conservative fallback: User B is not wrongly mutated into bulao-push-disabled.user-b, and global key is NOT deleted
    expect(await getAndroidPushEnabled(sharedUserB)).toBe(false);
    expect(await autoPromptAndroidPushOnLaunch(sharedUserB)).toEqual({ status: "denied" });
    expect(secureMap.has(`bulao-push-disabled.${sharedUserB}`)).toBe(false);
    expect(secureMap.get("bulao-push-disabled")).toBe("true");

    // Step 4: User B explicitly enables push -> writes ONLY User B's scoped key ("false"); legacy key survives for User A
    expect(await enableAndroidPush(sharedUserB)).toEqual({ status: "enabled" });
    expect(secureMap.get(`bulao-push-disabled.${sharedUserB}`)).toBe("false");
    expect(secureMap.get("bulao-push-disabled")).toBe("true");
    expect(await getAndroidPushEnabled(sharedUserB)).toBe(true);

    // Step 5: User B logs out -> User A signs back in -> User A still opted out (NEVER silently enabled!)
    await performLogout(`tok-${sharedUserB}`);
    await completeLogin("+919800000001", "proof-user-A");
    expect((await getSession())?.userId).toBe(sharedUserA);
    expect(await getAndroidPushEnabled(sharedUserA)).toBe(false);
    expect(await autoPromptAndroidPushOnLaunch(sharedUserA)).toEqual({ status: "denied" });
    expect(await getAndroidPushEnabled(sharedUserB)).toBe(true);

    // 4c. Backward compatibility: backend RFC 4122 UUIDs map verbatim with zero encoding change
    expect(toSafeSecureStoreKeySegment(sharedUserA)).toBe(sharedUserA);
    expect(pushDisabledKey(sharedUserA)).toBe(`bulao-push-disabled.${sharedUserA}`);
    secureMap.set(
      `bulao_post_job_v2_draft_${sharedUserA}`,
      JSON.stringify({
        version: 2,
        savedAt: Date.now(),
        stage: 2,
        selectedSubcategoryId: "school-tuition",
        submissionKey: "sub-legacy-uuid",
        draft: {
          ...createDefaultJobDraftV2({ subcategoryId: "school-tuition", language: "en" }),
          customTitle: "Legacy UUID Draft",
        },
      }),
    );
    await useJobDraftStore.getState().setActiveUser(sharedUserA);
    expect(useJobDraftStore.getState().draft.customTitle).toBe("Legacy UUID Draft");
    await useJobDraftStore.getState().setActiveUser(null);

    // 5. Simulated SecureStore write/read failures NEVER silently succeed or expose sensitive data
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    storageFault.failNextWrite = true;
    await expect(disableAndroidPush("user-c")).rejects.toThrow("Unable to save preference securely.");
    expect(secureMap.has("bulao-push-disabled.user-c")).toBe(false);

    storageFault.failNextWrite = true;
    expect(await enableAndroidPush("user-c")).toEqual({ status: "failed" });

    storageFault.failNextRead = true;
    expect(await getAndroidPushEnabled("user-a")).toBe(false);
    storageFault.failNextRead = true;
    expect(await autoPromptAndroidPushOnLaunch("user-a")).toEqual({ status: "failed" });

    for (const call of warnSpy.mock.calls) {
      expect(call.join(" ")).not.toContain("secret-tok-999");
    }
    await expect(getSecurePreference("bulao-push-disabled:invalid")).rejects.toThrow(/Invalid secure storage key/i);
    warnSpy.mockRestore();

    // 6. Verify push unregistration precedes bearer token revocation during performLogout
    callSequence.length = 0;
    const tokLogout = "tok-order-1";
    await saveSession({ token: tokLogout, expiresAt: Math.floor(Date.now() / 1000) + 86400, userId: "user-a" });
    setAuthTokenGetter(() => tokLogout);
    await performLogout(tokLogout, {
      beforeServerRevoke: () => unregisterAndroidPush(tokLogout),
    });
    expect(callSequence).toEqual(["unregister", "logout"]);

    // 7. 20 rapid account switches + cleanup verification
    for (let i = 0; i < 20; i++) {
      const prev = i === 0 ? null : `user-${(i - 1) % 3}`;
      const next = `user-${i % 3}`;
      const token = `tok-${next}`;
      setAuthTokenGetter(() => token);
      cleanupScopedAccountState({ prevUserId: prev, nextUserId: next, prevToken: prev ? `tok-${prev}` : null });
      useLocation.getState().setLocation({ area: `Area ${next}`, address: `Area ${next}`, latitude: 17.4 + i * 0.001, longitude: 78.3 });
    }
    setAuthTokenGetter(() => null);
    cleanupScopedAccountState({ prevUserId: "user-1", nextUserId: null, prevToken: "tok-user-1" });

    expect(getAuthTokenChangeListenerCount()).toBe(0);
    expect(getInFlightRequestCount()).toBe(0);
    expect(useLocation.getState().location).toBeNull();
    expect(useJobsNotification.getState().activeUserId).toBeNull();
    expect(useJobDraftStore.getState().activeUserId).toBeNull();
    for (const storedKey of secureMap.keys()) {
      assertExpoSecureStoreKey(storedKey);
    }
  });
});
