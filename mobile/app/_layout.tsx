import { useFonts } from "expo-font";
import { AppFontsContext, appFonts } from "../src/components/AppText";
import "../global.css";
import { Stack, useRootNavigationState, useSegments } from "expo-router";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { clearJobApplicationPipelineState } from "../src/api/jobApplications";
import { Component, useCallback, useContext, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { AppState, View, Text, TouchableOpacity, ActivityIndicator } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LoginFontContext } from "../src/features/auth/LoginText";

import { AuthProvider } from "../src/auth";
import { setAuthExpiredHandler } from "../src/api/client";
import { useAuth } from "../src/auth";
import { colors } from "../src/components/ui";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { LocationSheet } from "../src/components/LocationSheet";
import { markStartupMilestone } from "../src/utils/startupMetrics";
import { installGlobalCrashHandler, reportCrash } from "../src/utils/telemetry";
import { refreshAppAssets } from "../src/api/assets";
import { SplashScreen, StartupSplashContext } from "../src/components/SplashScreen";
import { PushNotificationsManager } from "../src/notifications/PushNotificationsManager";
import { isValidLocation, useLocation } from "../src/store/location";
import { useJobsNotification } from "../src/store/jobsNotification";
import { refreshSession } from "../src/auth/authService";
import {
  isFirstRouteReady,
  startForegroundSessionMonitor,
} from "../src/auth/startupController";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // Retry ownership lives exclusively in mobile/src/api/client.ts (bounded GET retries
      // with Retry-After and jittered backoff). Disabling React Query retries prevents
      // retry multiplication across layers.
      retry: false,
      // Keep recently visited screens warm across tab/route switches so returning
      // never replays loading skeletons; stale entries refresh quietly in background.
      staleTime: 2 * 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchOnMount: true,
    },
    mutations: { retry: false },
  },
});

function AppContent() {
  const auth = useAuth();
  const segments = useSegments();
  const navigationState = useRootNavigationState();
  const fontsLoaded = useContext(AppFontsContext);
  const entryLocation = useLocation((state) => state.location);
  const entryOwnerId = useLocation((state) => state.activeUserId);
  const confirmedUserId = useLocation((state) => state.confirmedUserId);
  const entryHydrated = useLocation((state) => state.hydrated);
  const canEnterApp = auth.status === "authenticated" && Boolean(auth.user?.id) &&
    entryHydrated && confirmedUserId === auth.user?.id && entryOwnerId === auth.user?.id && isValidLocation(entryLocation) && Boolean(entryLocation.address?.trim());
  // Initialize ownership here as well as on the root route, so deep links cannot
  // bypass the per-launch gate or write to a previously signed-in account.
  useEffect(() => {
    if (!entryHydrated || auth.status === "bootstrapping") return;
    const owner = auth.status === "authenticated" ? auth.user?.id ?? null : null;
    if (useLocation.getState().activeUserId !== owner) useLocation.getState().setActiveUser(owner);
    if (useJobsNotification.getState().activeUserId !== owner) useJobsNotification.getState().setActiveUser(owner);
  }, [entryHydrated, auth.status, auth.user?.id]);
  const [showStartupSplash, setShowStartupSplash] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);
  const splashHolding = showStartupSplash && !splashExiting;
  const isAuthRoute = segments[0] === "auth";
  const firstRouteReady = isFirstRouteReady({
    navigationReady: navigationState?.key != null,
    fontsLoaded,
    segments,
    authStatus: auth.status,
    hasAuthError: Boolean(auth.error),
  });
  const authRef = useRef(auth);

  useEffect(() => {
    let appStateSub: { remove: () => void } | null = null;
    focusManager.setEventListener((handleFocus) => {
      appStateSub?.remove();
      const subscription = AppState.addEventListener("change", (state) => {
        handleFocus(state === "active");
      });
      appStateSub = subscription;
      return () => {
        subscription.remove();
        if (appStateSub === subscription) appStateSub = null;
      };
    });
    return () => {
      appStateSub?.remove();
      appStateSub = null;
    };
  }, []);
  
  // Keep ref up to date
  useEffect(() => {
    authRef.current = auth;
  }, [auth]);

  // The API rejects revoked tokens immediately. This heartbeat also signs an
  // idle device out shortly after another device replaces its session, without
  // duplicating the initial bootstrap or OTP-login verification check.
  useEffect(() => {
    const token = auth.status === "authenticated" ? auth.session?.token : null;
    if (!token) return;

    return startForegroundSessionMonitor({
      token,
      validate: (currentToken, opts) => refreshSession(currentToken, opts),
      isAppActive: () => AppState.currentState === "active",
      subscribeAppState: (listener) => {
        const sub = AppState.addEventListener("change", listener);
        return () => sub.remove();
      },
      onSessionRevoked: (revokedToken) => {
        const currentAuth = authRef.current;
        if (
          currentAuth.status === "authenticated" &&
          currentAuth.session?.token === revokedToken
        ) {
          void currentAuth.logout();
        }
      },
    });
  }, [auth.status, auth.session?.token]);

  useEffect(() => {
    if (auth.status !== "bootstrapping" || Boolean(auth.error)) {
      markStartupMilestone("auth-bootstrap-complete");
    }
  }, [auth.status, auth.error]);

  // Setup handlers ONCE on mount
  useEffect(() => {
    setAuthExpiredHandler(() => {
      console.log('API client: Session expired, logging out');
      void authRef.current.logout();
    });
  }, []);

  // Fallback guard (primary synchronous cancel+clear runs in AuthProvider.onSessionTransition)
  const lastUserIdRef = useRef<string | null>(auth.user?.id || null);
  useEffect(() => {
    const currentUserId = auth.user?.id || null;
    if (lastUserIdRef.current !== currentUserId) {
      clearJobApplicationPipelineState();
    }
    if (lastUserIdRef.current && lastUserIdRef.current !== currentUserId && client.getQueryCache().getAll().length > 0) {
      void client.cancelQueries();
      client.clear();
    }
    lastUserIdRef.current = currentUserId;
  }, [auth.user?.id]);

  const segmentList = segments as string[];
  const topSegment = segmentList[0];
  const secondSegment = segmentList[1];
  const isDarkStatusBarRoute =
    topSegment === "find-work" ||
    (topSegment === "jobs" && Boolean(secondSegment) && secondSegment !== "new");

  return (
    <StartupSplashContext.Provider value={splashHolding}>
    <View style={{ flex: 1, backgroundColor: "#FAF8F2" }}>
      <StatusBar hidden={false} style={isDarkStatusBarRoute ? "light" : "dark"} />
      <PushNotificationsManager />
      <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "slide_from_right",
            animationDuration: 260,
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        >
          {/* Root bootstrap, auth, and public organization profile stay reachable outside the main-app gate. */}
          <Stack.Screen name="index" options={{ animation: "none" }} />
          <Stack.Screen name="auth" options={{ animation: "fade", animationDuration: 220, gestureEnabled: false }} />
          <Stack.Screen
            name="organization/[id]"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Protected guard={auth.status === "authenticated" && !canEnterApp}>
          <Stack.Screen name="location-onboarding" options={{ animation: "none", gestureEnabled: false, fullScreenGestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={auth.status === "authenticated"}>
          <Stack.Screen name="location-search" options={{ presentation: "modal", animation: "slide_from_bottom", animationDuration: 240, gestureEnabled: false }} />
          </Stack.Protected>

          <Stack.Protected guard={canEnterApp}>
          <Stack.Screen name="work-area" />
          {/* Core Hub & Tab Screens: Silky Cross-Fade (Eliminates harsh cuts & window jumps) */}
          <Stack.Screen name="(tabs)" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="provider-home" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="find-service" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="service-home" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="activity" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="find-work" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="provider-profile" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="seeker-profile" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="service-profile" options={{ animation: "fade", animationDuration: 200 }} />
          <Stack.Screen name="service-details" options={{ animation: "slide_from_left", animationDuration: 280 }} />
          <Stack.Screen name="service-search" options={{ animation: "slide_from_bottom", animationDuration: 420 }} />

          {/* Action & Creation Flows: Native Bottom Sheet Slide-Up */}
          <Stack.Screen
            name="create-service"
            options={{
              presentation: "modal",
              animation: "slide_from_bottom",
              animationDuration: 280,
              gestureDirection: "vertical",
            }}
          />
          <Stack.Screen
            name="post-work"
            options={{
              presentation: "modal",
              animation: "slide_from_bottom",
              animationDuration: 280,
            }}
          />
          <Stack.Screen
            name="location"
            options={{
              presentation: "modal",
              animation: "slide_from_bottom",
              animationDuration: 240,
            }}
          />
          {/* Detail Screens: Smooth Right Slide with Full-Screen Swipe-to-Back */}
          <Stack.Screen
            name="jobs/[id]"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="profile/[id]"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="notifications"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="rating-received"
            options={{
              presentation: "card",
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="settings"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="safety"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen name="jobs/new" />
          <Stack.Screen name="requests/[id]" />
          <Stack.Screen name="service-requests" />
          <Stack.Screen name="services/offer" />
          <Stack.Screen name="services/request" />
          <Stack.Screen name="review" />
          <Stack.Screen
            name="organization/manage"
            options={{
              animation: "slide_from_right",
              animationDuration: 260,
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
            }}
          />
          </Stack.Protected>
        </Stack>
      </View>
      {!isAuthRoute && segments[0] !== "location-onboarding" && <LocationSheet />}
      {showStartupSplash && (
        <SplashScreen
          isReady={firstRouteReady}
          onExitStart={() => {
            setSplashExiting(true);
          }}
          onComplete={() => {
            markStartupMilestone("first-screen-visible");
            setShowStartupSplash(false);
          }}
        />
      )}
    </View>
    </StartupSplashContext.Provider>
  );
}


interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("RootErrorBoundary caught fatal startup error:", error, errorInfo);
    reportCrash(error, { boundary: "RootErrorBoundary" });
  }

  handleRestart = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, backgroundColor: "#FAF8F2", justifyContent: "center", alignItems: "center", padding: 24 }}>
          <Text style={{ fontSize: 24, fontWeight: "bold", color: "#1A2421", marginBottom: 8, textAlign: "center" }}>
            Unable to start Bulao
          </Text>
          <Text style={{ fontSize: 14, color: "#6B7A6C", textAlign: "center", marginBottom: 20 }}>
            {this.state.error?.message || "An unexpected error occurred while launching the app."}
          </Text>
          <TouchableOpacity
            onPress={this.handleRestart}
            style={{ backgroundColor: "#176B58", paddingVertical: 12, paddingHorizontal: 24, borderRadius: 8 }}
          >
            <Text style={{ color: "#FAF8F2", fontWeight: "600", fontSize: 16 }}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function Layout() {
  const [fontsLoaded, fontError] = useFonts(appFonts);
  const fontsReady = fontsLoaded || fontError != null;
  const handleSessionTransition = useCallback(() => {
    void client.cancelQueries();
    client.clear();
  }, []);
  useEffect(() => {
    installGlobalCrashHandler();
    markStartupMilestone("root-mounted");
    void refreshAppAssets();
  }, []);
  return (
    <RootErrorBoundary>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <AppFontsContext.Provider value={fontsReady}>
          <LoginFontContext.Provider value={fontsReady}>
            <AuthProvider onSessionTransition={handleSessionTransition}>
              <QueryClientProvider client={client}>
                <AppContent />
              </QueryClientProvider>
            </AuthProvider>
          </LoginFontContext.Provider>
          </AppFontsContext.Provider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}


