import React, { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getLocalizedText, type CatalogueOption, type SupportedLanguage } from "@bulao/domain";
import { AnimatedPressable } from "./AnimatedPressable";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";

type Props = {
  visible: boolean;
  title: string;
  options: CatalogueOption[];
  selectedIds: string[];
  multi?: boolean;
  language: SupportedLanguage;
  searchPlaceholder?: string;
  doneLabel?: string;
  onSelect: (nextSelectedIds: string[]) => void;
  onClose: () => void;
};

export function SearchableOptionsSheet({
  visible,
  title,
  options,
  selectedIds,
  multi = true,
  language,
  searchPlaceholder = "Search...",
  doneLabel = "Done",
  onSelect,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const candidates = [opt.label[language], opt.label.en, opt.label.te, opt.label.hi, ...opt.aliases];
      return candidates.some((c) => c.toLowerCase().includes(q));
    });
  }, [options, query, language]);

  const handleToggle = (id: string) => {
    if (!multi) {
      onSelect([id]);
      onClose();
      return;
    }
    if (selectedIds.includes(id)) {
      onSelect(selectedIds.filter((x) => x !== id));
    } else {
      onSelect([...selectedIds, id]);
    }
  };

  const emptyLabel =
    language === "te"
      ? "సరిపోలే ఎంపికలు లేవు"
      : language === "hi"
        ? "कोई विकल्प नहीं मिला"
        : "No matching options";

  const doneButtonText =
    multi && selectedIds.length > 0 ? `${doneLabel} (${selectedIds.length})` : doneLabel;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 10) }]}>
        <View style={styles.headerCard}>
          <View style={styles.grabHandle} />
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            <AnimatedPressable
              onPress={onClose}
              scaleTo={0.95}
              accessibilityRole="button"
              accessibilityLabel={doneButtonText}
              style={styles.doneBtn}
            >
              <Text style={styles.doneText}>{doneButtonText}</Text>
            </AnimatedPressable>
          </View>
        </View>

        <View style={[styles.searchWrap, searchFocused && styles.searchWrapFocused]}>
          <Ionicons
            name="search"
            size={18}
            color={searchFocused ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder={searchPlaceholder}
            placeholderTextColor={POST_JOB_COLORS.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery("")}
              accessibilityRole="button"
              accessibilityLabel="Clear"
              style={styles.clearBtn}
            >
              <Ionicons name="close-circle" size={18} color={POST_JOB_COLORS.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24), paddingHorizontal: 16 }}
          renderItem={({ item }) => {
            const label = getLocalizedText(item.label, language);
            const selected = selectedIds.includes(item.id);
            return (
              <AnimatedPressable
                onPress={() => handleToggle(item.id)}
                scaleTo={0.985}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.optionRow, POST_JOB_SHADOWS.card, selected && styles.optionRowSelected]}
              >
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{label}</Text>
                <View style={[styles.checkCircle, selected && styles.checkCircleSelected]}>
                  <Ionicons
                    name={selected ? "checkmark" : "add"}
                    size={16}
                    color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.textMuted}
                  />
                </View>
              </AnimatedPressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="search-outline" size={28} color={POST_JOB_COLORS.textMuted} />
              <Text style={styles.emptyText}>{emptyLabel}</Text>
            </View>
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: POST_JOB_COLORS.background,
  },
  headerCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: POST_JOB_COLORS.border,
  },
  grabHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.borderStrong,
    marginTop: 4,
    marginBottom: 4,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    flex: 1,
  },
  doneBtn: {
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    paddingHorizontal: 16,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    justifyContent: "center",
    alignItems: "center",
  },
  doneText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    margin: 16,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
  },
  searchWrapFocused: {
    borderColor: POST_JOB_COLORS.primary,
  },
  searchInput: {
    flex: 1,
    fontSize: 15.5,
    color: POST_JOB_COLORS.textPrimary,
  },
  clearBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: POST_JOB_COLORS.surface,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    marginBottom: 8,
  },
  optionRowSelected: {
    borderColor: POST_JOB_COLORS.primary,
    borderWidth: 1.5,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  optionText: {
    fontSize: 15.5,
    color: POST_JOB_COLORS.textPrimary,
    flex: 1,
    paddingRight: 10,
  },
  optionTextSelected: {
    color: POST_JOB_COLORS.primaryDark,
    fontWeight: "700",
  },
  checkCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleSelected: {
    backgroundColor: POST_JOB_COLORS.primary,
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 8,
  },
  emptyText: {
    fontSize: 15,
    fontWeight: "500",
    color: POST_JOB_COLORS.textSecondary,
  },
});
