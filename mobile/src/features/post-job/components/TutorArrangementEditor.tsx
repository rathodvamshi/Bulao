import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  getOptionLabel,
  type JobAssignmentInput,
  type RequirementGroup,
  type SubcategoryId,
  type SupportedLanguage,
  type TutorArrangement,
  type TutorArrangementType,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS } from "../tokens";
import { SelectionChip } from "./SelectionChip";

type Props = {
  subcategoryId: SubcategoryId;
  arrangement: TutorArrangement;
  groups: RequirementGroup[];
  language: SupportedLanguage;
  minTutorsFloor?: number;
  onChange: (patch: Partial<TutorArrangement>) => void;
};

export function TutorArrangementEditor({
  subcategoryId,
  arrangement,
  groups,
  language,
  minTutorsFloor = 0,
  onChange,
}: Props) {
  const { strings } = usePostJobStrings();

  const allSelectedIds = Array.from(
    new Set(groups.flatMap((g) => [...g.subjectIds, ...g.topicIds])),
  );

  const handleModeSwitch = (type: TutorArrangementType) => {
    if (type === "single_tutor") {
      onChange({
        arrangementType: "single_tutor",
        totalTutorsNeeded: Math.max(1, minTutorsFloor),
        assignments: [
          {
            id: "assign-1",
            title: "Primary Tutor",
            subjectIds: allSelectedIds,
            groupIds: groups.map((g) => g.id),
            requiredTutors: Math.max(1, minTutorsFloor),
          },
        ],
      });
      return;
    }

    if (type === "tutor_per_subject" && allSelectedIds.length > 0) {
      const listKey =
        subcategoryId === "school-tuition"
          ? "schoolSubjects"
          : subcategoryId === "college-tuition"
            ? "collegeSubjects"
            : subcategoryId === "competitive-exams"
              ? "competitiveExamSubjects"
              : subcategoryId === "computer-it-courses"
                ? "computerTopics"
                : subcategoryId === "vocational-skills"
                  ? "vocationalSkills"
                  : "languagesCreativeTopics";

      const perSubjectAssignments: JobAssignmentInput[] = allSelectedIds.map((subId, idx) => ({
        id: `assign-${idx + 1}`,
        title: `${getOptionLabel(listKey, subId, language, true)} Tutor`,
        subjectIds: [subId],
        groupIds: groups.map((g) => g.id),
        requiredTutors: 1,
      }));
      onChange({
        arrangementType: "tutor_per_subject",
        totalTutorsNeeded: perSubjectAssignments.length,
        assignments: perSubjectAssignments,
      });
      return;
    }

    onChange({
      arrangementType: "multiple_tutors",
      totalTutorsNeeded: Math.max(2, arrangement.totalTutorsNeeded, minTutorsFloor),
      assignments: [
        {
          id: "assign-1",
          title: "Lead Tutor",
          subjectIds: allSelectedIds,
          groupIds: groups.map((g) => g.id),
          requiredTutors: Math.max(2, arrangement.totalTutorsNeeded, minTutorsFloor),
        },
      ],
    });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.chipRow}>
        <SelectionChip
          label={strings.stage2.singleTutor}
          selected={arrangement.arrangementType === "single_tutor"}
          onPress={() => handleModeSwitch("single_tutor")}
        />
        <SelectionChip
          label={strings.stage2.multipleTutors}
          selected={arrangement.arrangementType === "multiple_tutors"}
          onPress={() => handleModeSwitch("multiple_tutors")}
        />
        {allSelectedIds.length > 1 ? (
          <SelectionChip
            label={strings.stage2.tutorPerSubject}
            selected={arrangement.arrangementType === "tutor_per_subject"}
            onPress={() => handleModeSwitch("tutor_per_subject")}
          />
        ) : null}
      </View>

      {arrangement.arrangementType !== "single_tutor" ? (
        <View style={styles.assignmentsList}>
          {arrangement.assignments.map((slot, idx) => (
            <View key={slot.id} style={styles.slotCard}>
              <View style={styles.slotRow}>
                <TextInput
                  value={slot.title}
                  onChangeText={(txt) => {
                    const updated = arrangement.assignments.map((a, i) =>
                      i === idx ? { ...a, title: txt } : a,
                    );
                    onChange({ assignments: updated });
                  }}
                  placeholder={strings.stage2.tutorRoleTitle}
                  placeholderTextColor={POST_JOB_COLORS.textMuted}
                  style={styles.slotTitleInput}
                  maxLength={80}
                />
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => {
                      const nextCount = Math.max(1, slot.requiredTutors - 1);
                      const updated = arrangement.assignments.map((a, i) =>
                        i === idx ? { ...a, requiredTutors: nextCount } : a,
                      );
                      onChange({ assignments: updated });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Decrease tutors for slot"
                    style={styles.stepBtn}
                  >
                    <Ionicons name="remove" size={18} color={POST_JOB_COLORS.textPrimary} />
                  </Pressable>
                  <Text style={styles.stepCount}>{slot.requiredTutors}</Text>
                  <Pressable
                    onPress={() => {
                      const nextCount = Math.min(20, slot.requiredTutors + 1);
                      const updated = arrangement.assignments.map((a, i) =>
                        i === idx ? { ...a, requiredTutors: nextCount } : a,
                      );
                      onChange({ assignments: updated });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Increase tutors for slot"
                    style={styles.stepBtn}
                  >
                    <Ionicons name="add" size={18} color={POST_JOB_COLORS.textPrimary} />
                  </Pressable>
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  assignmentsList: {
    gap: 8,
  },
  slotCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    padding: 10,
  },
  slotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  slotTitleInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 12,
    fontSize: 14.5,
    color: POST_JOB_COLORS.textPrimary,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepCount: {
    fontSize: 15,
    fontWeight: "600",
    minWidth: 20,
    textAlign: "center",
    color: POST_JOB_COLORS.textPrimary,
  },
});
