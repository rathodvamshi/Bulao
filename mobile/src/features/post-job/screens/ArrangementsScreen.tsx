import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  SUBCATEGORY_BY_ID,
  formatCompensationLabel,
  formatDemoSummary,
  formatScheduleSummary,
  formatTeachingModeLabel,
  generateDeterministicJobTitle,
  getLocalizedText,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { ApiError, getCurrentAuthToken } from "../../../api/client";
import { invalidateJobLifecycleQueries } from "../../../api/jobLifecycleCache";
import { queryKeys, queryScopeId } from "../../../api/queryConfig";
import { publishJobV2, updateJobV2 } from "../api/postJobApi";
import { CompensationEditor } from "../components/CompensationEditor";
import { DemoEditor } from "../components/DemoEditor";
import { JobLocationSelector } from "../components/JobLocationSelector";
import { JobPostSuccessView } from "../components/JobPostSuccessView";
import { JobPreviewSheet } from "../components/JobPreviewSheet";
import { QuestionSection } from "../components/QuestionSection";
import { ScheduleEditor } from "../components/ScheduleEditor";
import { StickyFooter } from "../components/StickyFooter";
import { useJobDraftStore } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";

type Props = {
  organizationId?: string | null;
  onBack: () => void;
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

export function ArrangementsScreen({
  organizationId,
  onBack,
  onViewJob,
  onGoDashboard,
  onRestartNew,
  onSuccessStateChange,
}: Props) {
  const queryClient = useQueryClient();
  const { language, strings } = usePostJobStrings();

  const [previewOpen, setPreviewOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<SuccessResult>(null);

  useEffect(() => {
    onSuccessStateChange?.(Boolean(successResult));
    return () => {
      onSuccessStateChange?.(false);
    };
  }, [onSuccessStateChange, successResult]);

  const mode = useJobDraftStore((s) => s.mode);
  const editingJobId = useJobDraftStore((s) => s.editingJobId);
  const draft = useJobDraftStore((s) => s.draft);
  const errors = useJobDraftStore((s) => s.errors);
  const submissionKey = useJobDraftStore((s) => s.submissionKey);
  const isSubmitting = useJobDraftStore((s) => s.isSubmitting);
  const offlinePendingRetry = useJobDraftStore((s) => s.offlinePendingRetry);

  const setLocation = useJobDraftStore((s) => s.setLocation);
  const setSchedule = useJobDraftStore((s) => s.setSchedule);
  const setCompensation = useJobDraftStore((s) => s.setCompensation);
  const setDemo = useJobDraftStore((s) => s.setDemo);
  const setCustomText = useJobDraftStore((s) => s.setCustomText);
  const validateAll = useJobDraftStore((s) => s.validateAll);
  const setSubmitting = useJobDraftStore((s) => s.setSubmitting);
  const setOfflinePendingRetry = useJobDraftStore((s) => s.setOfflinePendingRetry);
  const clearSavedDraft = useJobDraftStore((s) => s.clearSavedDraft);
  const rotateSubmissionKey = useJobDraftStore((s) => s.rotateSubmissionKey);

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

  const handleOpenPreview = () => {
    setSubmitError(null);
    const check = validateAll();
    if (check.valid) {
      setPreviewOpen(true);
    }
  };

  const handleConfirmSubmit = async () => {
    if (isSubmitting) return;
    const submittedUserId = useJobDraftStore.getState().activeUserId;
    const submittedToken = getCurrentAuthToken();
    if (!submittedUserId || !submittedToken) return;

    const isSameOwner = () =>
      useJobDraftStore.getState().activeUserId === submittedUserId &&
      getCurrentAuthToken() === submittedToken;

    setSubmitError(null);
    setOfflinePendingRetry(false, submittedUserId);
    setSubmitting(true, submittedUserId);

    try {
      const check = validateAll();
      if (!check.valid) {
        setSubmitting(false, submittedUserId);
        setSubmitError(check.issues[0]?.message ?? "Please review your job details.");
        return;
      }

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
          title: generateDeterministicJobTitle(draft, language),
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
        title: res.title || generateDeterministicJobTitle(draft, language),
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

  const subDef = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
  const subName = subDef ? getLocalizedText(subDef.name, language) : draft.subcategoryId;
  const modeName = formatTeachingModeLabel(draft.teachingMode, language);
  const compSummary = formatCompensationLabel(draft.compensation, language);
  const schedSummary = formatScheduleSummary({ schedule: draft.schedule }, language);

  const reqLabel = "Required";
  const optLabel = "Optional";

  return (
    <View style={styles.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Stage 1+2 Context Summary Pill */}
        <View style={[styles.contextBar, POST_JOB_SHADOWS.card]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.contextSummary} numberOfLines={1}>
              {subName} • {modeName} • {draft.tutorArrangement.totalTutorsNeeded}{" "}
              {draft.tutorArrangement.totalTutorsNeeded > 1 ? "tutors" : "tutor"}
            </Text>
          </View>
          <Pressable onPress={onBack} accessibilityRole="button" style={styles.editPrevBtn}>
            <Text style={styles.editPrevText}>
              Edit
            </Text>
          </Pressable>
        </View>

        <View style={styles.intro}>
          <Text style={styles.title}>{strings.stage3.title}</Text>
          <Text style={styles.subtitle}>{strings.stage3.subtitle}</Text>
        </View>

        <QuestionSection
          title={strings.stage3.locationSection}
          summaryText={draft.location.area || undefined}
          badgeText={reqLabel}
          badgeTone="required"
          iconName="location-outline"
          defaultExpanded
        >
          <JobLocationSelector
            teachingMode={draft.teachingMode}
            location={draft.location}
            onChange={setLocation}
          />
        </QuestionSection>

        <QuestionSection
          title={strings.stage3.scheduleSection}
          summaryText={schedSummary}
          badgeText={reqLabel}
          badgeTone="required"
          iconName="calendar-outline"
          collapsible
          defaultExpanded
        >
          <ScheduleEditor
            schedule={draft.schedule}
            language={language}
            onChange={setSchedule}
          />
        </QuestionSection>

        <QuestionSection
          title={strings.stage3.compensationSection}
          summaryText={compSummary}
          badgeText={reqLabel}
          badgeTone="required"
          iconName="cash-outline"
          collapsible
          defaultExpanded
        >
          <CompensationEditor
            compensation={draft.compensation}
            language={language}
            onChange={setCompensation}
          />
        </QuestionSection>

        <QuestionSection
          title={strings.stage3.demoSection}
          summaryText={formatDemoSummary(draft.demo, language)}
          badgeText={optLabel}
          iconName="play-circle-outline"
          collapsible
          defaultExpanded={draft.demo.offered}
        >
          <DemoEditor demo={draft.demo} language={language} onChange={setDemo} />
        </QuestionSection>

        <QuestionSection
          title={strings.stage3.notesSection}
          summaryText={draft.additionalNotes ? draft.additionalNotes.slice(0, 40) : undefined}
          badgeText={optLabel}
          iconName="create-outline"
          collapsible
          defaultExpanded={false}
        >
          <TextInput
            value={draft.additionalNotes ?? ""}
            onChangeText={(txt) => setCustomText({ additionalNotes: txt })}
            placeholder={strings.stage3.notesPlaceholder}
            placeholderTextColor={POST_JOB_COLORS.textMuted}
            multiline
            maxLength={500}
            style={styles.notesInput}
          />
        </QuestionSection>
      </ScrollView>

      <StickyFooter
        primaryLabel={
          mode === "edit" ? strings.stage3.saveChangesBtn : strings.stage3.previewAndPostBtn
        }
        onPrimaryPress={handleOpenPreview}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        summaryHint={`${compSummary} • ${schedSummary}`}
        errorMessage={errors[0]?.message ?? null}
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
        onConfirm={handleConfirmSubmit}
        onClose={() => {
          setPreviewOpen(false);
          setSubmitError(null);
        }}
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
    gap: 8,
  },
  contextSummary: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  editPrevBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  editPrevText: {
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
  notesInput: {
    minHeight: 88,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    padding: 12,
    fontSize: 15,
    color: POST_JOB_COLORS.textPrimary,
    textAlignVertical: "top",
  },
});
