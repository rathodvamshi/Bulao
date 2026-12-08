import { Platform } from "react-native";

type SentryDsnParts = {
  origin: string;
  projectId: string;
  publicKey: string;
};

function parseSentryDsn(dsn?: string): SentryDsnParts | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\/+/, "");
    if (!url.username || !projectId || url.protocol !== "https:") return null;
    return {
      origin: url.origin,
      projectId,
      publicKey: url.username,
    };
  } catch {
    return null;
  }
}

function scrubPii(input: string): string {
  return input
    .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .slice(0, 1000);
}

let installedGlobalHandler = false;

/**
 * Lightweight, zero-SDK crash reporter that forwards uncaught errors to Sentry
 * when EXPO_PUBLIC_SENTRY_DSN is configured, with PII scrubbing.
 */
export function reportCrash(error: unknown, context?: Record<string, string | boolean>) {
  const err = error instanceof Error ? error : new Error(String(error));
  const parsed = parseSentryDsn(process.env.EXPO_PUBLIC_SENTRY_DSN);
  if (!parsed) return;

  const eventId = `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`.slice(0, 32).padEnd(32, "0");
  const payload = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: "javascript",
    level: "error",
    environment: process.env.EXPO_PUBLIC_APP_ENV || (__DEV__ ? "development" : "production"),
    tags: {
      os: Platform.OS,
      ...(context || {}),
    },
    exception: {
      values: [
        {
          type: err.name || "Error",
          value: scrubPii(err.message || "Unexpected error"),
          stacktrace: err.stack
            ? {
                frames: err.stack
                  .split("\n")
                  .slice(0, 12)
                  .map((line) => ({ function: scrubPii(line.trim()) })),
              }
            : undefined,
        },
      ],
    },
  };

  void fetch(`${parsed.origin}/api/${parsed.projectId}/store/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=bulao-mobile/1.0, sentry_key=${parsed.publicKey}`,
    },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export function installGlobalCrashHandler() {
  if (installedGlobalHandler) return;
  installedGlobalHandler = true;
  const errorUtils = (globalThis as any).ErrorUtils;
  if (!errorUtils?.getGlobalHandler || !errorUtils?.setGlobalHandler) return;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    reportCrash(error, { isFatal: Boolean(isFatal) });
    if (typeof previous === "function") previous(error, isFatal);
  });
}
