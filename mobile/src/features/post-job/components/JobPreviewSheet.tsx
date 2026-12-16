import React, { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  generateDeterministicJobTitle,
  type JobDraftV2,
  type SupportedLanguage,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { triggerSmoothLayoutTransition } from "./AnimatedPressable";
import { JobListingPresentation } from "./JobListingPresentation";
import { StickyFooter } from "./StickyFooter";

type Props = {
  visible: boolean;
  mode: "create" | "edit" | "repost";
  draft: JobDraftV2;
  language: SupportedLanguage;
  isSubmitting: boolean;
  errorMessage?: string | null;
  offlinePendingRetry: boolean;
  onChangeTitle: (customTitle: string) => void;
  onConfirm: () => void;
  onClose: () => void;
};

export function JobPreviewSheet({
  visible,
  mode,
  draft,
  language,
  isSubmitting,
  errorMessage,
  offlinePendingRetry,
  onChangeTitle,
  onConfirm,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const { strings } = usePostJobStrings();
  const [editingTitle, setEditingTitle] = useState(false);

  const autoTitle = generateDeterministicJobTitle({ ...draft, customTitle: undefined }, language);
  const hasCustomOverride = Boolean(
    draft.customTitle?.trim() && draft.customTitle.trim() !== autoTitle,
  );

  const editTitleBtnLabel =
    language === "te" ? "శీర్షిక మార్చండి" : language === "hi" ? "शीर्षक बदलें" : "Edit title";
  const doneLabel = language === "te" ? "పూర్తయింది" : language === "hi" ? "हो गया" : "Done";
  const resetLabel =
    language === "te" ? "ఆటో శీర్షిక" : language === "hi" ? "ऑटो शीर्षक" : "Reset";
  const privacyShort =
    language === "te"
      ? "మీ ఫోన్ నంబర్ మరియు ఇంటి చిరునామా గోప్యంగా ఉంటాయి."
      : language === "hi"
        ? "आपका फोन नंबर और घर का पता निजी रहता है।"
        : "Your phone number and exact address stay private.";

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: Math.max(insets.top, 10) }]}>
        {/* Clean Sheet Header */}
        <View style={styles.headerCard}>
          <View style={styles.grabHandle} />
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{strings.preview.sheetTitle}</Text>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  triggerSmoothLayoutTransition();
                  setEditingTitle((v) => !v);
                }}
                accessibilityRole="button"
                style={styles.titleTogglePill}
              >
                <Ionicons
                  name={editingTitle ? "checkmark-outline" : "create-outline"}
                  size={15}
                  color={POST_JOB_COLORS.primaryDark}
                />
                <Text style={styles.titleToggleText}>
                  {editingTitle ? doneLabel : editTitleBtnLabel}
                </Text>
              </Pressable>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={strings.preview.editDetailsBtn}
                style={styles.closeBtn}
              >
                <View style={styles.closeCircle}>
                  <Ionicons name="close" size={20} color={POST_JOB_COLORS.textPrimary} />
                </View>
              </Pressable>
            </View>
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Optional Title Editor (only shown when user taps Edit title) */}
          {editingTitle ? (
            <View style={[styles.titleEditCard, POST_JOB_SHADOWS.card]}>
              <View style={styles.titleHeaderRow}>
                <Text style={styles.titleEditLabel}>{strings.preview.editTitleLabel}</Text>
                {hasCustomOverride ? (
                  <Pressable
                    onPress={() => onChangeTitle("")}
                    accessibilityRole="button"
                    style={styles.resetPill}
                  >
                    <Ionicons name="refresh" size={13} color={POST_JOB_COLORS.primaryDark} />
                    <Text style={styles.resetPillText}>{resetLabel}</Text>
                  </Pressable>
                ) : null}
              </View>
              <TextInput
                value={draft.customTitle ?? ""}
                onChangeText={onChangeTitle}
                placeholder={autoTitle}
                placeholderTextColor={POST_JOB_COLORS.textMuted}
                maxLength={100}
                style={styles.titleInput}
              />
            </View>
          ) : null}

          {/* Tutor-facing Preview */}
          <JobListingPresentation data={draft} language={language} locationExactHidden={true} />

          {/* Compact 1-line Privacy Pill */}
          <View style={styles.safetyBanner}>
            <Ionicons name="shield-checkmark" size={17} color={POST_JOB_COLORS.primaryDark} />
            <Text style={styles.safetyText}>{privacyShort}</Text>
          </View>

          {offlinePendingRetry ? (
            <View style={styles.offlineCard}>
              <Ionicons name="cloud-offline-outline" size={22} color={POST_JOB_COLORS.warning} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.offlineTitle}>{strings.errors.offlineQueuedTitle}</Text>
                <Text style={styles.offlineBody}>{strings.errors.offlineQueuedBody}</Text>
              </View>
            </View>
          ) : null}
        </ScrollView>

        <StickyFooter
          primaryLabel={
            offlinePendingRetry
              ? strings.errors.retryBtn
              : mode === "edit"
                ? strings.preview.confirmUpdateBtn
                : strings.preview.confirmPostBtn
          }
          onPrimaryPress={onConfirm}
          secondaryLabel={strings.preview.editDetailsBtn}
          onSecondaryPress={onClose}
          loading={isSubmitting}
          errorMessage={errorMessage}
          showForwardArrow={false}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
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
    marginTop: 6,
    marginBottom: 4,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: POST_JOB_LAYOUT.screenPadding,
    paddingRight: 8,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  titleTogglePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  titleToggleText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  closeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingHorizontal: POST_JOB_LAYOUT.screenPadding,
    paddingTop: 14,
    paddingBottom: 24,
    gap: 12,
  },
  titleEditCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    padding: 14,
    gap: 8,
  },
  titleHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleEditLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: POST_JOB_COLORS.textSecondary,
  },
  resetPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  resetPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  titleInput: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  safetyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  safetyText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
  offlineCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  offlineTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.warning,
  },
  offlineBody: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
  },
});
