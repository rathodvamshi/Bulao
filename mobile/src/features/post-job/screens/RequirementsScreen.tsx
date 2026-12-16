import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  OPTION_LISTS,
  SUBCATEGORY_BY_ID,
  formatTeachingModeLabel,
  generateDeterministicJobTitle,
  getLocalizedText,
  getVisibleQuestionsForSubcategory,
  type SupportedLanguage,
  type TeachingMode,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { AnimatedPressable } from "../components/AnimatedPressable";
import { DynamicQuestion } from "../components/DynamicQuestion";
import { QuestionSection } from "../components/QuestionSection";
import { SelectionChip } from "../components/SelectionChip";
import { StickyFooter } from "../components/StickyFooter";
import { StudentGroupEditor } from "../components/StudentGroupEditor";
import { TutorArrangementEditor } from "../components/TutorArrangementEditor";
import { useJobDraftStore } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";

const MODE_VISUALS: ReadonlyArray<{
  id: TeachingMode;
  icon: keyof typeof Ionicons.glyphMap;
  title: { en: string; te: string; hi: string };
  sub: { en: string; te: string; hi: string };
}> = [
  {
    id: "home_visit",
    icon: "home-outline",
    title: { en: "At student's home", te: "విద్యార్థి ఇంట్లో", hi: "छात्र के घर पर" },
    sub: { en: "Tutor visits your house", te: "టీచర్ మీ ఇంటికి వస్తారు", hi: "शिक्षक आपके घर आएंगे" },
  },
  {
    id: "online",
    icon: "videocam-outline",
    title: { en: "Online live class", te: "ఆన్‌లైన్ క్లాస్", hi: "ऑनलाइन क्लास" },
    sub: { en: "1-on-1 video sessions", te: "వీడియో కాల్ ద్వారా", hi: "वीडियो कॉल द्वारा पढ़ाई" },
  },
  {
    id: "tutor_location",
    icon: "library-outline",
    title: { en: "At tutor's place", te: "టీచర్ ఇంటి వద్ద", hi: "शिक्षक के स्थान पर" },
    sub: { en: "Visit nearby center/home", te: "టీచర్ దగ్గరకు వెళ్లడం", hi: "पास के सेंटर या घर पर" },
  },
  {
    id: "hybrid",
    icon: "swap-horizontal-outline",
    title: { en: "Hybrid / Flexible", te: "హైబ్రిడ్ / ఫ్లెక్సిబుల్", hi: "हाइब्रिड / लचीला" },
    sub: { en: "Mix of home & online", te: "ఇల్లు మరియు ఆన్‌లైన్", hi: "घर और ऑनलाइन दोनों" },
  },
];

function badgeLabel(kind: "required" | "optional", lang: SupportedLanguage) {
  if (kind === "required") {
    return lang === "te" ? "తప్పనిసరి" : lang === "hi" ? "आवश्यक" : "Required";
  }
  return lang === "te" ? "ఐచ్ఛికం" : lang === "hi" ? "वैकल्पिक" : "Optional";
}

type Props = {
  onBack: () => void;
  onNext: () => void;
};

export function RequirementsScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();

  const draft = useJobDraftStore((s) => s.draft);
  const hiredCount = useJobDraftStore((s) => s.hiredCount);
  const errors = useJobDraftStore((s) => s.errors);
  const categoryNotice = useJobDraftStore((s) => s.categoryNotice);
  const clearCategoryNotice = useJobDraftStore((s) => s.clearCategoryNotice);
  const updateGroup = useJobDraftStore((s) => s.updateGroup);
  const addGroup = useJobDraftStore((s) => s.addGroup);
  const removeGroup = useJobDraftStore((s) => s.removeGroup);
  const setAnswer = useJobDraftStore((s) => s.setAnswer);
  const setTeachingMode = useJobDraftStore((s) => s.setTeachingMode);
  const setTutorArrangement = useJobDraftStore((s) => s.setTutorArrangement);
  const setPreferences = useJobDraftStore((s) => s.setPreferences);
  const toggleExtra = useJobDraftStore((s) => s.toggleExtra);
  const setCustomText = useJobDraftStore((s) => s.setCustomText);
  const validateStage = useJobDraftStore((s) => s.validateStage);

  const visibleQuestions = useMemo(
    () => getVisibleQuestionsForSubcategory(draft.subcategoryId, draft.answers),
    [draft.subcategoryId, draft.answers],
  );

  const contextQuestions = useMemo(
    () => visibleQuestions.filter((q) => q.section === "context"),
    [visibleQuestions],
  );

  const handleContinue = () => {
    clearCategoryNotice();
    const issues = validateStage(2);
    if (issues.length === 0) {
      onNext();
    }
  };

  const selectedSub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
  const categoryName = selectedSub ? getLocalizedText(selectedSub.name, language) : draft.subcategoryId;
  const liveTitlePreview = generateDeterministicJobTitle(draft, language);

  const showCustomOtherInput =
    draft.subcategoryId === "other-role" &&
    Array.isArray(draft.answers.otherWorkNatures) &&
    draft.answers.otherWorkNatures.includes("custom-requirement");

  const tutorSummary =
    draft.tutorArrangement.totalTutorsNeeded === 1
      ? strings.stage2.singleTutor
      : `${draft.tutorArrangement.totalTutorsNeeded} ${strings.stage2.tutorsNeededCount}`;

  const prefsCount =
    draft.preferences.preferredLanguages.length +
    (draft.preferences.tutorGenderPreference !== "any" ? 1 : 0) +
    (draft.preferences.experienceLevel !== "any" ? 1 : 0);

  return (
    <View style={styles.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Category Context Pill Bar */}
        <View style={[styles.contextBar, POST_JOB_SHADOWS.card]}>
          <View style={styles.contextLeft}>
            <View style={styles.contextDot} />
            <Text style={styles.contextText} numberOfLines={1}>
              {categoryName}
            </Text>
          </View>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            style={({ pressed }) => [styles.changeCatBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.changeCatText}>
              {language === "te" ? "మార్చండి" : language === "hi" ? "बदलें" : "Change"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.intro}>
          <Text style={styles.title}>{strings.stage2.title}</Text>
          <Text style={styles.subtitle}>{strings.stage2.subtitle}</Text>
        </View>

        {categoryNotice ? (
          <View style={styles.noticeBanner}>
            <Ionicons name="information-circle" size={20} color={POST_JOB_COLORS.warning} />
            <Text style={styles.noticeText}>{strings.stage1.categoryChangedNotice}</Text>
          </View>
        ) : null}

        {/* Card 1: Learners & Contextual Questions */}
        <QuestionSection
          title={strings.stage2.studentGroupsTitle}
          badgeText={badgeLabel("required", language)}
          badgeTone="required"
          iconName="school-outline"
          defaultExpanded
        >
          {draft.subcategoryId !== "other-role" ? (
            <StudentGroupEditor
              subcategoryId={draft.subcategoryId}
              groups={draft.requirementGroups}
              language={language}
              onUpdateGroup={updateGroup}
              onAddGroup={addGroup}
              onRemoveGroup={removeGroup}
            />
          ) : null}

          {contextQuestions.map((q) => (
            <DynamicQuestion
              key={q.id}
              question={q}
              answers={draft.answers}
              language={language}
              onChange={setAnswer}
            />
          ))}

          {showCustomOtherInput ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.fieldLabel}>{strings.stage2.customRoleLabel}</Text>
              <TextInput
                value={draft.customRoleLabel ?? ""}
                onChangeText={(txt) => setCustomText({ customRoleLabel: txt })}
                placeholder={strings.stage2.customRolePlaceholder}
                placeholderTextColor={POST_JOB_COLORS.textMuted}
                maxLength={60}
                style={styles.input}
              />
            </View>
          ) : null}
        </QuestionSection>

        {/* Card 2: Visual 2x2 Class Mode Selector */}
        <QuestionSection
          title={strings.stage2.teachingModeTitle}
          summaryText={formatTeachingModeLabel(draft.teachingMode, language)}
          badgeText={badgeLabel("required", language)}
          badgeTone="required"
          iconName="home-outline"
          defaultExpanded
        >
          <View style={styles.modeGrid}>
            {MODE_VISUALS.map((m) => {
              const selected = draft.teachingMode === m.id;
              return (
                <AnimatedPressable
                  key={m.id}
                  onPress={() => setTeachingMode(m.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  scaleTo={0.965}
                  style={[styles.modeCard, selected && styles.modeCardSelected]}
                >
                  <View style={styles.modeTopRow}>
                    <View style={[styles.modeIconBox, selected && styles.modeIconBoxSelected]}>
                      <Ionicons
                        name={m.icon}
                        size={20}
                        color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.primary}
                      />
                    </View>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={18} color={POST_JOB_COLORS.primary} />
                    ) : null}
                  </View>
                  <Text style={[styles.modeTitle, selected && styles.modeTitleSelected]} numberOfLines={2}>
                    {m.title[language] || m.title.en}
                  </Text>
                  <Text style={styles.modeSub} numberOfLines={2}>
                    {m.sub[language] || m.sub.en}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </View>
        </QuestionSection>

        {/* Card 3: Tutor Arrangement (collapsible) */}
        <QuestionSection
          title={strings.stage2.tutorArrangementTitle}
          summaryText={tutorSummary}
          badgeText={badgeLabel("optional", language)}
          iconName="people-outline"
          collapsible
          defaultExpanded={draft.tutorArrangement.arrangementType !== "single_tutor"}
        >
          <TutorArrangementEditor
            subcategoryId={draft.subcategoryId}
            arrangement={draft.tutorArrangement}
            groups={draft.requirementGroups}
            language={language}
            minTutorsFloor={hiredCount}
            onChange={setTutorArrangement}
          />
        </QuestionSection>

        {/* Card 4: Tutor Preferences (collapsible) */}
        <QuestionSection
          title={strings.stage2.tutorPreferencesTitle}
          summaryText={prefsCount > 0 ? `${prefsCount} customized` : undefined}
          badgeText={badgeLabel("optional", language)}
          iconName="language-outline"
          collapsible
          defaultExpanded={false}
        >
          <View style={{ gap: 12 }}>
            <Text style={styles.fieldLabel}>
              {language === "te" ? "టీచర్ ఏ భాషల్లో చెప్పాలి?" : language === "hi" ? "शिक्षक की भाषा" : "Tutor communication languages"}
            </Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.preferredLanguages.map((opt) => {
                const selected = draft.preferences.preferredLanguages.includes(opt.id);
                return (
                  <SelectionChip
                    key={opt.id}
                    label={getLocalizedText(opt.label, language)}
                    selected={selected}
                    onPress={() => {
                      const next = selected
                        ? draft.preferences.preferredLanguages.filter((l) => l !== opt.id)
                        : [...draft.preferences.preferredLanguages, opt.id];
                      setPreferences({ preferredLanguages: next });
                    }}
                  />
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>
              {language === "te" ? "టీచర్ ప్రాధాన్యం" : language === "hi" ? "शिक्षक प्राथमिकता" : "Tutor preference"}
            </Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.tutorGenders.map((opt) => (
                <SelectionChip
                  key={opt.id}
                  label={getLocalizedText(opt.label, language)}
                  selected={draft.preferences.tutorGenderPreference === opt.id}
                  onPress={() =>
                    setPreferences({
                      tutorGenderPreference: opt.id as "any" | "female" | "male",
                    })
                  }
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>
              {language === "te" ? "కనీస అనుభవం" : language === "hi" ? "अनुभव प्राथमिकता" : "Minimum experience"}
            </Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.tutorExperienceLevels.map((opt) => (
                <SelectionChip
                  key={opt.id}
                  label={getLocalizedText(opt.label, language)}
                  selected={draft.preferences.experienceLevel === opt.id}
                  onPress={() =>
                    setPreferences({
                      experienceLevel: opt.id as typeof draft.preferences.experienceLevel,
                    })
                  }
                />
              ))}
            </View>
          </View>
        </QuestionSection>

        {/* Card 5: Expectations & Safety Extras */}
        <QuestionSection
          title={strings.stage2.extrasTitle}
          summaryText={draft.extras.length > 0 ? `${draft.extras.length} selected` : undefined}
          badgeText={badgeLabel("optional", language)}
          iconName="shield-checkmark-outline"
          collapsible
          defaultExpanded={false}
        >
          <View style={styles.chipRow}>
            {OPTION_LISTS.requirementExtras.map((opt) => (
              <SelectionChip
                key={opt.id}
                label={getLocalizedText(opt.label, language)}
                selected={draft.extras.includes(opt.id)}
                onPress={() => toggleExtra(opt.id)}
              />
            ))}
          </View>
        </QuestionSection>
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={handleContinue}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        summaryHint={liveTitlePreview}
        errorMessage={errors[0]?.message ?? null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: POST_JOB_COLORS.background,
  },
  scrollContent: {
    padding: POST_JOB_LAYOUT.screenPadding,
    paddingBottom: 28,
    gap: 16,
  },
  contextBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  contextLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  contextDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: POST_JOB_COLORS.primary,
  },
  contextText: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
    flex: 1,
  },
  changeCatBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  changeCatText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
  intro: {
    gap: 4,
  },
  title: {
    fontSize: 23,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 15,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 21,
  },
  noticeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: POST_JOB_COLORS.warningBg,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.warningBorder,
    borderRadius: 12,
    padding: 12,
  },
  noticeText: {
    flex: 1,
    fontSize: 13.5,
    color: POST_JOB_COLORS.warning,
    lineHeight: 19,
  },
  modeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  modeCard: {
    width: "48.3%",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    padding: 12,
    gap: 6,
    minHeight: 108,
  },
  modeCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 2,
  },
  modeTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  modeIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  modeIconBoxSelected: {
    backgroundColor: POST_JOB_COLORS.primary,
  },
  modeTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  modeTitleSelected: {
    color: POST_JOB_COLORS.primaryDeep,
  },
  modeSub: {
    fontSize: 12,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 16,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  fieldLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 14,
    fontSize: 15.5,
    color: POST_JOB_COLORS.textPrimary,
  },
});
