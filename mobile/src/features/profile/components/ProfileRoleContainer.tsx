import { useEffect, useRef, type ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";
import type { ProfileRole } from "../types";

const ROLE_ORDER: ProfileRole[] = ["provider", "seeker", "service"];

export type ProfileRoleContainerProps = {
  activeRole: ProfileRole;
  switcher: ReactNode;
  notice?: ReactNode;
  children: ReactNode;
};

export function ProfileRoleContainer({
  activeRole,
  switcher,
  notice,
  children,
}: ProfileRoleContainerProps) {
  const prevIndexRef = useRef(Math.max(0, ROLE_ORDER.indexOf(activeRole)));
  const slideXAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const currentIndex = Math.max(0, ROLE_ORDER.indexOf(activeRole));
    const direction = currentIndex >= prevIndexRef.current ? 1 : -1;
    prevIndexRef.current = currentIndex;

    slideXAnim.setValue(direction * 32);
    fadeAnim.setValue(0.25);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(slideXAnim, {
        toValue: 0,
        tension: 65,
        friction: 10,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeRole, fadeAnim, slideXAnim]);

  return (
    <View style={styles.masterBox}>
      {/* ── Top Header Section: Role Switcher ── */}
      <View style={styles.switcherSection}>
        {switcher}
      </View>

      {/* ── Optional Quick Notice (e.g. Published Services Live) ── */}
      {notice ? <View style={styles.noticeSlot}>{notice}</View> : null}

      {/* ── Animated Role Content Slot (Directional Sliding Window Track) ── */}
      <Animated.View
        style={[
          styles.contentSlot,
          {
            opacity: fadeAnim,
            transform: [{ translateX: slideXAnim }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  masterBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#E2EAE5",
    overflow: "hidden",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    marginVertical: 4,
  },
  switcherSection: {
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 6,
  },
  noticeSlot: {
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  contentSlot: {
    paddingHorizontal: 12,
    paddingBottom: 16,
    gap: 14,
  },
});
