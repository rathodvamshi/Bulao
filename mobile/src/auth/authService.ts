/**
 * Authentication Service
 * 
 * Central authentication business logic and bootstrap process.
 * This is the single source of truth for authentication state management.
 */

import { AuthError, type BootstrapResult, type SessionData, type UserData } from './authTypes';
import * as authStorage from './authStorage';
import * as authApi from './authApi';

type ValidatedSessionResult = { user: UserData; expiresAt?: number };

let authStorageGeneration = 0;
let activeValidation: {
  token: string;
  controller: AbortController;
  consumers: number;
  promise: Promise<ValidatedSessionResult>;
} | null = null;
let lastValidated: {
  token: string;
  validatedAtMs: number;
  expiresAt?: number;
  user?: UserData;
} | null = null;

/**
 * Marks a session as freshly validated (e.g. immediately after OTP login)
 * so foreground listeners do not immediately re-fetch /auth/me.
 */
export function markSessionFresh(session: SessionData, user?: UserData): void {
  authStorageGeneration += 1;
  lastValidated = {
    token: session.token,
    validatedAtMs: Date.now(),
    expiresAt: session.expiresAt,
    user,
  };
}

let inFlightLogout: { token: string | null; promise: Promise<void> } | null = null;

/**
 * Clears in-flight and cached session validation state (used on logout or account switch).
 */
export function resetSessionValidationState(): void {
  authStorageGeneration += 1;
  lastValidated = null;
  if (activeValidation) {
    const current = activeValidation;
    activeValidation = null;
    current.controller.abort();
  }
}

async function validateWithSingleFlight(
  token: string,
  options?: { signal?: AbortSignal; timeoutMs?: number; retries?: number }
): Promise<ValidatedSessionResult> {
  if (options?.signal?.aborted) {
    throw new AuthError('NETWORK_ERROR', 'Session check was cancelled.', true);
  }

  let entry = activeValidation?.token === token ? activeValidation : null;
  const entryGeneration = authStorageGeneration;
  if (!entry) {
    const controller = new AbortController();
    const promise = authApi
      .validateSession(token, {
        signal: controller.signal,
        timeoutMs: options?.timeoutMs,
        retries: options?.retries,
      })
      .finally(() => {
        if (activeValidation === createdEntry) {
          activeValidation = null;
        }
      });
    const createdEntry = { token, controller, consumers: 0, promise };
    activeValidation = createdEntry;
    entry = createdEntry;
  }

  entry.consumers += 1;
  const consumerSignal = options?.signal;

  if (!consumerSignal) {
    try {
      const res = await entry.promise;
      if (entryGeneration === authStorageGeneration) {
        lastValidated = {
          token,
          validatedAtMs: Date.now(),
          expiresAt: res.expiresAt,
          user: res.user,
        };
      }
      return res;
    } finally {
      entry.consumers = Math.max(0, entry.consumers - 1);
    }
  }

  return new Promise<ValidatedSessionResult>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      entry!.consumers = Math.max(0, entry!.consumers - 1);
      if (entry!.consumers === 0) {
        if (activeValidation === entry) {
          activeValidation = null;
        }
        entry!.controller.abort();
      }
      reject(new AuthError('NETWORK_ERROR', 'Session check was cancelled.', true));
    };

    consumerSignal.addEventListener('abort', onAbort, { once: true });

    entry!.promise.then(
      (res) => {
        if (settled) return;
        settled = true;
        consumerSignal.removeEventListener('abort', onAbort);
        entry!.consumers = Math.max(0, entry!.consumers - 1);
        if (entryGeneration === authStorageGeneration) {
          lastValidated = {
            token,
            validatedAtMs: Date.now(),
            expiresAt: res.expiresAt,
            user: res.user,
          };
        }
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        consumerSignal.removeEventListener('abort', onAbort);
        entry!.consumers = Math.max(0, entry!.consumers - 1);
        reject(err);
      }
    );
  });
}

/**
 * Bootstrap authentication on app startup
 * 
 * This is the core authentication restoration flow:
 * 1. Check SecureStore for session
 * 2. If no session → unauthenticated
 * 3. If session exists → validate with backend
 * 4. If valid → authenticated
 * 5. If invalid (401) → clear and unauthenticated
 * 6. If network error → return network_error (keep session)
 */
export async function bootstrapAuth(options?: {
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
}): Promise<BootstrapResult> {
  const generation = authStorageGeneration;
  try {
    // Step 1: Check for stored session
    const session = await authStorage.getSession();

    if (generation !== authStorageGeneration || options?.signal?.aborted) {
      return { status: 'unauthenticated', reason: 'no_session' };
    }

    if (!session || !session.token) {
      console.log('Auth bootstrap: No session found');
      return { status: 'unauthenticated', reason: 'no_session' };
    }

    // Step 2: Check local expiration first (avoid unnecessary API call)
    const now = Math.floor(Date.now() / 1000);
    if (session.expiresAt && session.expiresAt < now) {
      console.log('Auth bootstrap: Session expired locally');
      if (generation === authStorageGeneration) {
        await authStorage.clearSession();
      }
      return { status: 'unauthenticated', reason: 'expired' };
    }

    console.log('Auth bootstrap: Validating session with backend');

    // Step 3: Validate with backend via single-flight owner
    try {
      const { user, expiresAt } = await validateWithSingleFlight(session.token, {
        signal: options?.signal,
        timeoutMs: options?.timeoutMs ?? 8_000,
        retries: options?.retries ?? 0,
      });

      if (generation !== authStorageGeneration || options?.signal?.aborted) {
        return { status: 'unauthenticated', reason: 'no_session' };
      }

      const activeSession =
        expiresAt && expiresAt > session.expiresAt
          ? { ...session, expiresAt }
          : session;
      if (activeSession !== session && generation === authStorageGeneration) {
        await authStorage.saveSession(activeSession);
      }
      console.log('Auth bootstrap: Session valid');
      return {
        status: 'authenticated',
        user,
        session: activeSession,
      };
    } catch (error) {
      if (generation !== authStorageGeneration) {
        return { status: 'unauthenticated', reason: 'no_session' };
      }

      if (error instanceof AuthError) {
        // Network error - keep session, let user retry
        if (error.code === 'NETWORK_ERROR') {
          console.warn('Auth bootstrap: Network error during validation');
          return {
            status: 'network_error',
            error,
            session,
          };
        }

        // Session invalid/expired - clear it
        if (error.code === 'AUTH_REQUIRED' || error.code === 'SESSION_INVALID') {
          console.log('Auth bootstrap: Session invalid, clearing');
          if (generation === authStorageGeneration) {
            await authStorage.clearSession();
          }
          return { status: 'unauthenticated', reason: 'invalid' };
        }

        // Server error - treat as network error (keep session, allow retry)
        if (error.code === 'SERVER_ERROR') {
          console.warn('Auth bootstrap: Server error during validation');
          return {
            status: 'network_error',
            error,
            session,
          };
        }
      }

      // Unknown error - treat as network error to be safe
      console.error('Auth bootstrap: Unknown error', error);
      return {
        status: 'network_error',
        error: error instanceof Error ? error : new Error('Unknown error'),
        session,
      };
    }
  } catch (error) {
    // Unexpected error in bootstrap process
    console.error('Auth bootstrap: Critical error', error);
    return {
      status: 'network_error',
      error: error instanceof Error ? error : new Error('Bootstrap failed'),
    };
  }
}

/**
 * Complete login after OTP verification
 * 
 * Called after MSG91 OTP verification succeeds.
 * Creates backend session and stores it securely.
 */
export async function completeLogin(
  identifier: string,
  accessToken: string
): Promise<{ user: UserData; session: SessionData; isNewUser: boolean }> {
  console.log('Auth: Creating session after OTP verification');

  const result = await authApi.createSession(identifier, accessToken);

  const session: SessionData = {
    token: result.token,
    expiresAt: result.expiresAt,
    userId: result.user.id,
  };

  // Store session securely
  await authStorage.saveSession(session);
  markSessionFresh(session, result.user);

  console.log('Auth: Session saved, login complete');

  return {
    user: result.user,
    session,
    isNewUser: result.isNewUser,
  };
}

/**
 * Logout user
 * 
 * Complete logout flow:
 * 1. Call backend to revoke session
 * 2. Clear local session storage
 * 3. Clear in-memory auth state (handled by caller)
 */
export async function performLogout(
  token: string | null,
  options?: { beforeServerRevoke?: () => Promise<void> },
): Promise<void> {
  if (inFlightLogout && inFlightLogout.token === token) {
    return inFlightLogout.promise;
  }

  console.log('Auth: Logging out');

  resetSessionValidationState();
  const generationAtStart = authStorageGeneration;

  const entry: { token: string | null; promise: Promise<void> } = {
    token,
    promise: Promise.resolve(),
  };

  const run = (async () => {
    try {
      // 1. Clear the local session immediately (only if still owned by this token)
      // so restarting mid-logout can never restore the ended session while protecting
      // any newer User B login.
      if (generationAtStart === authStorageGeneration) {
        await authStorage.clearSessionIfMatches(token ?? undefined);
      }

      // 2. Unregister push installation BEFORE revoking the bearer token on the server
      // so POST /notifications/devices/unregister still passes requireAuth.
      if (options?.beforeServerRevoke) {
        try {
          await options.beforeServerRevoke();
        } catch (error) {
          console.warn('Auth: Pre-logout hook failed (continuing anyway)', error);
        }
      }

      // 3. Revoke bearer session on server after device unregistration finishes
      if (token) {
        try {
          await authApi.logout(token);
          console.log('Auth: Server session revoked');
        } catch (error) {
          // Non-critical - local session is cleared even when offline
          console.warn('Auth: Server logout failed (continuing anyway)', error);
        }
      }

      console.log('Auth: Local session cleared');
    } finally {
      if (inFlightLogout === entry) {
        inFlightLogout = null;
      }
    }
  })();

  entry.promise = run;
  inFlightLogout = entry;
  return run;
}

/**
 * Refresh/validate current session
 * 
 * Used to check if current session is still valid.
 * Does NOT throw on network errors.
 */
export async function refreshSession(
  token: string,
  options?: { signal?: AbortSignal; minAgeMs?: number; timeoutMs?: number; retries?: number }
): Promise<{
  valid: boolean;
  user?: UserData;
  error?: AuthError;
}> {
  if (
    options?.minAgeMs &&
    lastValidated &&
    lastValidated.token === token &&
    Date.now() - lastValidated.validatedAtMs < options.minAgeMs
  ) {
    return { valid: true, user: lastValidated.user };
  }

  const generation = authStorageGeneration;
  try {
    const knownExpiresAt =
      lastValidated?.token === token ? lastValidated.expiresAt : undefined;
    const { user, expiresAt } = await validateWithSingleFlight(token, {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs ?? 8_000,
      retries: options?.retries ?? 0,
    });
    if (
      expiresAt &&
      (!knownExpiresAt || expiresAt > knownExpiresAt) &&
      generation === authStorageGeneration
    ) {
      const stored = await authStorage.getSession();
      if (
        stored &&
        stored.token === token &&
        expiresAt > stored.expiresAt &&
        generation === authStorageGeneration
      ) {
        await authStorage.saveSession({ ...stored, expiresAt });
      }
    }
    return { valid: true, user };
  } catch (error) {
    if (error instanceof AuthError) {
      // Network error - can't determine validity
      if (error.code === 'NETWORK_ERROR' || error.code === 'SERVER_ERROR') {
        return { valid: false, error };
      }

      // Auth error - definitely invalid
      return { valid: false, error };
    }

    return {
      valid: false,
      error: new AuthError('UNKNOWN', 'Session validation failed', true),
    };
  }
}
