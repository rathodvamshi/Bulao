import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { AnimatedPressable } from "./AnimatedPressable";

type Props = {
  primaryLabel: string;
  onPrimaryPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  errorMessage?: string | null;
  summaryHint?: string | null;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  showForwardArrow?: boolean;
};

export function StickyFooter({
  primaryLabel,
  onPrimaryPress,
  disabled = false,
  loading = false,
  errorMessage,
  summaryHint,
  secondaryLabel,
  onSecondaryPress,
  showForwardArrow = true,
}: Props) {
  const insets = useSafeAreaInsets();
  const isDisabled = disabled || loading;

  return (
    <View
      style={[
        styles.container,
        POST_JOB_SHADOWS.stickyFooter,
        { paddingBottom: Math.max(insets.bottom, 14) },
      ]}
    >
      {errorMessage ? (
        <View style={styles.errorBox} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={18} color={POST_JOB_COLORS.error} />
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : summaryHint ? (
        <View style={styles.hintRow}>
          <Ionicons name="sparkles-outline" size={14} color={POST_JOB_COLORS.primary} />
          <Text style={styles.hintText} numberOfLines={1}>
            {summaryHint}
          </Text>
        </View>
      ) : null}

      <View style={styles.row}>
        {secondaryLabel && onSecondaryPress ? (
          <AnimatedPressable
            onPress={onSecondaryPress}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={secondaryLabel}
            scaleTo={0.97}
            style={styles.secondaryBtn}
          >
            <Ionicons name="arrow-back" size={17} color={POST_JOB_COLORS.textPrimary} />
            <Text style={styles.secondaryText}>{secondaryLabel}</Text>
          </AnimatedPressable>
        ) : null}

        <AnimatedPressable
          onPress={onPrimaryPress}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={primaryLabel}
          accessibilityState={{ disabled: isDisabled, busy: loading }}
          style={[
            styles.primaryBtn,
            !isDisabled ? [styles.primaryEnabled, POST_JOB_SHADOWS.primaryButton] : styles.primaryDisabled,
          ]}
          scaleTo={0.98}
        >
          {loading ? (
            <ActivityIndicator color={POST_JOB_COLORS.white} />
          ) : (
            <View style={styles.btnInner}>
              <Text style={[styles.primaryText, isDisabled && styles.primaryTextDisabled]}>
                {primaryLabel}
              </Text>
              {showForwardArrow ? (
                <Ionicons
                  name="arrow-forward"
                  size={18}
                  color={isDisabled ? POST_JOB_COLORS.textMuted : POST_JOB_COLORS.white}
                />
              ) : null}
            </View>
          )}
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    backgroundColor: POST_JOB_COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: POST_JOB_COLORS.border,
    paddingHorizontal: POST_JOB_LAYOUT.screenPadding,
    paddingTop: 12,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: POST_JOB_COLORS.errorBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  hintText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  secondaryBtn: {
    flexDirection: "row",
    gap: 6,
    minHeight: POST_JOB_LAYOUT.buttonHeight,
    minWidth: 108,
    paddingHorizontal: 18,
    borderRadius: POST_JOB_LAYOUT.buttonRadius,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    fontSize: 15.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  primaryBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: POST_JOB_LAYOUT.buttonHeight,
    borderRadius: POST_JOB_LAYOUT.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  primaryEnabled: {
    backgroundColor: POST_JOB_COLORS.primaryDeep,
  },
  primaryDisabled: {
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  btnInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: {
    fontSize: 16,
    fontWeight: "600",
    color: POST_JOB_COLORS.white,
    letterSpacing: 0.1,
  },
  primaryTextDisabled: {
    color: POST_JOB_COLORS.textMuted,
  },
});
