import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePostJobStrings } from "../../../i18n";
import { AnimatedPressable } from "./AnimatedPressable";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";

type Props = {
  kind: "published" | "pending_review" | "updated";
  jobTitle: string;
  onViewJob: () => void;
  onGoDashboard: () => void;
  onPostAnother: () => void;
};

export function JobPostSuccessView({
  kind,
  jobTitle,
  onViewJob,
  onGoDashboard,
  onPostAnother,
}: Props) {
  const insets = useSafeAreaInsets();
  const { language, strings } = usePostJobStrings();

  const isReview = kind === "pending_review";
  const title = isReview
    ? strings.success.reviewTitle
    : kind === "updated"
      ? strings.success.updatedTitle
      : strings.success.publishedTitle;
  const body = isReview
    ? strings.success.reviewBody
    : kind === "updated"
      ? strings.success.updatedBody
      : strings.success.publishedBody;

  const statusBadge = isReview
    ? language === "te"
      ? "సమీక్షలో ఉంది"
      : language === "hi"
        ? "समीक्षा में"
        : "Under Review"
    : kind === "updated"
      ? language === "te"
        ? "నవీకరించబడింది"
        : language === "hi"
          ? "अपडेट हो गया"
          : "Updated"
      : language === "te"
        ? "ఇప్పుడు లైవ్‌లో ఉంది"
        : language === "hi"
          ? "अभी लाइव है"
          : "Live Now";

  const iconScale = useRef(new Animated.Value(0.75)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const contentTranslate = useRef(new Animated.Value(18)).current;
  const actionsTranslate = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return;
        if (reduced) {
          iconScale.setValue(1);
          iconOpacity.setValue(1);
          contentTranslate.setValue(0);
          actionsTranslate.setValue(0);
          return;
        }
        Animated.parallel([
          Animated.spring(iconScale, {
            toValue: 1,
            friction: 7,
            tension: 120,
            useNativeDriver: true,
          }),
          Animated.timing(iconOpacity, {
            toValue: 1,
            duration: 240,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(contentTranslate, {
            toValue: 0,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(actionsTranslate, {
            toValue: 0,
            duration: 300,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {
        iconScale.setValue(1);
        iconOpacity.setValue(1);
        contentTranslate.setValue(0);
        actionsTranslate.setValue(0);
      });
    return () => {
      active = false;
    };
  }, [actionsTranslate, contentTranslate, iconOpacity, iconScale]);

  return (
    <View
      style={[
        styles.root,
        { paddingTop: Math.max(insets.top, 28), paddingBottom: Math.max(insets.bottom, 24) },
      ]}
    >
      <Animated.View
        style={[
          styles.content,
          {
            opacity: iconOpacity,
            transform: [{ translateY: contentTranslate }],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.haloOuter,
            isReview ? styles.haloReview : styles.haloSuccess,
            { transform: [{ scale: iconScale }] },
          ]}
        >
          <View style={[styles.iconCircle, isReview ? styles.iconReview : styles.iconSuccess]}>
            <Ionicons
              name={isReview ? "time-outline" : "checkmark-circle"}
              size={52}
              color={isReview ? POST_JOB_COLORS.warning : POST_JOB_COLORS.primary}
            />
          </View>
        </Animated.View>

        <View style={[styles.statusPill, isReview ? styles.statusReview : styles.statusLive]}>
          <Ionicons
            name={isReview ? "shield-half-outline" : "radio-button-on"}
            size={13}
            color={isReview ? POST_JOB_COLORS.warning : POST_JOB_COLORS.primaryDark}
          />
          <Text style={[styles.statusText, isReview ? styles.statusTextReview : styles.statusTextLive]}>
            {statusBadge}
          </Text>
        </View>

        <Text style={styles.title}>{title}</Text>

        <View style={[styles.jobSummaryCard, POST_JOB_SHADOWS.card]}>
          <Text style={styles.jobTitle} numberOfLines={3}>
            {jobTitle}
          </Text>
        </View>

        <Text style={styles.body}>{body}</Text>
      </Animated.View>

      <Animated.View
        style={[
          styles.actions,
          {
            opacity: iconOpacity,
            transform: [{ translateY: actionsTranslate }],
          },
        ]}
      >
        <AnimatedPressable
          onPress={onViewJob}
          scaleTo={0.97}
          accessibilityRole="button"
          style={[styles.primaryBtn, POST_JOB_SHADOWS.primaryButton]}
        >
          <Ionicons name="eye-outline" size={20} color={POST_JOB_COLORS.white} />
          <Text style={styles.primaryText}>{strings.success.viewJobBtn}</Text>
        </AnimatedPressable>

        <AnimatedPressable
          onPress={onGoDashboard}
          scaleTo={0.97}
          accessibilityRole="button"
          style={[styles.secondaryBtn, POST_JOB_SHADOWS.card]}
        >
          <Text style={styles.secondaryText}>{strings.success.dashboardBtn}</Text>
        </AnimatedPressable>

        <AnimatedPressable
          onPress={onPostAnother}
          scaleTo={0.97}
          accessibilityRole="button"
          style={styles.ghostBtn}
        >
          <Ionicons name="add-circle-outline" size={18} color={POST_JOB_COLORS.primary} />
          <Text style={styles.ghostText}>{strings.success.postAnotherBtn}</Text>
        </AnimatedPressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: POST_JOB_LAYOUT.screenPadding,
    justifyContent: "space-between",
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 14,
  },
  haloOuter: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  haloSuccess: {
    backgroundColor: "#DCFCE7",
  },
  haloReview: {
    backgroundColor: "#FEF3C7",
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  iconSuccess: {
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  iconReview: {
    backgroundColor: POST_JOB_COLORS.warningBg,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
  },
  statusLive: {
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  statusReview: {
    backgroundColor: POST_JOB_COLORS.warningBg,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  statusTextLive: {
    color: POST_JOB_COLORS.primaryDark,
  },
  statusTextReview: {
    color: POST_JOB_COLORS.warning,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    textAlign: "center",
    letterSpacing: -0.3,
  },
  jobSummaryCard: {
    width: "100%",
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  jobTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
    textAlign: "center",
    lineHeight: 22,
  },
  body: {
    fontSize: 15,
    color: POST_JOB_COLORS.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    paddingHorizontal: 8,
  },
  actions: {
    gap: 10,
  },
  primaryBtn: {
    flexDirection: "row",
    gap: 8,
    height: POST_JOB_LAYOUT.buttonHeight,
    borderRadius: POST_JOB_LAYOUT.buttonRadius,
    backgroundColor: POST_JOB_COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    fontSize: 16,
    fontWeight: "700",
    color: POST_JOB_COLORS.white,
  },
  secondaryBtn: {
    height: POST_JOB_LAYOUT.buttonHeight,
    borderRadius: POST_JOB_LAYOUT.buttonRadius,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    fontSize: 16,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  ghostBtn: {
    flexDirection: "row",
    gap: 6,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostText: {
    fontSize: 15,
    fontWeight: "600",
    color: POST_JOB_COLORS.primary,
  },
});
