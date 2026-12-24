import type { AuthStatus } from "./authTypes";

export interface StartupLocationLike {
  area?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

function isValidStartupLocation(value: StartupLocationLike | null | undefined): boolean {
  if (!value || typeof value !== "object") return false;
  return (
    typeof value.area === "string" &&
    value.area.trim().length >= 2 &&
    value.area.trim().length <= 100 &&
    typeof value.address === "string" &&
    value.address.trim().length > 0 &&
    typeof value.latitude === "number" &&
    Number.isFinite(value.latitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    typeof value.longitude === "number" &&
    Number.isFinite(value.longitude) &&
    value.longitude >= -180 &&
    value.longitude <= 180 &&
    !(value.latitude === 0 && value.longitude === 0)
  );
}

export const STARTUP_VALIDATION_TIMEOUT_MS = 8_000;
export const FOREGROUND_VALIDATE_MIN_AGE_MS = 60_000;
export const SESSION_HEARTBEAT_INTERVAL_MS = 600_000;

export interface FirstRouteReadyInput {
  navigationReady: boolean;
  fontsLoaded: boolean;
  segments: readonly string[];
  authStatus: AuthStatus;
  hasAuthError: boolean;
}

/**
 * Determines whether the root screen behind SplashScreen is ready to become
 * interactive. Exposes the root Index recovery UI immediately when bootstrap
 * hits a network/timeout/server error instead of trapping the user under SplashScreen.
 */
export function isFirstRouteReady({
  navigationReady,
  fontsLoaded,
  segments,
  authStatus,
  hasAuthError,
}: FirstRouteReadyInput): boolean {
  if (!navigationReady || !fontsLoaded) return false;
  const onRootIndex = segments.length === 0 || segments[0] === "index";
  if (hasAuthError && authStatus !== "authenticated" && onRootIndex) {
    return true;
  }
  return !onRootIndex && authStatus !== "bootstrapping";
}

export interface HomePrewarmInput {
  userId: string | null;
  confirmedUserId: string | null;
  location: StartupLocationLike | null;
}

/**
 * Ensures Home background prefetches (stories, categories, nearby feed) only
 * run once launch location onboarding is confirmed for the active user.
 */
export function shouldPrewarmHome({
  userId,
  confirmedUserId,
  location,
}: HomePrewarmInput): boolean {
  if (!userId || confirmedUserId !== userId) return false;
  return isValidStartupLocation(location);
}

export interface SessionValidationResult {
  valid: boolean;
  error?: { code?: string };
}

/**
 * Coordinates idle heartbeat and AppState foreground session validation
 * with single-flight protection and clean timer/abort teardown.
 */
export function startForegroundSessionMonitor(options: {
  token: string;
  validate: (
    token: string,
    opts: { signal: AbortSignal; minAgeMs: number },
  ) => Promise<SessionValidationResult>;
  isAppActive: () => boolean;
  onSessionRevoked: (token: string) => void;
  subscribeAppState: (listener: (state: string) => void) => () => void;
  heartbeatMs?: number;
  minForegroundAgeMs?: number;
}): () => void {
  const {
    token,
    validate,
    isAppActive,
    onSessionRevoked,
    subscribeAppState,
    heartbeatMs = SESSION_HEARTBEAT_INTERVAL_MS,
    minForegroundAgeMs = FOREGROUND_VALIDATE_MIN_AGE_MS,
  } = options;

  let mounted = true;
  let checking = false;
  const controller = new AbortController();

  const runCheck = async () => {
    if (!mounted || checking || !isAppActive()) return;
    checking = true;
    try {
      const result = await validate(token, {
        signal: controller.signal,
        minAgeMs: minForegroundAgeMs,
      });
      if (!mounted || result.valid) return;
      const code = result.error?.code;
      if (
        code !== "AUTH_REQUIRED" &&
        code !== "SESSION_INVALID" &&
        code !== "SESSION_EXPIRED"
      ) {
        return;
      }
      onSessionRevoked(token);
    } finally {
      checking = false;
    }
  };

  // Never fire an immediate /auth/me check at t=0: bootstrap or login just
  // verified or issued the session. Only validate on idle heartbeat or resume.
  const interval = setInterval(() => {
    void runCheck();
  }, heartbeatMs);

  const unsubscribeAppState = subscribeAppState((state) => {
    if (state === "active") {
      void runCheck();
    }
  });

  return () => {
    mounted = false;
    controller.abort();
    clearInterval(interval);
    unsubscribeAppState();
  };
}
