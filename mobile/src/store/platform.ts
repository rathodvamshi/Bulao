import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Device from "expo-device";
import Constants from "expo-constants";

export function isWebPlatform(): boolean {
  return Platform.OS === "web";
}

export function isAndroidPlatform(): boolean {
  return Platform.OS === "android";
}

export function isPhysicalDevice(): boolean {
  return Boolean(Device.isDevice);
}

export function getAppOwnership(): string | null {
  return Constants.appOwnership ?? null;
}

export function getEasProjectId(): string | undefined {
  return (
    Constants.easConfig?.projectId ||
    Constants.expoConfig?.extra?.eas?.projectId ||
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    undefined
  );
}

export async function getSecureSessionItem(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

export async function setSecureSessionItem(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function deleteSecureSessionItem(key: string): Promise<void> {
  await SecureStore.deleteItemAsync(key);
}

export async function getSecureStoreValue(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

export async function setSecureStoreValue(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(key, value);
}

export async function deleteSecureStoreValue(key: string): Promise<void> {
  await SecureStore.deleteItemAsync(key);
}

export async function loadNotificationsModule(): Promise<typeof import("expo-notifications")> {
  return import("expo-notifications");
}
