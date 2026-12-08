import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth";
import { prefetchProfile } from "../api/queryConfig";
import { tabBarHiddenProgress } from "../navigation/tabBarMotion";

const BAR_WIDTH = 204;
const BAR_HEIGHT = 58;
const BAR_GUTTER = 6;

export type FloatingTabBarProps = {
  state: { index: number; routes: Array<{ key: string; name: string; params?: object }> };
  descriptors: Record<string, { options: {
    href?: string | null;
    title?: string;
    tabBarLabel?: string | ((props: { focused: boolean; color: string; position: "below" | "beside"; children: string }) => ReactNode);
    tabBarIcon?: (props: { focused: boolean; color: string; size: number }) => ReactNode;
    tabBarAccessibilityLabel?: string;
    tabBarButtonTestID?: string;
  } }>;
  navigation: {
    emit: (event: { type: string; target: string; canPreventDefault?: boolean }) => { defaultPrevented: boolean };
    navigate: (name: string, params?: object) => void;
  };
  fontsLoaded: boolean;
};

export function FloatingTabBar({ state, descriptors, navigation, fontsLoaded }: FloatingTabBarProps) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { session, user } = useAuth();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(BAR_WIDTH, Math.max(0, screenWidth - 32));
  const inset = (screenWidth - width) / 2;
  const routes = useMemo(
    () => state.routes.filter((route) => route.name === "index" || route.name === "profile"),
    [state.routes],
  );
  const activeRoute = state.routes[state.index];
  const activeIndex = Math.max(0, routes.findIndex((route) => route.key === activeRoute?.key));
  const itemWidth = (width - BAR_GUTTER * 2) / Math.max(routes.length, 1);
  const indicatorX = useRef(new Animated.Value(activeIndex * itemWidth)).current;
  const tuckedY = tabBarHiddenProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 90] });
  const barOpacity = tabBarHiddenProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  useEffect(() => {
    Animated.spring(indicatorX, {
      toValue: activeIndex * itemWidth,
      damping: 20,
      stiffness: 190,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, indicatorX, itemWidth]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.positioner,
        { left: inset, right: inset, bottom: Math.max(insets.bottom, 12), width },
        { opacity: barOpacity, transform: [{ translateY: tuckedY }] },
      ]}
    >
      <View style={styles.bar}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeIndicator,
            { width: itemWidth, transform: [{ translateX: indicatorX }] },
          ]}
        />
        {routes.map((route) => {
          const routeIndex = state.routes.findIndex((item) => item.key === route.key);
          const focused = state.index === routeIndex;
          const options = descriptors[route.key]?.options;
          if (!options) return null;
          const color = focused ? "#005C40" : "#75827B";
          const label = typeof options.tabBarLabel === "string"
            ? options.tabBarLabel
            : options.title ?? route.name;
          const icon = options.tabBarIcon?.({ focused, color, size: 20 });

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              testID={options.tabBarButtonTestID}
              onPressIn={() => {
                if (!focused && route.name === "profile") {
                  prefetchProfile(queryClient, {
                    userId: user?.id || session?.userId || null,
                    token: session?.token || null,
                    role: "account",
                  });
                }
              }}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
              }}
              onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
              style={[styles.item, { width: itemWidth }]}
            >
              {icon}
              <Text numberOfLines={1} style={[styles.label, { color, fontFamily: fontsLoaded ? "Bulao-SemiBold" : undefined }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  positioner: { position: "absolute", height: BAR_HEIGHT },
  bar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "stretch",
    padding: BAR_GUTTER,
    overflow: "hidden",
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "#E1E9E3",
    backgroundColor: "#FFFFFF",
    elevation: 12,
    shadowColor: "#123B2B",
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  activeIndicator: {
    position: "absolute",
    left: BAR_GUTTER,
    top: BAR_GUTTER,
    bottom: BAR_GUTTER,
    borderRadius: 24,
    backgroundColor: "#E7F3EC",
  },
  item: { alignItems: "center", justifyContent: "center", gap: 1, zIndex: 1 },
  label: { fontSize: 10, letterSpacing: -0.1, fontWeight: "600" },
});
