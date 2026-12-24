import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  SUBCATEGORY_BY_ID,
  formatCompensationLabel,
  formatDemoSummary,
  formatScheduleSummary,
  formatTeachingModeLabel,
  generateDeterministicJobTitle,
  getLocalizedText,
  getOptionLabel,
  validateJobDraftV2,
  type SupportedLanguage,
} from "@bulao/domain";
import { ApiError, getCurrentAuthToken } from "../../../api/client";
import { invalidateJobLifecycleQueries } from "../../../api/jobLifecycleCache";
import { queryKeys, queryScopeId } from "../../../api/queryConfig";
import { usePostJobStrings } from "../../../i18n";
import { publishJobV2, updateJobV2 } from "../api/postJobApi";
import { AnimatedPressable } from "../components/AnimatedPressable";
import { JobPostSuccessView } from "../components/JobPostSuccessView";
import { JobPreviewSheet } from "../components/JobPreviewSheet";
import { StickyFooter } from "../components/StickyFooter";
import { useJobDraftStore, type PostJobStage } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { usePostJobResponsive } from "../responsive";

type Props = {
  organizationId?: string | null;
  onBack: () => void;
  onEditStage: (stage: PostJobStage) => void;
  onViewJob: (jobId: string) => void;
  onGoDashboard: () => void;
  onRestartNew: () => void;
  onSuccessStateChange?: (shown: boolean) => void;
};

type SuccessResult = {
  jobId: string;
  title: string;
  kind: "published" | "pending_review" | "updated";
} | null;

type Stage8Copy = {
  stepLabel: string;
  heading: string;
  subtitle: string;
  previewBtn: string;
  editBtn: string;
  studentDetails: string;
  tutorPrefs: string;
  teachingLoc: string;
  scheduleTitle: string;
  budgetTitle: string;
  demoTitle: string;
  privacyNote: string;
  publishBtn: string;
  saveChangesBtn: string;
  publishingBtn: string;
  retryBtn: string;
  offlineMsg: string;
  fixBtn: string;
  allSubjects: string;
  studentSingular: string;
  studentPlural: string;
  tutorSingular: string;
  tutorPlural: string;
  anyLang: string;
};

const COPY: Record<SupportedLanguage, Stage8Copy> = {
  en: {
    stepLabel: "STEP 8 OF 8",
    heading: "Review your job",
    subtitle: "Check your details before posting.",
    previewBtn: "Preview as tutor",
    editBtn: "Edit",
    studentDetails: "Student details",
    tutorPrefs: "Tutor preferences",
    teachingLoc: "Teaching mode & location",
    scheduleTitle: "Class schedule",
    budgetTitle: "Tuition budget",
    demoTitle: "Demo class",
    privacyNote: "Phone & exact address stay private.",
    publishBtn: "Publish job",
    saveChangesBtn: "Save changes",
    publishingBtn: "Publishing...",
    retryBtn: "Retry publication",
    offlineMsg: "Connection failed. Your draft is safe — tap Retry.",
    fixBtn: "Fix",
    allSubjects: "All subjects",
    studentSingular: "student",
    studentPlural: "students",
    tutorSingular: "tutor",
    tutorPlural: "tutors",
    anyLang: "Any language",
  },
  te: {
    stepLabel: "దశ 8 / 8",
    heading: "మీ పని వివరాలు చూసుకోండి",
    subtitle: "పోస్ట్ చేసే ముందు వివరాలు సరిచూసుకోండి.",
    previewBtn: "ట్యూటర్‌కు ఎలా కనిపిస్తుందో చూడండి",
    editBtn: "మార్చండి",
    studentDetails: "విద్యార్థి వివరాలు",
    tutorPrefs: "ట్యూటర్ ప్రాధాన్యతలు",
    teachingLoc: "బోధన విధానం & ప్రదేశం",
    scheduleTitle: "క్లాస్ షెడ్యూల్",
    budgetTitle: "ట్యూషన్ బడ్జెట్",
    demoTitle: "డెమో క్లాస్",
    privacyNote: "ఫోన్ నంబర్ మరియు ఇంటి చిరునామా గోప్యంగా ఉంటాయి.",
    publishBtn: "పని పోస్ట్ చేయండి",
    saveChangesBtn: "మార్పులు సేవ్ చేయండి",
    publishingBtn: "పోస్ట్ చేస్తున్నాము...",
    retryBtn: "మళ్లీ ప్రయత్నించండి",
    offlineMsg: "నెట్‌వర్క్ లోపం. మీ డ్రాఫ్ట్ భద్రంగా ఉంది.",
    fixBtn: "సరిదిద్దండి",
    allSubjects: "అన్ని సబ్జెక్టులు",
    studentSingular: "విద్యార్థి",
    studentPlural: "విద్యార్థులు",
    tutorSingular: "ట్యూటర్",
    tutorPlural: "ట్యూటర్లు",
    anyLang: "ఏ భాషైనా",
  },
  hi: {
    stepLabel: "चरण 8 / 8",
    heading: "अपनी नौकरी का विवरण देखें",
    subtitle: "पोस्ट करने से पहले सभी विवरण जांच लें।",
    previewBtn: "ट्यूटर को कैसा दिखेगा",
    editBtn: "बदलें",
    studentDetails: "छात्र विवरण",
    tutorPrefs: "ट्यूटर प्राथमिकताएं",
    teachingLoc: "पढ़ाने का तरीका और स्थान",
    scheduleTitle: "क्लास शेड्यूल",
    budgetTitle: "ट्यूशन बजट",
    demoTitle: "डेमो क्लास",
    privacyNote: "फोन नंबर और घर का पता निजी रहता है।",
    publishBtn: "नौकरी पोस्ट करें",
    saveChangesBtn: "बदलाव सहेजें",
    publishingBtn: "पोस्ट हो रही है...",
    retryBtn: "फिर से कोशिश करें",
    offlineMsg: "कनेक्शन विफल। आपका ड्राफ्ट सुरक्षित है — पुनः प्रयास करें।",
    fixBtn: "सुधारें",
    allSubjects: "सभी विषय",
    studentSingular: "छात्र",
    studentPlural: "छात्र",
    tutorSingular: "ट्यूटर",
    tutorPlural: "ट्यूटर",
    anyLang: "कोई भी भाषा",
  },
};

export function SchoolReviewScreen({
  organizationId,
  onBack,
  onEditStage,
  onViewJob,
  onGoDashboard,
  onRestartNew,
  onSuccessStateChange,
}: Props) {
  const queryClient = useQueryClient();
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const copy = COPY[language] ?? COPY.en;

  const mode = useJobDraftStore((s) => s.mode);
  const editingJobId = useJobDraftStore((s) => s.editingJobId);
  const draft = useJobDraftStore((s) => s.draft);
  const submissionKey = useJobDraftStore((s) => s.submissionKey);
  const isSubmitting = useJobDraftStore((s) => s.isSubmitting);
  const offlinePendingRetry = useJobDraftStore((s) => s.offlinePendingRetry);

  const validateAll = useJobDraftStore((s) => s.validateAll);
  const setCustomText = useJobDraftStore((s) => s.setCustomText);
  const setSubmitting = useJobDraftStore((s) => s.setSubmitting);
  const setOfflinePendingRetry = useJobDraftStore((s) => s.setOfflinePendingRetry);
  const clearSavedDraft = useJobDraftStore((s) => s.clearSavedDraft);
  const rotateSubmissionKey = useJobDraftStore((s) => s.rotateSubmissionKey);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<SuccessResult>(null);

  useEffect(() => {
    onSuccessStateChange?.(Boolean(successResult));
    return () => {
      onSuccessStateChange?.(false);
    };
  }, [onSuccessStateChange, successResult]);

  const generatedTitle = useMemo(
    () => generateDeterministicJobTitle(draft, language),
    [draft, language],
  );
  const compSummary = useMemo(
    () => formatCompensationLabel(draft.compensation, language),
    [draft.compensation, language],
  );
  const modeSummary = useMemo(
    () => formatTeachingModeLabel(draft.teachingMode, language),
    [draft.teachingMode, language],
  );
  const schedSummary = useMemo(
    () => formatScheduleSummary({ schedule: draft.schedule }, language),
    [draft.schedule, language],
  );
  const demoSummary = useMemo(
    () => formatDemoSummary(draft.demo, language),
    [draft.demo, language],
  );
  const subcategoryLabel = useMemo(() => {
    const sub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
    return sub ? getLocalizedText(sub.name, language) : "School tuition";
  }, [draft.subcategoryId, language]);

  const studentSummary = useMemo(() => {
    const totalStudents = draft.requirementGroups.reduce((s, g) => s + (g.studentCount || 1), 0);
    const word = totalStudents > 1 ? copy.studentPlural : copy.studentSingular;
    const first = draft.requirementGroups[0];
    if (!first) return `${totalStudents} ${word}`;
    const cIds = first.classIds?.length ? first.classIds : first.classId ? [first.classId] : [];
    const cls = cIds.map((id) => getOptionLabel("schoolClasses", id, language, true)).join(", ");
    const brd = first.boardId ? getOptionLabel("schoolBoards", first.boardId, language, true) : "";
    const subjs = first.allSubjects
      ? copy.allSubjects
      : first.subjectIds
          .slice(0, 3)
          .map((id) => getOptionLabel("schoolSubjects", id, language, true))
          .join(", ");
    return {
      line1: [ `${totalStudents} ${word}`, cls, brd ].filter(Boolean).join(" · "),
      line2: subjs,
    };
  }, [draft.requirementGroups, language, copy]);

  const tutorPrefSummary = useMemo(() => {
    const count = draft.tutorArrangement.totalTutorsNeeded || 1;
    const word = count > 1 ? copy.tutorPlural : copy.tutorSingular;
    const gender = getOptionLabel("tutorGenders", draft.preferences.tutorGenderPreference, language);
    const langs =
      draft.preferences.preferredLanguages.length > 0
        ? draft.preferences.preferredLanguages
            .map((id) => getOptionLabel("preferredLanguages", id, language))
            .join(", ")
        : copy.anyLang;
    const exp = getOptionLabel("tutorExperienceLevels", draft.preferences.experienceLevel, language);
    return {
      line1: `${count} ${word} · ${gender}`,
      line2: `${langs} · ${exp}`,
    };
  }, [draft.tutorArrangement.totalTutorsNeeded, draft.preferences, language, copy]);

  const locationLine =
    draft.teachingMode === "online"
      ? modeSummary
      : [draft.location.area, draft.location.city].filter(Boolean).join(", ") || modeSummary;

  const validationCheck = useMemo(
    () => validateJobDraftV2(draft, language),
    [draft, language],
  );

  if (successResult) {
    return (
      <JobPostSuccessView
        kind={successResult.kind}
        jobTitle={successResult.title}
        onViewJob={() => onViewJob(successResult.jobId)}
        onGoDashboard={onGoDashboard}
        onPostAnother={() => {
          setSuccessResult(null);
          onRestartNew();
        }}
      />
    );
  }

  const handlePublish = async () => {
    if (isSubmitting) return;
    const submittedUserId = useJobDraftStore.getState().activeUserId;
    const submittedToken = getCurrentAuthToken();
    if (!submittedUserId || !submittedToken) return;

    const isSameOwner = () =>
      useJobDraftStore.getState().activeUserId === submittedUserId &&
      getCurrentAuthToken() === submittedToken;

    setSubmitError(null);
    setOfflinePendingRetry(false, submittedUserId);

    const check = validateAll();
    if (!check.valid) {
      setSubmitError(check.issues[0]?.message ?? "Please fix the highlighted detail.");
      return;
    }

    setSubmitting(true, submittedUserId);
    try {
      const submittedScopeId = queryScopeId(submittedUserId, submittedToken);
      if (mode === "edit" && editingJobId) {
        const res = await updateJobV2(editingJobId, draft, submittedToken);
        if (!isSameOwner()) return;
        await invalidateJobLifecycleQueries(queryClient, submittedScopeId);
        if (!isSameOwner()) return;
        setPreviewOpen(false);
        setSubmitting(false, submittedUserId);
        setSuccessResult({
          jobId: res.id,
          title: generatedTitle,
          kind: res.moderationStatus === "requires_review" ? "pending_review" : "updated",
        });
        return;
      }

      const res = await publishJobV2(draft, submissionKey, submittedToken, organizationId);
      await clearSavedDraft(submittedUserId);
      if (!isSameOwner()) return;
      await Promise.all([
        invalidateJobLifecycleQueries(queryClient, submittedScopeId),
        queryClient.invalidateQueries({ queryKey: queryKeys.myOrganization(submittedScopeId) }),
      ]);
      if (!isSameOwner()) return;
      rotateSubmissionKey(submittedUserId);
      setPreviewOpen(false);
      setSubmitting(false, submittedUserId);
      setSuccessResult({
        jobId: res.id,
        title: res.title || generatedTitle,
        kind: res.moderationStatus === "requires_review" ? "pending_review" : "published",
      });
    } catch (err) {
      if (!isSameOwner()) return;
      setSubmitting(false, submittedUserId);
      if (err instanceof ApiError) {
        const status = err.status ?? 0;
        if (status === 0 || status >= 500 || err.code === "NETWORK_ERROR") {
          setOfflinePendingRetry(true, submittedUserId);
        } else {
          setSubmitError(err.message);
        }
      } else {
        setOfflinePendingRetry(true, submittedUserId);
      }
    }
  };

  const primaryLabel = isSubmitting
    ? copy.publishingBtn
    : offlinePendingRetry
      ? copy.retryBtn
      : mode === "edit"
        ? copy.saveChangesBtn
        : copy.publishBtn;

  const sections: Array<{
    key: string;
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    line1: string;
    line2?: string;
    stage: PostJobStage;
  }> = [
    {
      key: "students",
      title: copy.studentDetails,
      icon: "school-outline",
      line1: typeof studentSummary === "string" ? studentSummary : studentSummary.line1,
      line2: typeof studentSummary === "string" ? undefined : studentSummary.line2,
      stage: 2,
    },
    {
      key: "tutors",
      title: copy.tutorPrefs,
      icon: "people-outline",
      line1: tutorPrefSummary.line1,
      line2: tutorPrefSummary.line2,
      stage: 3,
    },
    {
      key: "mode",
      title: copy.teachingLoc,
      icon: "location-outline",
      line1: modeSummary,
      line2: draft.teachingMode !== "online" ? locationLine : undefined,
      stage: 4,
    },
    {
      key: "schedule",
      title: copy.scheduleTitle,
      icon: "calendar-outline",
      line1: schedSummary,
      stage: 5,
    },
    {
      key: "budget",
      title: copy.budgetTitle,
      icon: "cash-outline",
      line1: compSummary,
      stage: 6,
    },
    {
      key: "demo",
      title: copy.demoTitle,
      icon: "play-circle-outline",
      line1: demoSummary,
      stage: 7,
    },
  ];

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, responsive.contentContainerStyle]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.metaRow}>
          <Text style={styles.stepLabel}>{copy.stepLabel}</Text>
          <Text style={styles.categoryPillText}>{subcategoryLabel}</Text>
        </View>

        <Text style={styles.heading}>{copy.heading}</Text>

        {/* Hero Summary Card */}
        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>{generatedTitle}</Text>
          <Text style={styles.heroBudget}>{compSummary}</Text>
          <View style={styles.heroMetaRow}>
            <Ionicons name="location-outline" size={15} color={POST_JOB_COLORS.textSecondary} />
            <Text style={styles.heroMetaText} numberOfLines={1}>
              {locationLine}
            </Text>
          </View>
          <AnimatedPressable
            onPress={() => setPreviewOpen(true)}
            scaleTo={0.98}
            style={styles.previewBtn}
          >
            <Ionicons name="eye-outline" size={17} color={POST_JOB_COLORS.white} />
            <Text style={styles.previewBtnText}>{copy.previewBtn}</Text>
          </AnimatedPressable>
        </View>

        {/* Cross-stage Validation Alert */}
        {!validationCheck.valid && validationCheck.issues[0] ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{validationCheck.issues[0].message}</Text>
            <Pressable
              onPress={() => {
                const p = validationCheck.issues[0]?.path || "";
                const target: PostJobStage = p.startsWith("location")
                  ? 4
                  : p.startsWith("schedule")
                    ? 5
                    : p.startsWith("compensation")
                      ? 6
                      : p.startsWith("demo")
                        ? 7
                        : p.startsWith("tutorArrangement") || p.startsWith("preferences")
                          ? 3
                          : ((validationCheck.issues[0]?.stage || 2) as PostJobStage);
                onEditStage(target);
              }}
              style={styles.fixBtn}
            >
              <Text style={styles.fixBtnText}>{copy.fixBtn}</Text>
            </Pressable>
          </View>
        ) : null}

        {submitError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{submitError}</Text>
          </View>
        ) : null}

        {offlinePendingRetry ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{copy.offlineMsg}</Text>
          </View>
        ) : null}

        {/* 6 Editable Requirement Cards */}
        {sections.map((sec) => (
          <View key={sec.key} style={styles.sectionCard}>
            <View style={styles.iconBadge}>
              <Ionicons name={sec.icon} size={18} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.secTitle}>{sec.title}</Text>
              <Text style={styles.secLine1} numberOfLines={2}>
                {sec.line1}
              </Text>
              {sec.line2 ? (
                <Text style={styles.secLine2} numberOfLines={2}>
                  {sec.line2}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={() => onEditStage(sec.stage)}
              accessibilityRole="button"
              accessibilityLabel={`${copy.editBtn} ${sec.title}`}
              hitSlop={8}
              style={styles.editBtn}
            >
              <Text style={styles.editBtnText}>{copy.editBtn}</Text>
            </Pressable>
          </View>
        ))}

        {/* Privacy Notice */}
        <View style={styles.privacyRow}>
          <Ionicons name="shield-checkmark-outline" size={16} color={POST_JOB_COLORS.primary} />
          <Text style={styles.privacyText}>{copy.privacyNote}</Text>
        </View>
      </ScrollView>

      <StickyFooter
        primaryLabel={primaryLabel}
        onPrimaryPress={() => {
          void handlePublish();
        }}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        disabled={isSubmitting || !validationCheck.valid}
        loading={isSubmitting}
      />

      <JobPreviewSheet
        visible={previewOpen}
        mode={mode}
        draft={draft}
        language={language}
        isSubmitting={isSubmitting}
        errorMessage={submitError}
        offlinePendingRetry={offlinePendingRetry}
        onChangeTitle={(customTitle) => setCustomText({ customTitle })}
        onClose={() => setPreviewOpen(false)}
        onConfirm={() => {
          void handlePublish();
        }}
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
    gap: 10,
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
  subtitle: {
    fontSize: 14,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: -4,
    marginBottom: 2,
  },
  heroCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    padding: 15,
    gap: 6,
    ...POST_JOB_SHADOWS.card,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    lineHeight: 24,
  },
  heroBudget: {
    fontSize: 22,
    fontWeight: "800",
    color: POST_JOB_COLORS.primaryDark,
  },
  heroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  heroMetaText: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
    flex: 1,
  },
  previewBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 6,
    minHeight: 44,
    borderRadius: 11,
    backgroundColor: POST_JOB_COLORS.primaryDeep,
  },
  previewBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: POST_JOB_COLORS.white,
  },
  errorCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  fixBtn: {
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.error,
    alignItems: "center",
    justifyContent: "center",
  },
  fixBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  sectionCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 13,
    ...POST_JOB_SHADOWS.card,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  secTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  secLine1: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  secLine2: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
  },
  editBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
  },
  editBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primary,
  },
  privacyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  privacyText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
});
