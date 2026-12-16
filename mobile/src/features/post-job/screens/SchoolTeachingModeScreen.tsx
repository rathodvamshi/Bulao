import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  SUBCATEGORY_BY_ID,
  TEACHING_MODES,
  TRAVEL_DISTANCES,
  getLocalizedText,
  getOptionLabel,
  type SupportedLanguage,
  type TeachingMode,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { AnimatedPressable, triggerSmoothLayoutTransition } from "../components/AnimatedPressable";
import { JobLocationSelector } from "../components/JobLocationSelector";
import { StickyFooter } from "../components/StickyFooter";
import { useJobDraftStore } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { usePostJobResponsive } from "../responsive";

type Props = {
  onBack: () => void;
  onNext: () => void;
};

type Stage4Copy = {
  stepLabel: string;
  heading: string;
  offlineWhereTitle: string;
  atHomeShort: string;
  atTutorShort: string;
  travelTitle: string;
  locationTitle: string;
  preferredAreaTitle: string;
  diffArrangementsTitle: string;
  diffArrangementsSub: string;
  diffModalTitle: string;
  useDefault: string;
  done: string;
  tutorPrefix: string;
};

const COPY: Record<SupportedLanguage, Stage4Copy> = {
  en: {
    stepLabel: "STEP 4 OF 8",
    heading: "Where should classes happen?",
    offlineWhereTitle: "Offline classes at",
    atHomeShort: "At my home",
    atTutorShort: "At tutor's place",
    travelTitle: "Travel distance",
    locationTitle: "Tuition location",
    preferredAreaTitle: "Preferred area",
    diffArrangementsTitle: "Different arrangements",
    diffArrangementsSub: "Set a different mode for each tutor",
    diffModalTitle: "Tutor arrangements",
    useDefault: "Default",
    done: "Done",
    tutorPrefix: "Tutor",
  },
  te: {
    stepLabel: "దశ 4 / 8",
    heading: "క్లాసులు ఎక్కడ జరగాలి?",
    offlineWhereTitle: "ఆఫ్‌లైన్ క్లాసులు ఎక్కడ?",
    atHomeShort: "మా ఇంటి వద్ద",
    atTutorShort: "ట్యూటర్ దగ్గర",
    travelTitle: "ప్రయాణ దూరం",
    locationTitle: "ట్యూషన్ ప్రదేశం",
    preferredAreaTitle: "కావలసిన ప్రాంతం",
    diffArrangementsTitle: "వేరు వేరు ఏర్పాట్లు",
    diffArrangementsSub: "ప్రతి ట్యూటర్‌కు వేరు విధానం ఎంచుకోండి",
    diffModalTitle: "ట్యూటర్ల ఏర్పాట్లు",
    useDefault: "డిఫాల్ట్",
    done: "పూర్తయింది",
    tutorPrefix: "ట్యూటర్",
  },
  hi: {
    stepLabel: "चरण 4 / 8",
    heading: "क्लास कहाँ होनी चाहिए?",
    offlineWhereTitle: "ऑफलाइन क्लास कहाँ होगी?",
    atHomeShort: "मेरे घर पर",
    atTutorShort: "ट्यूटर के यहाँ",
    travelTitle: "यात्रा दूरी",
    locationTitle: "ट्यूशन का स्थान",
    preferredAreaTitle: "पसंदीदा इलाका",
    diffArrangementsTitle: "अलग-अलग व्यवस्था",
    diffArrangementsSub: "हर ट्यूटर के लिए अलग मोड चुनें",
    diffModalTitle: "ट्यूटर व्यवस्था",
    useDefault: "डिफ़ॉल्ट",
    done: "हो गया",
    tutorPrefix: "ट्यूटर",
  },
};

const MODE_ICONS: Record<TeachingMode, keyof typeof Ionicons.glyphMap> = {
  home_visit: "home-outline",
  tutor_location: "business-outline",
  online: "videocam-outline",
  hybrid: "git-compare-outline",
  flexible: "options-outline",
};

const RADIUS_VALUES: Record<string, number | null> = {
  "radius-2": 2,
  "radius-5": 5,
  "radius-10": 10,
  flexible: null,
};

export function SchoolTeachingModeScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const copy = COPY[language] ?? COPY.en;

  const draft = useJobDraftStore((s) => s.draft);
  const mode = useJobDraftStore((s) => s.mode);
  const setTeachingMode = useJobDraftStore((s) => s.setTeachingMode);
  const setTeachingDetails = useJobDraftStore((s) => s.setTeachingDetails);
  const setLocation = useJobDraftStore((s) => s.setLocation);

  const [overrideModalOpen, setOverrideModalOpen] = useState(false);

  const subcategoryLabel = useMemo(() => {
    const sub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
    return sub ? getLocalizedText(sub.name, language) : "School tuition";
  }, [draft.subcategoryId, language]);

  // For hydrated edits/reposts or saved drafts with an explicit flag, consider mode selected
  const isModeSelected =
    draft.teachingModeSelected === true ||
    mode !== "create" ||
    draft.teachingMode !== "home_visit" ||
    Boolean(draft.location.area.trim());

  const activeMode = draft.teachingMode;
  const offlineMode = draft.hybridOfflineMode ?? "home_visit";

  const needsHomeLocation =
    isModeSelected &&
    (activeMode === "home_visit" || (activeMode === "hybrid" && offlineMode === "home_visit"));
  const needsPreferredArea =
    isModeSelected &&
    (activeMode === "tutor_location" ||
      activeMode === "flexible" ||
      (activeMode === "hybrid" && offlineMode === "tutor_location"));
  const needsLocationSelector = needsHomeLocation || needsPreferredArea;
  const needsTravelDistance = needsPreferredArea;

  const hasValidArea =
    draft.location.area.trim().length >= 2 || draft.location.city.trim().length >= 2;
  const hasValidCoords = draft.location.latitude !== 0 || draft.location.longitude !== 0;

  const isStage4Valid = useMemo(() => {
    if (!isModeSelected) return false;
    if (activeMode === "online") return true;
    if (needsHomeLocation) return hasValidArea && hasValidCoords;
    return hasValidArea;
  }, [isModeSelected, activeMode, needsHomeLocation, hasValidArea, hasValidCoords]);

  const handleSelectMode = (nextMode: TeachingMode) => {
    triggerSmoothLayoutTransition();
    setTeachingMode(nextMode);
  };

  const handleSelectOfflineMode = (nextOffline: "home_visit" | "tutor_location") => {
    triggerSmoothLayoutTransition();
    setTeachingDetails({ hybridOfflineMode: nextOffline });
  };

  const hasMultipleAssignments = draft.tutorArrangement.assignments.length > 1;
  const overrides = draft.assignmentTeachingOverrides ?? {};

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, responsive.contentContainerStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.metaRow}>
          <Text style={styles.stepLabel}>{copy.stepLabel}</Text>
          <Text style={styles.categoryPillText}>{subcategoryLabel}</Text>
        </View>

        <Text style={styles.heading}>{copy.heading}</Text>

        {/* Five Teaching Mode Cards */}
        <View style={styles.cardsList}>
          {TEACHING_MODES.map((opt) => {
            const optMode = opt.id as TeachingMode;
            const selected = isModeSelected && activeMode === optMode;
            const subtitleText = opt.subtitle ? getLocalizedText(opt.subtitle, language) : "";
            return (
              <AnimatedPressable
                key={opt.id}
                onPress={() => handleSelectMode(optMode)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                scaleTo={0.98}
                style={[styles.modeCard, selected && styles.modeCardSelected]}
              >
                <View style={[styles.modeIconWrap, selected && styles.modeIconWrapSelected]}>
                  <Ionicons
                    name={MODE_ICONS[optMode]}
                    size={21}
                    color={selected ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
                  />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.modeTitle, selected && styles.modeTitleSelected]}>
                    {getOptionLabel("teachingModes", opt.id, language)}
                  </Text>
                  {subtitleText ? (
                    <Text style={styles.modeSub} numberOfLines={1}>
                      {subtitleText}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.checkCircle, selected && styles.checkCircleSelected]}>
                  {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                </View>
              </AnimatedPressable>
            );
          })}
        </View>

        {/* Hybrid offline arrangement */}
        {isModeSelected && activeMode === "hybrid" ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{copy.offlineWhereTitle}</Text>
            <View style={styles.pillRow}>
              {(["home_visit", "tutor_location"] as const).map((m) => {
                const selected = offlineMode === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => handleSelectOfflineMode(m)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.pill, selected && styles.pillSelected]}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
                      {m === "home_visit" ? copy.atHomeShort : copy.atTutorShort}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Conditional Location Selector (reuses centralized JobLocationSelector) */}
        {needsLocationSelector ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>
              {needsHomeLocation ? copy.locationTitle : copy.preferredAreaTitle}
            </Text>
            <JobLocationSelector
              teachingMode={needsHomeLocation ? "home_visit" : "tutor_location"}
              location={draft.location}
              onChange={setLocation}
            />
          </View>
        ) : null}

        {/* Conditional Travel Distance */}
        {needsTravelDistance ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{copy.travelTitle}</Text>
            <View style={styles.travelRow}>
              {TRAVEL_DISTANCES.map((dist) => {
                const targetKm = RADIUS_VALUES[dist.id] ?? null;
                const currentKm = draft.travelRadiusKm ?? null;
                const selected = currentKm === targetKm;
                return (
                  <Pressable
                    key={dist.id}
                    onPress={() => setTeachingDetails({ travelRadiusKm: targetKm })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.travelChip, selected && styles.pillSelected]}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
                      {getOptionLabel("travelDistances", dist.id, language)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Optional per-tutor arrangement override when multiple assignments exist */}
        {isModeSelected && hasMultipleAssignments ? (
          <AnimatedPressable
            onPress={() => setOverrideModalOpen(true)}
            accessibilityRole="button"
            scaleTo={0.98}
            style={styles.overrideBtn}
          >
            <View style={styles.modeIconWrap}>
              <Ionicons name="git-branch-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.overrideTitle}>{copy.diffArrangementsTitle}</Text>
              <Text style={styles.overrideSub} numberOfLines={1}>
                {copy.diffArrangementsSub}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={POST_JOB_COLORS.primary} />
          </AnimatedPressable>
        ) : null}
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={onNext}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        disabled={!isStage4Valid}
      />

      {/* Focused Modal for per-tutor mode override */}
      <Modal
        visible={overrideModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOverrideModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{copy.diffModalTitle}</Text>
              <Pressable onPress={() => setOverrideModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={POST_JOB_COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: responsive.sheetScrollMaxHeight }} contentContainerStyle={styles.sheetScrollContent}>
              {draft.tutorArrangement.assignments.map((assign, idx) => {
                const currentOverride = overrides[assign.id]?.teachingMode;
                return (
                  <View key={assign.id} style={styles.assignBox}>
                    <Text style={styles.assignTitle}>
                      {copy.tutorPrefix} {idx + 1}
                    </Text>
                    <View style={styles.overrideChips}>
                      <Pressable
                        onPress={() => {
                          const next = { ...overrides };
                          delete next[assign.id];
                          setTeachingDetails({ assignmentTeachingOverrides: next });
                        }}
                        style={[styles.miniChip, !currentOverride && styles.pillSelected]}
                      >
                        <Text
                          style={[styles.miniChipText, !currentOverride && styles.pillTextSelected]}
                        >
                          {copy.useDefault}
                        </Text>
                      </Pressable>

                      {(["home_visit", "tutor_location", "online"] as const).map((m) => {
                        const selected = currentOverride === m;
                        return (
                          <Pressable
                            key={m}
                            onPress={() =>
                              setTeachingDetails({
                                assignmentTeachingOverrides: {
                                  ...overrides,
                                  [assign.id]: { teachingMode: m },
                                },
                              })
                            }
                            style={[styles.miniChip, selected && styles.pillSelected]}
                          >
                            <Text
                              style={[styles.miniChipText, selected && styles.pillTextSelected]}
                            >
                              {getOptionLabel("teachingModes", m, language, true)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <AnimatedPressable
              onPress={() => setOverrideModalOpen(false)}
              scaleTo={0.98}
              style={styles.sheetDoneBtn}
            >
              <Text style={styles.sheetDoneText}>{copy.done}</Text>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>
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
    gap: 12,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  categoryPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.primary,
  },
  heading: {
    fontSize: 23,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  cardsList: {
    gap: 10,
  },
  modeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 64,
    ...POST_JOB_SHADOWS.card,
  },
  modeCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  modeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: POST_JOB_COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  modeIconWrapSelected: {
    backgroundColor: "#DCFCE7",
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  modeTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  modeTitleSelected: {
    color: POST_JOB_COLORS.primaryDark,
    fontWeight: "700",
  },
  modeSub: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primary,
  },
  sectionCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 14,
    gap: 10,
    ...POST_JOB_SHADOWS.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  pillRow: {
    flexDirection: "row",
    gap: 8,
  },
  pill: {
    flex: 1,
    minHeight: 46,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  pillSelected: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    backgroundColor: POST_JOB_COLORS.primaryDark,
  },
  pillText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  pillTextSelected: {
    color: POST_JOB_COLORS.white,
    fontWeight: "700",
  },
  travelRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  travelChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  overrideBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    padding: 12,
    minHeight: 60,
  },
  overrideTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  overrideSub: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: "80%",
    gap: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  sheetScroll: {
    maxHeight: 360,
  },
  sheetScrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  assignBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 12,
    gap: 8,
  },
  assignTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  overrideChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  miniChip: {
    minHeight: 38,
    paddingHorizontal: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  miniChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  sheetDoneBtn: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetDoneText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
