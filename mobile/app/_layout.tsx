import { useFonts } from "expo-font";
import { AppFontsContext, appFonts } from "../src/components/AppText";
import "../global.css";
import { Stack, useRootNavigationState, useSegments } from "expo-router";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, useContext, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { AppState, View, Text, TouchableOpacity, ActivityIndicator } from "react-native";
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
import { SplashScreen } from "../src/components/SplashScreen";
import { PushNotificationsManager } from "../src/notifications/PushNotificationsManager";
import { isValidLocation, useLocation } from "../src/store/location";
import { useJobsNotification } from "../src/store/jobsNotification";
import { refreshSession } from "../src/auth/authService";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // A backend 5xx usually signals a server/schema problem; replaying the same
      // request immediately only creates duplicate failures. Keep one retry for
      // network and rate-limit errors, where another attempt can help.
      retry: (failureCount, error) => {
        const status = (error as { status?: number }).status;
        if (status !== undefined && status >= 400 && status !== 408 && status !== 429) return false;
        if (status !== undefined && status >= 500) return false;
        return failureCount < 1;
      },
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
  const isAuthRoute = segments[0] === "auth";
  const firstRouteReady =
    navigationState?.key != null &&
    segments.length > 0 &&
    segments[0] !== "index" &&
    (auth.status !== "bootstrapping" || Boolean(auth.error)) &&
    fontsLoaded;
  const authRef = useRef(auth);

  useEffect(() => {
    focusManager.setEventListener((handleFocus) => {
      const subscription = AppState.addEventListener("change", (state) => {
        handleFocus(state === "active");
      });
      return () => subscription.remove();
    });
  }, []);
  
  // Keep ref up to date
  useEffect(() => {
    authRef.current = auth;
  }, [auth]);

  // The API rejects revoked tokens immediately. This heartbeat also signs an
  // idle device out shortly after another device replaces its session.
  useEffect(() => {
    const token = auth.status === "authenticated" ? auth.session?.token : null;
    if (!token) return;

    let mounted = true;
    let checking = false;
    const validateCurrentSession = async () => {
      if (!mounted || checking || AppState.currentState !== "active") return;
      checking = true;
      try {
        const result = await refreshSession(token);
        if (!mounted || result.valid) return;
        const code = result.error?.code;
        if (code !== "AUTH_REQUIRED" && code !== "SESSION_INVALID" && code !== "SESSION_EXPIRED") return;
        const currentAuth = authRef.current;
        if (currentAuth.status === "authenticated" && currentAuth.session?.token === token) {
          void currentAuth.logout();
        }
      } finally {
        checking = false;
      }
    };

    void validateCurrentSession();
    const interval = setInterval(() => void validateCurrentSession(), 600_000);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void validateCurrentSession();
    });
    return () => {
      mounted = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [auth.status, auth.session?.token]);

  useEffect(() => {
    if (auth.status !== "bootstrapping") markStartupMilestone("auth-bootstrap-complete");
  }, [auth.status]);

  // Setup handlers ONCE on mount
  useEffect(() => {
    setAuthExpiredHandler(() => {
      console.log('API client: Session expired, logging out');
      void authRef.current.logout();
    });
  }, []);

  const lastUserIdRef = useRef<string | null>(auth.user?.id || null);
  useEffect(() => {
    const currentUserId = auth.user?.id || null;
    if (lastUserIdRef.current && lastUserIdRef.current !== currentUserId) {
      console.log('User changed from', lastUserIdRef.current, 'to', currentUserId, '- clearing QueryClient cache');
      void client.cancelQueries();
      client.clear();
    }
    lastUserIdRef.current = currentUserId;
  }, [auth.user?.id]);

  useEffect(() => {
    if (auth.status === 'unauthenticated') {
      useLocation.getState().setActiveUser(null);
      void client.cancelQueries();
      client.clear();
    }
  }, [auth.status]);

  return (
    <View style={{ flex: 1 }}>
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
          {/* Root bootstrap and recovery flows stay reachable before the app gate. */}
          <Stack.Screen name="index" options={{ animation: "none" }} />
          <Stack.Screen name="auth" options={{ presentation: "modal", animation: "slide_from_bottom", animationDuration: 280 }} />
          <Stack.Protected guard={auth.status === "authenticated" && !canEnterApp}>
          <Stack.Screen name="location-onboarding" options={{ animation: "none", gestureEnabled: false, fullScreenGestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Screen name="location-search" options={{ presentation: "modal", animation: "slide_from_bottom", animationDuration: 240, gestureEnabled: false }} />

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
          </Stack.Protected>
        </Stack>
      </View>
      {!isAuthRoute && segments[0] !== "location-onboarding" && <LocationSheet />}
      {showStartupSplash && (
        <SplashScreen
          isReady={firstRouteReady}
          onComplete={() => {
            markStartupMilestone("first-screen-visible");
            setShowStartupSplash(false);
          }}
        />
      )}
    </View>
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
            <AuthProvider>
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


