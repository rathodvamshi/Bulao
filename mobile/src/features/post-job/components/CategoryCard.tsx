import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { SubcategoryDefinition, SupportedLanguage } from "@bulao/domain";
import { getLocalizedText } from "@bulao/domain";
import {
  getMappedIonicon,
  POST_JOB_COLORS,
  POST_JOB_LAYOUT,
  POST_JOB_SHADOWS,
} from "../tokens";
import { AnimatedPressable } from "./AnimatedPressable";

type Props = {
  item: SubcategoryDefinition;
  language: SupportedLanguage;
  selected: boolean;
  variant?: "grid" | "fullWidth";
  onSelect: (item: SubcategoryDefinition) => void;
};

export function CategoryCard({
  item,
  language,
  selected,
  variant = "grid",
  onSelect,
}: Props) {
  const title = getLocalizedText(item.name, language);
  const subtitle = getLocalizedText(item.subtitle, language);
  const iconName = getMappedIonicon(item.icon);

  if (variant === "fullWidth") {
    return (
      <AnimatedPressable
        onPress={() => onSelect(item)}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${subtitle}`}
        accessibilityState={{ selected }}
        scaleTo={0.98}
        style={[
          styles.cardBase,
          styles.fullWidthCard,
          selected ? [styles.cardSelected, POST_JOB_SHADOWS.selectedCard] : [styles.cardDefault, POST_JOB_SHADOWS.card],
        ]}
      >
        <View style={[styles.iconBox, selected ? styles.iconBoxSelected : styles.iconBoxDefault]}>
          <Ionicons
            name={iconName}
            size={POST_JOB_LAYOUT.iconSize}
            color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.primary}
          />
        </View>

        <View style={styles.fullWidthText}>
          <Text style={[styles.title, selected && styles.titleSelected]}>
            {title}
          </Text>
          <Text style={styles.subtitle}>
            {subtitle}
          </Text>
        </View>

        {selected ? (
          <Ionicons name="checkmark-circle" size={22} color={POST_JOB_COLORS.primary} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={POST_JOB_COLORS.textMuted} />
        )}
      </AnimatedPressable>
    );
  }

  return (
    <AnimatedPressable
      onPress={() => onSelect(item)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      accessibilityState={{ selected }}
      scaleTo={0.97}
      style={[
        styles.cardBase,
        styles.gridCard,
        selected ? [styles.cardSelected, POST_JOB_SHADOWS.selectedCard] : [styles.cardDefault, POST_JOB_SHADOWS.card],
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconBox, selected ? styles.iconBoxSelected : styles.iconBoxDefault]}>
          <Ionicons
            name={iconName}
            size={POST_JOB_LAYOUT.iconSize}
            color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.primary}
          />
        </View>

        {selected ? (
          <Ionicons name="checkmark-circle" size={22} color={POST_JOB_COLORS.primary} />
        ) : (
          <View style={styles.unselectedDot} />
        )}
      </View>

      <View style={styles.gridTextBlock}>
        <Text style={[styles.title, selected && styles.titleSelected]}>
          {title}
        </Text>
        <Text style={styles.subtitle}>
          {subtitle}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  cardBase: {
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    backgroundColor: POST_JOB_COLORS.surface,
    borderWidth: 1.5,
  },
  gridCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 138,
    padding: POST_JOB_LAYOUT.cardPadding,
    justifyContent: "space-between",
  },
  fullWidthCard: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    minHeight: 74,
    paddingHorizontal: POST_JOB_LAYOUT.cardPadding,
    paddingVertical: 14,
    gap: 14,
  },
  cardDefault: {
    borderColor: POST_JOB_COLORS.border,
  },
  cardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 2,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBoxDefault: {
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primarySoft,
  },
  iconBoxSelected: {
    backgroundColor: POST_JOB_COLORS.primary,
  },
  unselectedDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: POST_JOB_COLORS.borderStrong,
    marginTop: 2,
  },
  gridTextBlock: {
    gap: 3,
    minWidth: 0,
  },
  fullWidthText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    lineHeight: 21,
    flexShrink: 1,
  },
  titleSelected: {
    color: POST_JOB_COLORS.primaryDeep,
  },
  subtitle: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 18,
    flexShrink: 1,
  },
});
