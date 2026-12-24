import { NativeModules, Platform } from "react-native";

type PhoneNumberHintNativeModule = {
  requestPhoneNumber: () => Promise<string | null>;
};

function getNativeModule(): PhoneNumberHintNativeModule | null {
  if (Platform.OS !== "android") return null;
  const mod = (NativeModules as { PhoneNumberHint?: PhoneNumberHintNativeModule })
    .PhoneNumberHint;
  if (!mod || typeof mod.requestPhoneNumber !== "function") return null;
  return mod;
}

/**
 * Normalizes a raw phone number (e.g. "+91 63018-16244", "916301816244", "06301816244")
 * into a 10-digit Indian mobile number compatible with Bulao's "+91" input field.
 * Returns "" if the value is not a valid Indian mobile number.
 */
export function normalizeIndianMobileNumber(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("910")) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : "";
}

export function isPhoneNumberHintAvailable(): boolean {
  return getNativeModule() !== null;
}

/**
 * Prompts Android's Google Phone Number Hint bottom sheet (no phone/SMS permissions).
 * Returns the selected 10-digit Indian mobile number, or null if unavailable,
 * cancelled, or not a valid Indian mobile number.
 */
export async function requestPhoneNumberHint(): Promise<string | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  try {
    const raw = await mod.requestPhoneNumber();
    if (!raw || typeof raw !== "string") return null;
    const normalized = normalizeIndianMobileNumber(raw);
    return normalized || null;
  } catch {
    return null;
  }
}
