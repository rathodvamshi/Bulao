import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { triggerSmoothLayoutTransition } from "./AnimatedPressable";

type Props = {
  title: string;
  subtitle?: string;
  summaryText?: string;
  badgeText?: string;
  badgeTone?: "required" | "optional";
  iconName?: keyof typeof Ionicons.glyphMap;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  children: React.ReactNode;
};

export function QuestionSection({
  title,
  subtitle,
  summaryText,
  badgeText,
  badgeTone = "optional",
  iconName,
  collapsible = false,
  defaultExpanded = true,
  children,
}: Props) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const toggle = () => {
    triggerSmoothLayoutTransition();
    setExpanded((v) => !v);
  };

  const HeaderContent = (
    <View style={styles.headerRow}>
      <View style={styles.headerLeft}>
        {iconName ? (
          <View style={styles.iconBadge}>
            <Ionicons name={iconName} size={20} color={POST_JOB_COLORS.primary} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{title}</Text>
            {badgeText ? (
              <View
                style={[
                  styles.badgePill,
                  badgeTone === "required" ? styles.badgeRequired : styles.badgeOptional,
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    badgeTone === "required" ? styles.badgeTextRequired : styles.badgeTextOptional,
                  ]}
                >
                  {badgeText}
                </Text>
              </View>
            ) : null}
          </View>

          {!expanded && summaryText ? (
            <View style={styles.summaryPill}>
              <Text style={styles.summaryText} numberOfLines={1}>
                {summaryText}
              </Text>
            </View>
          ) : subtitle ? (
            <Text style={styles.subtitle}>{subtitle}</Text>
          ) : null}
        </View>
      </View>
      {collapsible ? (
        <View style={styles.chevronCircle}>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color={POST_JOB_COLORS.textSecondary}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.card, POST_JOB_SHADOWS.card]}>
      {collapsible ? (
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded }}
          style={({ pressed }) => [styles.headerTouchable, pressed && { opacity: 0.78 }]}
        >
          {HeaderContent}
        </Pressable>
      ) : (
        HeaderContent
      )}

      {expanded ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: POST_JOB_LAYOUT.cardPadding,
  },
  headerTouchable: {
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    justifyContent: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  badgeRequired: {
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  badgeOptional: {
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
  badgeTextRequired: {
    color: POST_JOB_COLORS.primaryDark,
  },
  badgeTextOptional: {
    color: POST_JOB_COLORS.textMuted,
  },
  subtitle: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 2,
  },
  summaryPill: {
    alignSelf: "flex-start",
    marginTop: 4,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  summaryText: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.primaryDark,
    fontWeight: "600",
  },
  chevronCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: POST_JOB_COLORS.surfaceMuted,
    gap: 14,
  },
});
