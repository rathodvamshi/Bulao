import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  SUBCATEGORIES,
  SUBCATEGORY_BY_ID,
  searchCatalogueSubcategories,
  type SubcategoryDefinition,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { refreshJobCatalogueInBackground } from "../api/catalogueCache";
import { CategoryCard } from "../components/CategoryCard";
import { StickyFooter } from "../components/StickyFooter";
import { useJobDraftStore } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT } from "../tokens";
import { usePostJobResponsive } from "../responsive";

type Props = {
  onBack?: () => void;
  onNext: () => void;
};

export function CategoryScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const { width, fontScale } = responsive;
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const selectedId = useJobDraftStore((s) => s.selectedSubcategoryId);
  const setSubcategory = useJobDraftStore((s) => s.setSubcategory);
  const validateStage = useJobDraftStore((s) => s.validateStage);
  const errors = useJobDraftStore((s) => s.errors);

  useEffect(() => {
    void refreshJobCatalogueInBackground();
  }, []);

  const searchResults = useMemo(() => {
    return searchCatalogueSubcategories(query, language);
  }, [query, language]);

  const primaryMatches = useMemo(() => {
    return searchResults.filter((m) => m.subcategory.id !== "other-role");
  }, [searchResults]);

  const otherWorkItem = useMemo(() => {
    const matchedOther = searchResults.find((m) => m.subcategory.id === "other-role");
    if (matchedOther) return matchedOther.subcategory;
    if (query.trim().length === 0 || searchResults.length === 0) {
      return SUBCATEGORY_BY_ID.get("other-role") ?? SUBCATEGORIES[SUBCATEGORIES.length - 1] ?? null;
    }
    return null;
  }, [searchResults, query]);

  const handleSelect = (item: SubcategoryDefinition) => {
    setSubcategory(item.id);
  };

  const handleContinue = () => {
    const issues = validateStage(1);
    if (issues.length === 0 && selectedId) {
      onNext();
    }
  };

  const singleColumn = width < 360 || fontScale >= 1.35;
  const rows: Array<typeof primaryMatches> = [];
  if (singleColumn) {
    for (const match of primaryMatches) {
      rows.push([match]);
    }
  } else {
    for (let i = 0; i < primaryMatches.length; i += 2) {
      rows.push(primaryMatches.slice(i, i + 2));
    }
  }

  const stepLabel = strings.header.stepOf.replace("{current}", "1");
  const isContinueEnabled = Boolean(selectedId && SUBCATEGORY_BY_ID.has(selectedId));

  return (
    <View style={styles.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent, responsive.contentContainerStyle]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.stepLabel}>{stepLabel}</Text>
          <Text style={styles.title}>{strings.stage1.title}</Text>
        </View>

        <View
          style={[
            styles.searchBox,
            searchFocused && styles.searchBoxFocused,
          ]}
        >
          <Ionicons
            name="search"
            size={18}
            color={searchFocused ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textMuted}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder={strings.stage1.searchPlaceholder}
            placeholderTextColor={POST_JOB_COLORS.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel={strings.stage1.searchPlaceholder}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery("")}
              accessibilityRole="button"
              accessibilityLabel={strings.stage1.clearSearch}
              style={styles.clearBtn}
            >
              <Ionicons name="close-circle" size={18} color={POST_JOB_COLORS.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {rows.length > 0 ? (
          <View style={styles.grid}>
            {rows.map((pair, rIdx) => (
              <View key={`row-${rIdx}`} style={styles.gridRow}>
                {pair.map((match) => (
                  <CategoryCard
                    key={match.subcategory.id}
                    item={match.subcategory}
                    language={language}
                    selected={selectedId === match.subcategory.id}
                    onSelect={handleSelect}
                  />
                ))}
                {!singleColumn && pair.length === 1 ? <View style={styles.emptyColSpacer} /> : null}
              </View>
            ))}
          </View>
        ) : searchResults.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>{strings.stage1.noResults}</Text>
          </View>
        ) : null}

        {otherWorkItem ? (
          <View style={styles.otherSection}>
            <CategoryCard
              item={otherWorkItem}
              language={language}
              selected={selectedId === otherWorkItem.id}
              variant="fullWidth"
              onSelect={handleSelect}
            />
          </View>
        ) : null}
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={handleContinue}
        disabled={!isContinueEnabled}
        errorMessage={errors[0]?.stage === 1 ? errors[0].message : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: "100%",
    backgroundColor: POST_JOB_COLORS.background,
  },
  scrollContent: {
    width: "100%",
    paddingHorizontal: POST_JOB_LAYOUT.screenPadding,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 14,
  },
  intro: {
    gap: 4,
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    lineHeight: 30,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14.5,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 20,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 14,
    marginTop: 2,
  },
  searchBoxFocused: {
    borderColor: POST_JOB_COLORS.primary,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    color: POST_JOB_COLORS.textPrimary,
    paddingVertical: 10,
  },
  clearBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  grid: {
    width: "100%",
    gap: POST_JOB_LAYOUT.gridGap,
    marginTop: 2,
  },
  gridRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "stretch",
    gap: POST_JOB_LAYOUT.gridGap,
  },
  emptyColSpacer: {
    flex: 1,
    minWidth: 0,
  },
  emptyBox: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 16,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
    color: POST_JOB_COLORS.textSecondary,
    textAlign: "center",
  },
  otherSection: {
    marginTop: 2,
  },
});
