import { useEffect, useRef, useState } from "react";
import { Animated, View, Text, Pressable, StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors } from "../../../components/ui";
import type { ProfileRole } from "../types";

const ROLES: {
  id: ProfileRole;
  label: string;
  sublabel: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeColor: string;
  activeSurface: string;
}[] = [
  {
    id: "provider",
    label: "Hirer",
    sublabel: "Post & Hire",
    icon: "briefcase",
    activeColor: "#075B43",
    activeSurface: "#E8F4EC",
  },
  {
    id: "seeker",
    label: "Worker",
    sublabel: "Find Jobs",
    icon: "hammer",
    activeColor: "#075B43",
    activeSurface: "#E8F4EC",
  },
  {
    id: "service",
    label: "Service",
    sublabel: "Offer Skills",
    icon: "flash",
    activeColor: "#075B43",
    activeSurface: "#E8F4EC",
  },
];

export function RoleSwitcher({
  activeRole,
  onSelectRole,
  serviceCount = 0,
}: {
  activeRole: ProfileRole;
  onSelectRole: (role: ProfileRole) => void;
  serviceCount?: number;
}) {
  const [gridWidth, setGridWidth] = useState(0);
  const indicatorX = useRef(new Animated.Value(0)).current;
  const activeIndex = Math.max(0, ROLES.findIndex((item) => item.id === activeRole));
  const activeConfig = ROLES[activeIndex]!;
  const gap = 6;
  const containerPadding = 4;
  const tileWidth = gridWidth > 0 ? (gridWidth - gap * (ROLES.length - 1)) / ROLES.length : 0;

  useEffect(() => {
    if (!tileWidth) return;
    Animated.spring(indicatorX, {
      toValue: activeIndex * (tileWidth + gap),
      damping: 19,
      stiffness: 180,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, indicatorX, tileWidth]);

  return (
    <View style={styles.container}>
      <Text style={styles.sectionLabel}>VIEW PROFILE AS</Text>
      <View
        style={styles.tabsRow}
        onLayout={(event) => setGridWidth(event.nativeEvent.layout.width - containerPadding * 2)}
      >
        {tileWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeTile,
              {
                width: tileWidth,
                backgroundColor: activeConfig.activeSurface,
                borderColor: `${activeConfig.activeColor}35`,
                transform: [{ translateX: indicatorX }],
              },
            ]}
          />
        )}
        {ROLES.map((item) => {
          const isActive = item.id === activeRole;
          const showServiceBadge = item.id === "service" && serviceCount > 0;

          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${item.label} profile`}
              accessibilityState={{ selected: isActive }}
              onPress={() => onSelectRole(item.id)}
              style={[
                styles.tab,
                !isActive && styles.tabInactive,
              ]}
            >
              <View
                style={[
                  styles.selectDot,
                  isActive
                    ? { backgroundColor: item.activeColor, borderColor: item.activeColor }
                    : styles.selectDotInactive,
                ]}
              >
                {isActive && <Ionicons name="checkmark" size={9} color="#FFFFFF" />}
              </View>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: isActive ? "#FFFFFF" : "#F3F6F4" },
                ]}
              >
                <Ionicons name={item.icon} size={15} color={isActive ? item.activeColor : colors.muted} />
              </View>
              <View style={styles.labelCol}>
                <View style={styles.labelWithBadgeRow}>
                  <Text numberOfLines={1} style={[styles.tabLabel, isActive && { color: item.activeColor }]}>
                    {item.label}
                  </Text>
                  {showServiceBadge ? (
                    <View style={[styles.countPill, { backgroundColor: isActive ? "#FFFFFF" : "#FFF3D5" }]}>
                      <Text style={[styles.countPillText, { color: item.activeColor }]}>
                        {serviceCount > 99 ? "99+" : serviceCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text numberOfLines={1} style={[styles.tabSublabel, isActive && { color: item.activeColor }]}>
                  {item.sublabel}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 2,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.mutedLight,
    letterSpacing: 0.8,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  tabsRow: {
    position: "relative",
    flexDirection: "row",
    gap: 6,
    padding: 4,
    borderRadius: 16,
    backgroundColor: "#F1F5F3",
    borderWidth: 1,
    borderColor: "#E2EAE5",
    overflow: "visible",
  },
  activeTile: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    borderWidth: 1,
    borderRadius: 12,
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 62,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 12,
    zIndex: 1,
  },
  tabInactive: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5EBE7",
  },
  selectDot: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  selectDotInactive: {
    borderColor: "#CBD5CF",
    backgroundColor: "transparent",
  },
  labelCol: {
    alignItems: "center",
    maxWidth: "100%",
  },
  iconBox: { width: 28, height: 28, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tabLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.ink,
    flexShrink: 1,
  },
  tabSublabel: {
    fontSize: 10,
    fontWeight: "500",
    color: colors.mutedLight,
    marginTop: 1,
  },
  labelWithBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 1,
    justifyContent: "center",
  },
  countPill: {
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 6,
  },
  countPillText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#D97706",
  },
});
