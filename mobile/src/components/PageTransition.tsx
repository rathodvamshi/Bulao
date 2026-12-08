import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, ViewStyle } from "react-native";

interface PageTransitionProps {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  duration?: number;
  initialY?: number;
  skipAnimation?: boolean;
}

/**
 * PageTransition provides a silky-smooth, 60 FPS GPU-accelerated
 * entrance animation (soft fade + subtle upward glide) when a screen mounts
 * for the first time without cached data.
 */
export function PageTransition({
  children,
  style,
  duration = 170,
  initialY = 6,
  skipAnimation = false,
}: PageTransitionProps) {
  const opacity = useRef(new Animated.Value(skipAnimation ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(skipAnimation ? 0 : initialY)).current;

  useEffect(() => {
    if (skipAnimation) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        friction: 8.5,
        tension: 90,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, translateY, duration, skipAnimation]);

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity,
          transform: [{ translateY }],
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
