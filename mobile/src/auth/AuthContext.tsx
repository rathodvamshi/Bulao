/**
 * Authentication Context
 * 
 * Centralized authentication state management using React Context.
 * This is the single source of truth for auth state in the app.
 * 
 * Usage:
 * - Wrap app with <AuthProvider>
 * - Access with useAuth() hook
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { AuthState, AuthStatus, UserData, SessionData } from './authTypes';
import * as authService from './authService';
import { setAuthTokenGetter } from '../api/client';
import { useJobDraftStore } from "../features/post-job/store/useJobDraftStore";
import { unregisterAndroidPush } from '../notifications/registration';
import { cleanupScopedAccountState, type SessionTransitionInfo } from './accountCleanup';

type AuthContextValue = {
  // Current auth state
  status: AuthStatus;
  user: UserData | null;
  session: SessionData | null;

  // Error state (for network errors during bootstrap)
  error: Error | null;

  // Actions
  login: (user: UserData, session: SessionData) => void;
  updateUser: (fields: Partial<UserData>) => void;
  logout: () => Promise<void>;
  retry: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Hook to access auth context
 * Must be used within AuthProvider
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

type AuthProviderProps = {
  children: React.ReactNode;
  onSessionTransition?: (info: SessionTransitionInfo) => void;
};

/**
 * Authentication Provider
 * 
 * Manages authentication state and bootstrap process.
 * Place this at the root of your app navigation.
 */
export function AuthProvider({ children, onSessionTransition }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>('bootstrapping');
  const [user, setUser] = useState<UserData | null>(null);
  const [session, setSession] = useState<SessionData | null>(null);
  const [error, setError] = useState<Error | null>(null);

  // Prevent multiple simultaneous bootstrap attempts, duplicate logouts, and stale async overwrites
  const bootstrapInProgress = useRef(false);
  const bootstrapPromiseRef = useRef<Promise<void> | null>(null);
  const bootstrapControllerRef = useRef<AbortController | null>(null);
  const activeLogoutRef = useRef<{ token: string | null; promise: Promise<void> } | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const statusRef = useRef<AuthStatus>('bootstrapping');
  const authEpochRef = useRef(0);
  const onSessionTransitionRef = useRef(onSessionTransition);
  onSessionTransitionRef.current = onSessionTransition;
  statusRef.current = status;

  /**
   * Bootstrap authentication on mount
   */
  const bootstrap = useCallback(async () => {
    if (bootstrapInProgress.current && bootstrapPromiseRef.current) {
      console.log('Bootstrap already in progress, joining active attempt');
      return bootstrapPromiseRef.current;
    }

    const controller = new AbortController();
    bootstrapInProgress.current = true;
    bootstrapControllerRef.current = controller;
    const epoch = authEpochRef.current;
    setStatus('bootstrapping');
    setError(null);

    const run = (async () => {
      try {
        const result = await authService.bootstrapAuth({ signal: controller.signal });
        if (epoch !== authEpochRef.current || controller.signal.aborted) return;

        if (result.status === 'authenticated') {
          void useJobDraftStore.getState().setActiveUser(result.user.id);
          activeUserIdRef.current = result.user.id;
          sessionTokenRef.current = result.session.token;
          setAuthTokenGetter(() => result.session.token);
          setUser(result.user);
          setSession(result.session);
          setStatus('authenticated');
          setError(null);
        } else if (result.status === 'unauthenticated') {
          activeUserIdRef.current = null;
          sessionTokenRef.current = null;
          setAuthTokenGetter(() => null);
          setUser(null);
          setSession(null);
          setStatus('unauthenticated');
          setError(null);
        } else if (result.status === 'network_error') {
          // Network error - preserve any stored session so the user can retry
          // without being forced back to the login screen.
          setError(result.error);
          if (result.session) {
            activeUserIdRef.current = result.session.userId;
            sessionTokenRef.current = result.session.token;
            setAuthTokenGetter(() => result.session!.token);
            setSession(result.session);
            setStatus('bootstrapping');
          } else {
            activeUserIdRef.current = null;
            sessionTokenRef.current = null;
            setStatus('unauthenticated');
          }
        }
      } catch (err) {
        if (epoch !== authEpochRef.current || controller.signal.aborted) return;
        console.error('Bootstrap error:', err);
        setError(err instanceof Error ? err : new Error('Bootstrap failed'));
        setStatus('unauthenticated');
      } finally {
        if (bootstrapControllerRef.current === controller) {
          bootstrapControllerRef.current = null;
          bootstrapInProgress.current = false;
          bootstrapPromiseRef.current = null;
        }
      }
    })();

    bootstrapPromiseRef.current = run;
    return run;
  }, []);

  /**
   * Bootstrap on mount and abort cleanly if provider unmounts
   */
  useEffect(() => {
    void bootstrap();
    return () => {
      bootstrapControllerRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Login - called after successful OTP verification
   */
  const login = useCallback((nextUser: UserData, nextSession: SessionData) => {
    console.log('Auth context: Login');
    const prevUserId = activeUserIdRef.current;
    const prevToken = sessionTokenRef.current;
    authEpochRef.current += 1;
    bootstrapControllerRef.current?.abort();
    bootstrapControllerRef.current = null;
    bootstrapInProgress.current = false;
    bootstrapPromiseRef.current = null;
    // Detach any earlier delayed logout so its completion cannot affect this login
    activeLogoutRef.current = null;
    authService.markSessionFresh(nextSession, nextUser);

    if (prevUserId && prevUserId !== nextUser.id) {
      onSessionTransitionRef.current?.({
        prevUserId,
        nextUserId: nextUser.id,
        prevToken,
        reason: 'login',
      });
    }
    cleanupScopedAccountState({
      prevUserId,
      nextUserId: nextUser.id,
      prevToken,
    });

    // Publish the token before navigating or mounting protected queries.
    activeUserIdRef.current = nextUser.id;
    sessionTokenRef.current = nextSession.token;
    setAuthTokenGetter(() => nextSession.token);
    setUser(nextUser);
    setSession(nextSession);
    setStatus('authenticated');
    setError(null);
  }, []);

  /**
   * Update user fields in memory
   */
  const updateUser = useCallback((fields: Partial<UserData>) => {
    setUser((prev) => (prev ? { ...prev, ...fields } : null));
  }, []);

  /**
   * Logout - revoke session and clear state once via single authoritative owner
   */
  const logout = useCallback(async () => {
    const currentToken = sessionTokenRef.current;
    if (
      activeLogoutRef.current &&
      (currentToken === null || activeLogoutRef.current.token === currentToken)
    ) {
      return activeLogoutRef.current.promise;
    }

    const prevUserId = activeUserIdRef.current;
    const hadSessionState =
      statusRef.current === 'authenticated' ||
      Boolean(prevUserId) ||
      Boolean(currentToken);

    authEpochRef.current += 1;
    bootstrapControllerRef.current?.abort();
    bootstrapControllerRef.current = null;
    bootstrapInProgress.current = false;
    bootstrapPromiseRef.current = null;
    authService.resetSessionValidationState();
    console.log('Auth context: Logout');

    activeUserIdRef.current = null;
    sessionTokenRef.current = null;
    // Publish null token immediately so in-flight GETs and uploadImage calls for currentToken abort synchronously
    setAuthTokenGetter(() => null);

    cleanupScopedAccountState({
      prevUserId,
      nextUserId: null,
      prevToken: currentToken,
    });
    if (hadSessionState) {
      onSessionTransitionRef.current?.({
        prevUserId,
        nextUserId: null,
        prevToken: currentToken,
        reason: 'logout',
      });
    }

    // Clear visible authenticated state immediately before awaiting remote work
    setUser(null);
    setSession(null);
    setStatus('unauthenticated');
    setError(null);

    const logoutEntry: { token: string | null; promise: Promise<void> } = {
      token: currentToken,
      promise: Promise.resolve(),
    };
    const promise = (async () => {
      try {
        // Clear local session first, then unregister push BEFORE revoking bearer session;
        // offline failures never block local sign-out.
        await authService.performLogout(currentToken, {
          beforeServerRevoke: () => unregisterAndroidPush(currentToken),
        });
      } finally {
        if (activeLogoutRef.current === logoutEntry) {
          activeLogoutRef.current = null;
        }
      }
    })();
    logoutEntry.promise = promise;
    activeLogoutRef.current = logoutEntry;
    return promise;
  }, []);

  /**
   * Retry - attempt bootstrap again (for network errors)
   */
  const retry = useCallback(async () => {
    console.log('Auth context: Retry');
    await bootstrap();
  }, [bootstrap]);

  const value: AuthContextValue = {
    status,
    user,
    session,
    error,
    login,
    updateUser,
    logout,
    retry,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
