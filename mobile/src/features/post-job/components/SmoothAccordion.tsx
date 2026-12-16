import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { POST_JOB_COLORS } from "../tokens";

const SILKY_EASE_OPEN = Easing.bezier(0.22, 1, 0.36, 1);
const SILKY_EASE_CLOSE = Easing.bezier(0.4, 0, 0.2, 1);

type SmoothAccordionProps = {
  expanded: boolean;
  children: React.ReactNode;
};

/**
 * Silky-smooth accordion with measured height interpolation, subtle slide,
 * and opacity fade so expanding/collapsing sections never spike or snap.
 */
export function SmoothAccordion({ expanded, children }: SmoothAccordionProps) {
  const [contentHeight, setContentHeight] = useState(0);
  const [shouldRender, setShouldRender] = useState(expanded);
  const [settledOpen, setSettledOpen] = useState(expanded);
  const [reduceMotion, setReduceMotion] = useState(false);

  const progressAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  useEffect(() => {
    if (expanded) {
      setShouldRender(true);
      if (reduceMotion) {
        progressAnim.setValue(1);
        setSettledOpen(true);
        return;
      }
      setSettledOpen(false);
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: 280,
        easing: SILKY_EASE_OPEN,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) {
          setSettledOpen(true);
        }
      });
    } else {
      setSettledOpen(false);
      if (reduceMotion || contentHeight === 0) {
        progressAnim.setValue(0);
        setShouldRender(false);
        return;
      }
      Animated.timing(progressAnim, {
        toValue: 0,
        duration: 230,
        easing: SILKY_EASE_CLOSE,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) {
          setShouldRender(false);
        }
      });
    }
  }, [expanded, reduceMotion, progressAnim, contentHeight]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const h = Math.ceil(e.nativeEvent.layout.height);
    if (h > 0 && Math.abs(h - contentHeight) > 1) {
      setContentHeight(h);
    }
  };

  if (!shouldRender && !expanded) {
    return null;
  }

  const animatedHeight =
    settledOpen && expanded
      ? undefined
      : contentHeight > 0
        ? progressAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0, contentHeight],
          })
        : undefined;

  const animatedOpacity = progressAnim.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0.55, 1],
  });

  const animatedTranslateY = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-6, 0],
  });

  return (
    <Animated.View
      style={[
        styles.clip,
        {
          height: animatedHeight,
          opacity: animatedOpacity,
        },
      ]}
    >
      <Animated.View
        onLayout={handleLayout}
        style={[
          settledOpen && expanded ? styles.natural : styles.measured,
          { transform: [{ translateY: animatedTranslateY }] },
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export function SmoothChevron({ expanded }: { expanded: boolean }) {
  const rotateAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(rotateAnim, {
      toValue: expanded ? 1 : 0,
      duration: 240,
      easing: SILKY_EASE_OPEN,
      useNativeDriver: true,
    }).start();
  }, [expanded, rotateAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });

  return (
    <Animated.View style={{ transform: [{ rotate: spin }] }}>
      <Ionicons name="chevron-down" size={18} color={POST_JOB_COLORS.textSecondary} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    width: "100%",
    overflow: "hidden",
  },
  natural: {
    width: "100%",
  },
  measured: {
    width: "100%",
    position: "relative",
  },
});
