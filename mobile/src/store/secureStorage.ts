import type { StateStorage } from "zustand/middleware";
import {
  deleteSecureStoreValue,
  getSecureStoreValue,
  isWebPlatform,
  setSecureStoreValue,
} from "./platform";
import { isValidSecureStoreKey } from "./secureStorageKey";

export { isValidSecureStoreKey, toSafeSecureStoreKeySegment } from "./secureStorageKey";

function assertValidKey(key: string): void {
  if (!isValidSecureStoreKey(key)) {
    throw new Error("Invalid secure storage key format.");
  }
}

function logSanitizedStorageError(op: string, key: string, error: unknown): void {
  const errName = error instanceof Error ? error.name : "StorageError";
  console.warn(`[secureStorage] ${op} failed (${errName}) for key prefix "${key.slice(0, 24)}"`);
}

/**
 * Zustand StateStorage adapter (resilient on read/write so storage hiccups
 * never crash state rehydration while still validating SecureStore keys).
 */
export const secureStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (isWebPlatform() || !isValidSecureStoreKey(name)) return null;
    try {
      return await getSecureStoreValue(name);
    } catch (error) {
      logSanitizedStorageError("getItem", name, error);
      return null;
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (isWebPlatform()) return;
    if (!isValidSecureStoreKey(name)) {
      logSanitizedStorageError("setItem(invalidKey)", name, null);
      return;
    }
    try {
      await setSecureStoreValue(name, value);
    } catch (error) {
      logSanitizedStorageError("setItem", name, error);
    }
  },
  removeItem: async (name: string): Promise<void> => {
    if (isWebPlatform() || !isValidSecureStoreKey(name)) return;
    try {
      await deleteSecureStoreValue(name);
    } catch (error) {
      logSanitizedStorageError("removeItem", name, error);
    }
  },
};

/**
 * Reads an explicit preference from SecureStore. Rejects invalid keys or
 * native storage errors without exposing stored values in error messages.
 */
export async function getSecurePreference(key: string): Promise<string | null> {
  assertValidKey(key);
  if (isWebPlatform()) return null;
  try {
    return await getSecureStoreValue(key);
  } catch (error) {
    logSanitizedStorageError("getPreference", key, error);
    throw new Error("Unable to read stored preference.");
  }
}

/**
 * Persists an explicit preference to SecureStore. Propagates write failures
 * instead of silently succeeding so callers never report false saves.
 */
export async function setSecurePreference(key: string, value: string): Promise<void> {
  assertValidKey(key);
  if (isWebPlatform()) return;
  try {
    await setSecureStoreValue(key, value);
  } catch (error) {
    logSanitizedStorageError("setPreference", key, error);
    throw new Error("Unable to save preference securely.");
  }
}

/**
 * Deletes an explicit preference key from SecureStore cleanly.
 */
export async function deleteSecurePreference(key: string): Promise<void> {
  assertValidKey(key);
  if (isWebPlatform()) return;
  try {
    await deleteSecureStoreValue(key);
  } catch (error) {
    logSanitizedStorageError("deletePreference", key, error);
    throw new Error("Unable to remove stored preference.");
  }
}
