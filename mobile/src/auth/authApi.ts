/**
 * Authentication API Module
 * 
 * Handles all authentication-related API calls.
 * Uses the centralized API client with auth token injection.
 */

import { api, ApiError } from '../api/client';
import { AuthError, type ApiErrorCode, type UserData } from './authTypes';

/**
 * Validate current session and get user data
 * 
 * @throws AuthError with appropriate code
 */
export async function validateSession(
  token: string,
  options?: { signal?: AbortSignal; timeoutMs?: number; retries?: number }
): Promise<{ user: UserData; expiresAt?: number }> {
  try {
    const data = await api<{
      id?: string;
      name?: string;
      area?: string;
      phone?: string;
      expiresAt?: number;
    }>('/auth/me', undefined, 'GET', token, {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs ?? 8_000,
      retries: options?.retries ?? 0,
    });

    if (!data || !data.id) {
      throw new AuthError('SESSION_INVALID', 'Invalid session response', false);
    }

    return {
      user: {
        id: data.id,
        name: data.name || 'User',
        area: data.area || '',
        phone: data.phone || '',
      },
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
    };
  } catch (error) {
    if (error instanceof AuthError) {
      throw error;
    }

    if (error instanceof ApiError) {
      if (error.status === 401 || error.status === 403 || error.code === 'AUTH_REQUIRED') {
        throw new AuthError('AUTH_REQUIRED', 'Session expired or invalid', false);
      }
      if (error.code === 'REQUEST_TIMEOUT') {
        throw new AuthError(
          'NETWORK_ERROR',
          'Connection timed out. Check your internet connection and try again.',
          true
        );
      }
      if (error.code === 'NETWORK_ERROR' || error.code === 'REQUEST_CANCELLED') {
        throw new AuthError('NETWORK_ERROR', 'Unable to connect. Check your internet connection.', true);
      }
      if (
        error.status === 429 ||
        error.code === 'RATE_LIMITED' ||
        (error.status ?? 0) >= 500 ||
        error.code === 'SERVICE_UNAVAILABLE'
      ) {
        throw new AuthError('SERVER_ERROR', `Server error: ${error.status ?? 503}`, true);
      }
      throw new AuthError('SESSION_INVALID', error.message || 'Invalid session response', false);
    }

    console.error('Session validation error:', error);
    throw new AuthError('UNKNOWN', 'Something went wrong. Please try again.', true);
  }
}

/**
 * Logout - revoke session on server
 * 
 * @throws AuthError on failure
 */
export async function logout(token: string): Promise<void> {
  try {
    await api('/auth/logout', undefined, 'POST', token);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return;
    }
    console.warn('Logout failed (continuing local logout):', error);
  }
}

/**
 * Legacy session exchange helper preserved for compatibility tests.
 */
export async function createSession(identifier: string, accessToken: string): Promise<{
  token: string;
  expiresAt: number;
  user: UserData;
  isNewUser: boolean;
}> {
  try {
    console.log('authApi: Creating session for', identifier.slice(-4));
    const data = await api<{
      token?: string;
      expiresAt?: number;
      user?: { id: string; name?: string; area?: string; phone?: string };
      isNewUser?: boolean;
    }>('/auth/verify-widget-otp', { identifier, accessToken }, 'POST', null);

    if (!data?.token || !data?.user?.id || typeof data.expiresAt !== 'number') {
      throw new AuthError('SESSION_INVALID', 'Invalid session response', false);
    }

    const rawName = data.user.name ?? '';
    const isNewUser = Boolean(
      data.isNewUser ?? (!rawName || rawName.trim() === '' || rawName.trim().toLowerCase() === 'user')
    );

    return {
      token: data.token,
      expiresAt: data.expiresAt,
      user: {
        id: data.user.id,
        name: rawName,
        area: data.user.area || '',
        phone: data.user.phone || identifier,
      },
      isNewUser,
    };
  } catch (error) {
    if (error instanceof AuthError) {
      throw error;
    }

    if (error instanceof ApiError) {
      if (error.code === 'NETWORK_ERROR') {
        throw new AuthError('NETWORK_ERROR', 'Unable to connect. Check your internet connection.', true);
      }
      if (error.status === 401 || error.status === 404) {
        throw new AuthError(
          (error.code || 'SERVER_ERROR') as ApiErrorCode,
          'The login service needs an update. Please contact support.',
          false
        );
      }
      const retryable = (error.status ?? 0) >= 500 || error.code === 'SERVICE_UNAVAILABLE';
      throw new AuthError(
        (error.code || 'SERVER_ERROR') as ApiErrorCode,
        error.message || 'Could not finish signing in. Please try again.',
        retryable
      );
    }

    throw new AuthError('UNKNOWN', 'Something went wrong. Please try again.', true);
  }
}
