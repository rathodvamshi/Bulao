/**
 * Authentication Module
 * 
 * Centralized exports for the authentication system.
 */

export { AuthProvider, useAuth } from './AuthContext';
export { useRequireAuth } from './useRequireAuth';
export {
  bootstrapAuth,
  completeLogin,
  markSessionFresh,
  performLogout,
  refreshSession,
  resetSessionValidationState,
} from './authService';
export * from './authTypes';
export * as authStorage from './authStorage';
export * as authApi from './authApi';
