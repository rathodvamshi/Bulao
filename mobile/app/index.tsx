/**
 * App Entry Point / Bootstrap Screen
 * 
 * Handles authentication bootstrap and routing:
 * - Shows splash screen during bootstrap
 * - Routes to Home tabs if authenticated
 * - Routes to Auth if unauthenticated
 * - Shows error state for network issues
 */

import { useEffect, useState } from "react";
import { router, useRootNavigationState } from "expo-router";
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from "react-native";
import { useAuth } from "../src/auth";
import { markStartupMilestone } from "../src/utils/startupMetrics";
import { BulaoWordmark } from "../src/components/BulaoWordmark";
import { useLocation, isValidLocation } from "../src/store/location";

const COLORS = {
  green: "#176B58",
  cream: "#FAF8F2",
  ink: "#1A2421",
  muted: "#6B7A6C",
  error: "#C8553D",
};

export default function Index() {
  const [hasNavigated, setHasNavigated] = useState(false);
  const auth = useAuth();
  const rootNavigationState = useRootNavigationState();
  const localLocation = useLocation((state) => state.location);
  const activeUserId = useLocation((state) => state.activeUserId);
  const confirmedUserId = useLocation((state) => state.confirmedUserId);
  const [locationCheck, setLocationCheck] = useState<"idle" | "checking" | "required" | "ready">("idle");
  const locationHydrated = useLocation((state) => state.hydrated);

  useEffect(() => {
    if (!locationHydrated || auth.status !== "authenticated" || !auth.user?.id || activeUserId !== auth.user.id) return;
    setLocationCheck(confirmedUserId === auth.user.id && isValidLocation(localLocation) && localLocation.address?.trim()
      ? "ready" : "required");
  }, [locationHydrated, auth.status, auth.user?.id, activeUserId, localLocation, confirmedUserId]);

  // Wait for navigation to be ready
  const navigationReady = rootNavigationState?.key != null;

  useEffect(() => {
    if (navigationReady && auth.status !== 'bootstrapping' && locationCheck !== "idle" && locationCheck !== "checking") {
      markStartupMilestone('startup-prerequisites-ready');
    }
  }, [navigationReady, auth.status, locationCheck]);

  useEffect(() => {
    // Don't navigate until everything is ready
    if (!navigationReady) {
      console.log('Index: Navigation not ready');
      return;
    }

    // Wait for auth bootstrap to complete (or stay on error retry card if bootstrap hit a network error)
    if (auth.error && auth.status !== 'authenticated') {
      return;
    }

    if (auth.status === 'bootstrapping' || (auth.status === 'authenticated' && (locationCheck === "idle" || locationCheck === "checking"))) {
      console.log('Index: Auth bootstrapping');
      return;
    }

    markStartupMilestone('route-handoff-ready');

    // Prevent multiple navigations
    if (hasNavigated) {
      console.log('Index: Already navigated');
      return;
    }

    // Account onboarding is required before any main-app route can be entered.
    if (auth.status === 'authenticated') {
      const needsName = !auth.user?.name || auth.user.name.trim() === "" || auth.user.name.trim().toLowerCase() === "user";
      if (needsName) {
        console.log('Index: Authenticated but missing name, routing to name step');
        setHasNavigated(true);
        router.replace('/auth?step=name');
      } else {
        const route = locationCheck === "ready" ? "/(tabs)" : "/location-onboarding";
        console.log('Index: Authenticated, routing to', route);
        setHasNavigated(true);
        router.replace(route);
      }
    } else if (auth.status === 'unauthenticated') {
      console.log('Index: Unauthenticated, routing to auth');
      setHasNavigated(true);
      router.replace('/auth');
    }
    // If error, stay on this screen to show error + retry
  }, [navigationReady, auth.status, auth.user?.name, locationCheck, hasNavigated]);

  // Network error during bootstrap
  if (auth.error && auth.status !== 'authenticated') {
    return (
      <View style={styles.container}>
        <View style={styles.errorCard}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorTitle}>Connection Issue</Text>
          <Text style={styles.errorMessage}>{auth.error.message}</Text>
          
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              console.log('Index: Retrying auth');
              setHasNavigated(false);
              auth.retry();
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.continueButton}
            onPress={() => {
              console.log('Index: Continuing to auth');
              setHasNavigated(true);
              router.replace('/auth');
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.continueButtonText}>Continue to Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Splash complete - show bootstrap status
  if (auth.status === 'bootstrapping') {
    return (
      <View style={styles.container}>
        <BulaoWordmark size={34} color={COLORS.green} withSignal />
        <ActivityIndicator color={COLORS.green} size="large" />
        <Text style={styles.loadingText}>Getting Bulao ready…</Text>
      </View>
    );
  }

  // Default loading state (should not be visible long)
  return (
    <View style={styles.container}>
      <ActivityIndicator color={COLORS.green} size="large" />
      <Text style={styles.loadingText}>Preparing...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.cream,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 14,
    color: COLORS.muted,
  },
  errorCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    shadowColor: COLORS.green,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  errorIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 12,
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 15,
    color: COLORS.muted,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  retryButton: {
    width: '100%',
    height: 50,
    backgroundColor: COLORS.green,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  continueButton: {
    width: '100%',
    height: 50,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueButtonText: {
    color: COLORS.green,
    fontSize: 15,
    fontWeight: '600',
  },
});
