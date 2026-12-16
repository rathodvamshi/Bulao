import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SupportedLanguage } from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { AnimatedPressable } from "./AnimatedPressable";
import { POST_JOB_COLORS, POST_JOB_LAYOUT } from "../tokens";

const SEGMENT_EASE = Easing.bezier(0.22, 1, 0.36, 1);

function ProgressSegment({
  active,
  reduceMotion,
}: {
  active: boolean;
  reduceMotion: boolean;
}) {
  const fillAnim = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    fillAnim.stopAnimation();
    if (reduceMotion) {
      fillAnim.setValue(active ? 1 : 0);
      return;
    }
    Animated.timing(fillAnim, {
      toValue: active ? 1 : 0,
      duration: 260,
      easing: SEGMENT_EASE,
      useNativeDriver: false,
    }).start();
  }, [active, reduceMotion, fillAnim]);

  const fillWidth = fillAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <View style={styles.segmentTrack}>
      <Animated.View style={[styles.segmentFill, { width: fillWidth }]} />
    </View>
  );
}

type Props = {
  stage: number;
  totalSteps?: number;
  mode: "create" | "edit" | "repost";
  onBack?: () => void;
  onJumpToStage?: (target: 1 | 2 | 3) => void;
  onSaveAndExit: () => void;
  onLanguageChange?: (lang: SupportedLanguage) => void;
  showSaveExit?: boolean;
};

export function PostingHeader({
  stage,
  totalSteps = 3,
  mode,
  onSaveAndExit,
  showSaveExit = true,
}: Props) {
  const insets = useSafeAreaInsets();
  const { language, strings } = usePostJobStrings();
  const [reduceMotion, setReduceMotion] = useState(false);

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

  const headerTitle =
    mode === "edit"
      ? strings.header.editTitle
      : mode === "repost"
        ? strings.header.repostTitle
        : strings.header.postTitle;

  const exitLabel =
    language === "te" ? "నిష్క్రమించు" : language === "hi" ? "बाहर निकलें" : "Exit";

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 10) }]}>
      <View style={styles.topRow}>
        <Text style={styles.titleText} numberOfLines={1}>
          {headerTitle}
        </Text>

        {showSaveExit ? (
          <AnimatedPressable
            onPress={onSaveAndExit}
            accessibilityRole="button"
            accessibilityLabel={exitLabel}
            scaleTo={0.95}
            style={styles.exitBtn}
          >
            <View style={styles.exitInner}>
              <Ionicons name="close" size={16} color={POST_JOB_COLORS.error} />
              <Text style={styles.exitText}>{exitLabel}</Text>
            </View>
          </AnimatedPressable>
        ) : null}
      </View>

      <View
        style={[styles.segmentsRow, totalSteps > 4 && styles.segmentsRowCompact]}
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 1, max: totalSteps, now: stage }}
      >
        {Array.from({ length: totalSteps }, (_, idx) => idx + 1).map((segment) => {
          const active = segment <= stage;
          return (
            <ProgressSegment
              key={segment}
              active={active}
              reduceMotion={reduceMotion}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: POST_JOB_LAYOUT.screenPadding,
    paddingBottom: 10,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
  },
  titleText: {
    flex: 1,
    minWidth: 0,
    fontSize: 19,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  exitBtn: {
    flexShrink: 0,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
    justifyContent: "center",
    alignItems: "center",
  },
  exitInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  exitText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.error,
  },
  segmentsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  segmentsRowCompact: {
    gap: 5,
  },
  segmentTrack: {
    flex: 1,
    height: 3.5,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.borderStrong,
    overflow: "hidden",
  },
  segmentFill: {
    height: "100%",
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.primary,
  },
});
