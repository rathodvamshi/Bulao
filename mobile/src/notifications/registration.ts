import { api } from "../api/client";
import { apiBaseUrl } from "../api/config";
import { fetchWithTimeout } from "../api/network";
import { getExistingInstallationId, getInstallationId } from "../utils/installationId";
import {
  deleteSecurePreference,
  getSecurePreference,
  setSecurePreference,
} from "../store/secureStorage";
import { toSafeSecureStoreKeySegment } from "../store/secureStorageKey";
import {
  getAppOwnership,
  getEasProjectId,
  isAndroidPlatform,
  isPhysicalDevice,
  loadNotificationsModule,
} from "../store/platform";

const PUSH_DISABLED_KEY_PREFIX = "bulao-push-disabled";
const PUSH_PROMPTED_KEY_PREFIX = "bulao-push-prompted";
const PUSH_SYNCED_STATE_KEY = "bulao.push.synced.v1";
const PUSH_NOT_REGISTERED_COOLDOWN_KEY = "bulao.push.notreg-cooldown.v1";
const PUSH_PERMISSION_REVOKED_KEY = "bulao.push.perm-revoked.v1";
const NOT_REGISTERED_COOLDOWN_MS = 24 * 60 * 60 * 1000;

type SyncedPushState = {
  userId: string;
  installationId: string;
  token: string;
};

type NotRegisteredCooldown = {
  token: string;
  at: number;
};

let channelsConfigured = false;
let channelConfigPromise: Promise<void> | null = null;
let verifiedServerSyncKey: string | null = null;
const attemptedRecoveryThisLaunch = new Set<string>();
const inFlightSyncs = new Map<string, Promise<void>>();
const inFlightPrompts = new Map<string, Promise<PushEnableResult>>();

export function pushDisabledKey(userId?: string | null): string {
  return userId
    ? `${PUSH_DISABLED_KEY_PREFIX}.${toSafeSecureStoreKeySegment(userId)}`
    : PUSH_DISABLED_KEY_PREFIX;
}

export function pushPromptedKey(userId: string): string {
  return `${PUSH_PROMPTED_KEY_PREFIX}.${toSafeSecureStoreKeySegment(userId)}`;
}

export function resetPushRegistrationRuntimeState(): void {
  channelsConfigured = false;
  channelConfigPromise = null;
  verifiedServerSyncKey = null;
  attemptedRecoveryThisLaunch.clear();
  inFlightSyncs.clear();
  inFlightPrompts.clear();
}

async function readSyncedPushState(): Promise<SyncedPushState | null> {
  try {
    const raw = await getSecurePreference(PUSH_SYNCED_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncedPushState> | null;
    if (
      parsed &&
      typeof parsed.userId === "string" &&
      parsed.userId.length > 0 &&
      typeof parsed.installationId === "string" &&
      parsed.installationId.length > 0 &&
      typeof parsed.token === "string" &&
      parsed.token.length > 0
    ) {
      return {
        userId: parsed.userId,
        installationId: parsed.installationId,
        token: parsed.token,
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function writeSyncedPushState(state: SyncedPushState): Promise<void> {
  await setSecurePreference(PUSH_SYNCED_STATE_KEY, JSON.stringify(state)).catch(() => {});
}

async function clearSyncedPushState(): Promise<void> {
  verifiedServerSyncKey = null;
  await deleteSecurePreference(PUSH_SYNCED_STATE_KEY).catch(() => {});
}

async function readNotRegisteredCooldown(): Promise<NotRegisteredCooldown | null> {
  try {
    const raw = await getSecurePreference(PUSH_NOT_REGISTERED_COOLDOWN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NotRegisteredCooldown> | null;
    if (parsed && typeof parsed.token === "string" && parsed.token.length > 0 && typeof parsed.at === "number" && Number.isFinite(parsed.at)) {
      return { token: parsed.token, at: parsed.at };
    }
    return null;
  } catch {
    return null;
  }
}

async function writeNotRegisteredCooldown(token: string): Promise<void> {
  await setSecurePreference(
    PUSH_NOT_REGISTERED_COOLDOWN_KEY,
    JSON.stringify({ token, at: Date.now() }),
  ).catch(() => {});
}

async function clearNotRegisteredCooldown(): Promise<void> {
  await deleteSecurePreference(PUSH_NOT_REGISTERED_COOLDOWN_KEY).catch(() => {});
}

async function markPermissionRevoked(): Promise<void> {
  verifiedServerSyncKey = null;
  await setSecurePreference(PUSH_PERMISSION_REVOKED_KEY, "true").catch(() => {});
}

async function readAndConsumePermissionRestored(): Promise<boolean> {
  try {
    const val = await getSecurePreference(PUSH_PERMISSION_REVOKED_KEY);
    if (val === "true") {
      await deleteSecurePreference(PUSH_PERMISSION_REVOKED_KEY).catch(() => {});
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function clearPermissionRevoked(): Promise<void> {
  await deleteSecurePreference(PUSH_PERMISSION_REVOKED_KEY).catch(() => {});
}

type ServerRegistrationStatus = "active" | "missing" | "invalid_token" | "unknown";

async function checkServerRegistrationStatus(
  installationId: string,
  token: string,
): Promise<ServerRegistrationStatus> {
  try {
    // Send installationId and push token strictly in authenticated JSON body (never in URLs).
    const res = await api<{
      registered?: boolean;
      active?: boolean;
      tokenMatches?: boolean;
      invalidToken?: boolean;
      reason?: string;
    }>("/notifications/devices/status", {
      installationId,
      token,
    });
    if (res?.invalidToken === true || res?.reason === "DEVICE_NOT_REGISTERED") {
      return "invalid_token";
    }
    if (res && typeof res.registered === "boolean") {
      if (res.registered === true && res.active === true && res.tokenMatches !== false) {
        return "active";
      }
      return "missing";
    }
    return "unknown";
  } catch {
    // Graceful degradation on 404 (older server) or transient network outages
    return "unknown";
  }
}

async function readAndMigratePushDisabled(userId?: string | null): Promise<boolean> {
  const key = pushDisabledKey(userId);
  const current = await getSecurePreference(key);
  if (current !== null) {
    return current === "true";
  }
  if (!userId) {
    return false;
  }

  // Conservative fallback: when an unattributed pre-upgrade global opt-out exists,
  // never assign/write it onto an account or delete it on read. Respect opt-out
  // until each account saves its own explicit scoped preference.
  const legacy = await getSecurePreference(PUSH_DISABLED_KEY_PREFIX);
  if (legacy === "true") {
    return true;
  }
  if (legacy === "false") {
    await deleteSecurePreference(PUSH_DISABLED_KEY_PREFIX).catch(() => {});
  }
  return false;
}

async function pushDisabled(userId?: string | null): Promise<boolean> {
  return readAndMigratePushDisabled(userId);
}

export type PushEnableResult =
  | { status: "enabled" }
  | { status: "denied" }
  | { status: "expo_go" }
  | { status: "unsupported" }
  | { status: "not_configured" }
  | { status: "failed" };

function projectId() {
  return (
    getEasProjectId() ||
    "a50c7b67-2355-4fc9-bc4b-0e4eb8b948ac"
  );
}

export function isExpoGo() {
  return isAndroidPlatform() && getAppOwnership() === "expo";
}

async function submitAndroidInstallationRegistration(token: string): Promise<{
  id: string;
  registered: boolean;
  invalidToken: boolean;
}> {
  const id = await getInstallationId();
  const res = await api<{
    registered?: boolean;
    active?: boolean;
    invalidToken?: boolean;
    reason?: string;
  }>("/notifications/devices/register", {
    installationId: id,
    token,
    platform: "android",
  });
  const invalidToken = res?.invalidToken === true || res?.reason === "DEVICE_NOT_REGISTERED";
  const registered = !invalidToken && res?.registered !== false && res?.active !== false;
  return { id, registered, invalidToken };
}

export async function registerCurrentAndroidInstallation(token: string) {
  const result = await submitAndroidInstallationRegistration(token);
  return result.id;
}

async function configureAndroidChannel(Notifications: typeof import("expo-notifications")) {
  if (channelsConfigured) return;
  if (channelConfigPromise) return channelConfigPromise;

  channelConfigPromise = (async () => {
    await Notifications.setNotificationChannelAsync("updates", {
      name: "Work updates",
      description: "General job, service, and completion updates",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
    });
    await Notifications.setNotificationChannelAsync("requests", {
      name: "New requests and applications",
      description: "New applications, service requests, and actions needing a response",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: "#075B43",
    });
    channelsConfigured = true;
  })().finally(() => {
    channelConfigPromise = null;
  });

  return channelConfigPromise;
}

export type PushSyncOptions = {
  tokenOverride?: string;
  force?: boolean;
  fromTokenListener?: boolean;
  isStillActive?: () => boolean;
};

async function syncTokenIfNeeded(
  userId: string,
  token: string,
  options?: Pick<PushSyncOptions, "force" | "isStillActive">,
): Promise<boolean> {
  if (!userId || (options?.isStillActive && !options.isStillActive())) {
    return false;
  }
  const cooldown = await readNotRegisteredCooldown();
  if (cooldown) {
    if (cooldown.token !== token || options?.force || Date.now() - cooldown.at >= NOT_REGISTERED_COOLDOWN_MS) {
      await clearNotRegisteredCooldown();
    } else {
      return false;
    }
  }

  const id = await getInstallationId();
  if (options?.isStillActive && !options.isStillActive()) {
    return false;
  }
  const syncFingerprint = `${userId}:${id}:${token}`;
  if (!options?.force) {
    const synced = await readSyncedPushState();
    if (synced && synced.userId === userId && synced.installationId === id && synced.token === token) {
      if (verifiedServerSyncKey === syncFingerprint || attemptedRecoveryThisLaunch.has(syncFingerprint)) {
        return false;
      }
      // Once per runtime launch, verify the server still has this registration active
      // so deactivated/deleted server records recover automatically without foreground spam.
      const serverStatus = await checkServerRegistrationStatus(id, token);
      if (options?.isStillActive && !options.isStillActive()) {
        return false;
      }
      if (serverStatus === "active") {
        verifiedServerSyncKey = syncFingerprint;
        return false;
      }
      if (serverStatus === "unknown") {
        return false;
      }
      if (serverStatus === "invalid_token") {
        await writeNotRegisteredCooldown(token);
        await clearSyncedPushState();
        return false;
      }
      attemptedRecoveryThisLaunch.add(syncFingerprint);
      await clearSyncedPushState();
    } else if (attemptedRecoveryThisLaunch.has(syncFingerprint)) {
      return false;
    }
  }
  if (options?.isStillActive && !options.isStillActive()) {
    return false;
  }
  attemptedRecoveryThisLaunch.add(syncFingerprint);
  const reg = await submitAndroidInstallationRegistration(token);
  if (options?.isStillActive && !options.isStillActive()) {
    return false;
  }
  if (reg.invalidToken) {
    await writeNotRegisteredCooldown(token);
    await clearSyncedPushState();
    return false;
  }
  if (!reg.registered) {
    await clearSyncedPushState();
    return false;
  }
  await clearNotRegisteredCooldown();
  verifiedServerSyncKey = syncFingerprint;
  await writeSyncedPushState({ userId, installationId: reg.id, token });
  return true;
}

export async function enableAndroidPush(userId?: string | null): Promise<PushEnableResult> {
  if (!userId) return { status: "failed" };
  if (isExpoGo()) return { status: "expo_go" };
  if (!isAndroidPlatform() || !isPhysicalDevice()) return { status: "unsupported" };
  const easProjectId = projectId();
  if (!easProjectId) return { status: "not_configured" };
  try {
    const Notifications = await loadNotificationsModule();
    await configureAndroidChannel(Notifications);
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) {
      await markPermissionRevoked();
      return { status: "denied" };
    }
    await clearPermissionRevoked();
    await clearNotRegisteredCooldown();
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: easProjectId })).data;
    const reg = await submitAndroidInstallationRegistration(token);
    if (!reg.registered || reg.invalidToken) {
      await clearSyncedPushState();
      return { status: "failed" };
    }
    // Propagate SecureStore preference write failures cleanly before marking synced
    await setSecurePreference(pushDisabledKey(userId), "false");
    verifiedServerSyncKey = `${userId}:${reg.id}:${token}`;
    await writeSyncedPushState({ userId, installationId: reg.id, token });
    return { status: "enabled" };
  } catch (error) {
    console.warn("Push registration could not be completed.", error instanceof Error ? error.name : "unknown");
    return { status: "failed" };
  }
}

export async function autoPromptAndroidPushOnLaunch(
  userId?: string | null,
  options?: Pick<PushSyncOptions, "isStillActive">,
): Promise<PushEnableResult> {
  if (!userId) return { status: "denied" };
  const existingPrompt = inFlightPrompts.get(userId);
  if (existingPrompt) return existingPrompt;

  const task = (async (): Promise<PushEnableResult> => {
    try {
      if (options?.isStillActive && !options.isStillActive()) return { status: "failed" };
      if (await pushDisabled(userId)) return { status: "denied" };
      if (isExpoGo()) return { status: "expo_go" };
      if (!isAndroidPlatform() || !isPhysicalDevice()) return { status: "unsupported" };
      const easProjectId = projectId();
      if (!easProjectId) return { status: "not_configured" };

      const Notifications = await loadNotificationsModule();
      await configureAndroidChannel(Notifications);
      let permission = await Notifications.getPermissionsAsync();
      if (permission.granted) {
        await syncGrantedAndroidPush(userId, { isStillActive: options?.isStillActive });
        return { status: "enabled" };
      }

      const alreadyPrompted = await getSecurePreference(pushPromptedKey(userId)).catch(() => null);
      if (alreadyPrompted === "true") {
        await markPermissionRevoked();
        return { status: "denied" };
      }

      if (permission.canAskAgain) {
        await setSecurePreference(pushPromptedKey(userId), "true").catch(() => {});
        permission = await Notifications.requestPermissionsAsync();
      }
      if (options?.isStillActive && !options.isStillActive()) {
        return { status: "failed" };
      }
      if (permission.granted) {
        await clearPermissionRevoked();
        await clearNotRegisteredCooldown();
        const token = (await Notifications.getExpoPushTokenAsync({ projectId: easProjectId })).data;
        await syncTokenIfNeeded(userId, token, { isStillActive: options?.isStillActive, force: true }).catch(() => {});
        return { status: "enabled" };
      }
      await markPermissionRevoked();
      return { status: "denied" };
    } catch (error) {
      console.warn("Auto push prompt on launch failed:", error instanceof Error ? error.name : "unknown");
      return { status: "failed" };
    } finally {
      inFlightPrompts.delete(userId);
    }
  })();

  inFlightPrompts.set(userId, task);
  return task;
}

export async function syncGrantedAndroidPush(
  userId?: string | null,
  options?: PushSyncOptions,
): Promise<void> {
  if (!userId) return;
  const dedupeKey = `${userId}:${options?.tokenOverride ?? ""}:${options?.force ? "1" : "0"}:${options?.fromTokenListener ? "1" : "0"}`;
  const existingSync = inFlightSyncs.get(dedupeKey);
  if (existingSync) return existingSync;

  const task = (async () => {
    try {
      if (options?.isStillActive && !options.isStillActive()) return;
      if ((await pushDisabled(userId)) || isExpoGo() || !isAndroidPlatform() || !isPhysicalDevice() || !projectId()) return;
      const Notifications = await loadNotificationsModule();
      const permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) {
        await markPermissionRevoked();
        return;
      }

      const permissionRestored = await readAndConsumePermissionRestored();
      if (permissionRestored) {
        await clearNotRegisteredCooldown();
        verifiedServerSyncKey = null;
        attemptedRecoveryThisLaunch.clear();
      } else if (!options?.force && !options?.tokenOverride && !options?.fromTokenListener) {
        const id = await getInstallationId();
        const synced = await readSyncedPushState();
        if (synced && synced.userId === userId && synced.installationId === id) {
          const fp = `${userId}:${id}:${synced.token}`;
          if (verifiedServerSyncKey === fp || attemptedRecoveryThisLaunch.has(fp)) {
            return;
          }
        }
        const cooldown = await readNotRegisteredCooldown();
        if (cooldown && Date.now() - cooldown.at < NOT_REGISTERED_COOLDOWN_MS) {
          return;
        }
      }

      await configureAndroidChannel(Notifications);
      const token =
        options?.tokenOverride ||
        (await Notifications.getExpoPushTokenAsync({ projectId: projectId() })).data;
      if (!token) return;
      await syncTokenIfNeeded(userId, token, {
        ...options,
        force: Boolean(options?.force || permissionRestored),
      });
    } catch (error) {
      // Registration is retried on the next foreground/token refresh. Never block app startup.
      console.warn("Push registration sync failed.", error instanceof Error ? error.name : "unknown");
    } finally {
      inFlightSyncs.delete(dedupeKey);
    }
  })();

  inFlightSyncs.set(dedupeKey, task);
  return task;
}

export async function getAndroidPushEnabled(userId?: string | null) {
  if (!isAndroidPlatform() || !isPhysicalDevice() || isExpoGo()) return false;
  try {
    const Notifications = await loadNotificationsModule();
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      await markPermissionRevoked();
      return false;
    }
    return !(await pushDisabled(userId));
  } catch {
    return false;
  }
}

export async function disableAndroidPush(userId?: string | null) {
  // Persist the opt-out before server unregister fails/succeeds, and throw if SecureStore rejects
  await setSecurePreference(pushDisabledKey(userId), "true");
  await clearSyncedPushState();
  const id = await getExistingInstallationId();
  if (id) await api("/notifications/devices/unregister", { installationId: id });
}

export async function unregisterAndroidPush(sessionToken: string | null) {
  await clearSyncedPushState();
  if (!sessionToken) return;
  try {
    const id = await getExistingInstallationId();
    if (id) {
      await fetchWithTimeout(`${apiBaseUrl()}/notifications/devices/unregister`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
        body: JSON.stringify({ installationId: id }),
      }, 10000);
    }
  } catch {
    // Logout must complete even when offline. The server still sends privacy-safe copy.
  }
}

export function attachPushRegistrationLifecycle(params: {
  userId: string;
  subscribeAppState: (listener: (state: string) => void) => { remove: () => void };
  subscribePushToken: (listener: (tokenData: { data?: string }) => void) => { remove: () => void };
  syncPush: (opts?: PushSyncOptions) => Promise<void>;
}) {
  let active = true;
  const isStillActive = () => active;

  const appStateSub = params.subscribeAppState((state) => {
    if (!active || state !== "active") return;
    void params.syncPush({ isStillActive });
  });

  const tokenSub = params.subscribePushToken((tokenData) => {
    if (!active) return;
    const raw = typeof tokenData?.data === "string" ? tokenData.data.trim() : "";
    // Only use push listener token directly if it is already an ExpoPushToken;
    // raw native FCM tokens must be resolved through getExpoPushTokenAsync().
    const expoTokenOverride = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(raw)
      ? raw
      : undefined;
    void params.syncPush({
      tokenOverride: expoTokenOverride,
      fromTokenListener: true,
      isStillActive,
    });
  });

  void params.syncPush({ isStillActive });

  return () => {
    active = false;
    appStateSub.remove();
    tokenSub.remove();
  };
}
