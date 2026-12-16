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
};

/**
 * Authentication Provider
 * 
 * Manages authentication state and bootstrap process.
 * Place this at the root of your app navigation.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>('bootstrapping');
  const [user, setUser] = useState<UserData | null>(null);
  const [session, setSession] = useState<SessionData | null>(null);
  const [error, setError] = useState<Error | null>(null);

  // Prevent multiple simultaneous bootstrap attempts and stale async overwrites
  const bootstrapInProgress = useRef(false);
  const logoutInProgress = useRef<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const authEpochRef = useRef(0);

  /**
   * Bootstrap authentication on mount
   */
  const bootstrap = useCallback(async () => {
    if (bootstrapInProgress.current) {
      console.log('Bootstrap already in progress, skipping');
      return;
    }

    bootstrapInProgress.current = true;
    const epoch = authEpochRef.current;
    setStatus('bootstrapping');
    setError(null);

    try {
      const result = await authService.bootstrapAuth();
      if (epoch !== authEpochRef.current) return;

      if (result.status === 'authenticated') {
        void useJobDraftStore.getState().setActiveUser(result.user.id);
        sessionTokenRef.current = result.session.token;
        setAuthTokenGetter(() => result.session.token);
        setUser(result.user);
        setSession(result.session);
        setStatus('authenticated');
        setError(null);
      } else if (result.status === 'unauthenticated') {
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
          sessionTokenRef.current = result.session.token;
          setAuthTokenGetter(() => result.session!.token);
          setSession(result.session);
          setStatus('bootstrapping');
        } else {
          sessionTokenRef.current = null;
          setStatus('unauthenticated');
        }
      }
    } catch (error) {
      if (epoch !== authEpochRef.current) return;
      console.error('Bootstrap error:', error);
      setError(error instanceof Error ? error : new Error('Bootstrap failed'));
      setStatus('unauthenticated');
    } finally {
      bootstrapInProgress.current = false;
    }
  }, []);

  /**
   * Bootstrap on mount
   */
  useEffect(() => {
    bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Login - called after successful OTP verification
   */
  const login = useCallback((user: UserData, session: SessionData) => {
    console.log('Auth context: Login');
    authEpochRef.current += 1;
    void useJobDraftStore.getState().setActiveUser(user.id);
    // Publish the token before navigating or mounting protected queries.
    sessionTokenRef.current = session.token;
    setAuthTokenGetter(() => session.token);
    setUser(user);
    setSession(session);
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
   * Logout - revoke session and clear state
   */
  const logout = useCallback(async () => {
    const currentToken = sessionTokenRef.current;
    if (currentToken && logoutInProgress.current === currentToken) return;
    if (currentToken) logoutInProgress.current = currentToken;
    authEpochRef.current += 1;
    console.log('Auth context: Logout');
    void useJobDraftStore.getState().setActiveUser(null);
    // Detach this installation before revoking its bearer session. UI state is
    // cleared immediately, while the server calls remain ordered for privacy.
    const unregisterDevice = unregisterAndroidPush(currentToken);

    sessionTokenRef.current = null;
    setAuthTokenGetter(() => null);

    // Clear state immediately for responsive UX
    setUser(null);
    setSession(null);
    setStatus('unauthenticated');
    setError(null);

    // Revoke on server (async, non-blocking)
    try {
      await Promise.all([unregisterDevice, authService.performLogout(currentToken)]);
    } finally {
      if (logoutInProgress.current === currentToken) logoutInProgress.current = null;
    }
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
