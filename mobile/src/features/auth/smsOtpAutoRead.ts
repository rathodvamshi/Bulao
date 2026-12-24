import { NativeModules, Platform } from "react-native";

type SmsOtpRetrieverNativeModule = {
  startSmsUserConsent: () => Promise<string | null>;
  startSmsRetriever: () => Promise<string | null>;
  stopListening: () => void;
  getAppSignatureHash: () => Promise<string | null>;
};

function getNativeModule(): SmsOtpRetrieverNativeModule | null {
  if (Platform.OS !== "android") return null;
  const mod = (NativeModules as { SmsOtpRetriever?: SmsOtpRetrieverNativeModule })
    .SmsOtpRetriever;
  if (!mod || typeof mod.startSmsUserConsent !== "function") return null;
  return mod;
}

/**
 * Extracts a numeric OTP of exact length from an SMS body.
 * Prefers digits near OTP/code/verification keywords before falling back to any standalone match.
 */
export function extractOtpFromSms(message: string, length: number): string | null {
  if (!message || length < 4 || length > 8) return null;

  const contextual = new RegExp(
    `(?:otp|code|verification|verify|pin|bulao)[^0-9]{0,24}(\\d{${length}})(?!\\d)`,
    "i",
  );
  const contextualMatch = message.match(contextual);
  if (contextualMatch?.[1]) return contextualMatch[1];

  const standalone = new RegExp(`(?<!\\d)(\\d{${length}})(?!\\d)`);
  const standaloneMatch = message.match(standalone);
  return standaloneMatch?.[1] ?? null;
}

export function isSmsOtpAutoReadAvailable(): boolean {
  return getNativeModule() !== null;
}

/**
 * Listens for the incoming OTP SMS on Android using Google Play Services (zero permissions).
 * Defaults to SMS User Consent API so it works immediately with ANY MSG91 DLT template.
 * Pass `mode: "retriever"` if your MSG91 template includes the 11-char app signature hash.
 */
export async function waitForSmsOtp(
  otpLength: number,
  options?: { mode?: "user_consent" | "retriever" },
): Promise<string | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  try {
    const mode = options?.mode ?? "user_consent";
    const smsBody =
      mode === "retriever"
        ? await mod.startSmsRetriever()
        : await mod.startSmsUserConsent();
    if (!smsBody || typeof smsBody !== "string") return null;
    return extractOtpFromSms(smsBody, otpLength);
  } catch {
    return null;
  }
}

export function stopSmsOtpListener(): void {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    mod.stopListening();
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Returns the 11-character Android app hash required at the end of SMS Retriever templates.
 */
export async function getAndroidSmsAppHash(): Promise<string | null> {
  const mod = getNativeModule();
  if (!mod || typeof mod.getAppSignatureHash !== "function") return null;
  try {
    return await mod.getAppSignatureHash();
  } catch {
    return null;
  }
}
