import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { POST_JOB_COLORS, POST_JOB_LAYOUT } from "../tokens";
import { AnimatedPressable } from "./AnimatedPressable";

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  iconName?: keyof typeof Ionicons.glyphMap;
  fullWidth?: boolean;
};

export function SelectionChip({
  label,
  selected,
  onPress,
  disabled = false,
  iconName,
  fullWidth = false,
}: Props) {
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      scaleTo={0.96}
      style={[
        styles.chip,
        fullWidth && styles.chipFullWidth,
        selected ? styles.chipSelected : styles.chipUnselected,
        disabled && styles.chipDisabled,
      ]}
    >
      <View style={styles.inner}>
        {iconName ? (
          <Ionicons
            name={iconName}
            size={18}
            color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.textSecondary}
          />
        ) : null}
        <Text
          style={[styles.label, selected ? styles.labelSelected : styles.labelUnselected]}
          numberOfLines={2}
        >
          {label}
        </Text>
        {selected ? (
          <Ionicons name="checkmark-circle" size={18} color={POST_JOB_COLORS.white} />
        ) : null}
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    justifyContent: "center",
  },
  chipFullWidth: {
    width: "100%",
  },
  chipSelected: {
    backgroundColor: POST_JOB_COLORS.primaryDark,
    borderColor: POST_JOB_COLORS.primaryDeep,
  },
  chipUnselected: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderColor: POST_JOB_COLORS.border,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  label: {
    fontSize: 14.5,
    fontWeight: "500",
    flexShrink: 1,
  },
  labelSelected: {
    color: POST_JOB_COLORS.white,
    fontWeight: "700",
  },
  labelUnselected: {
    color: POST_JOB_COLORS.textPrimary,
  },
});
