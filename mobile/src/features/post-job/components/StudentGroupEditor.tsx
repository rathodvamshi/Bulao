import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  OPTION_LISTS,
  getFilteredOptionsForGroup,
  getLocalizedText,
  getOptionLabel,
  type CatalogueOption,
  type RequirementGroup,
  type SubcategoryId,
  type SupportedLanguage,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS, POST_JOB_LAYOUT } from "../tokens";
import { AnimatedPressable, triggerSmoothLayoutTransition } from "./AnimatedPressable";
import { SearchableOptionsSheet } from "./SearchableOptionsSheet";
import { SelectionChip } from "./SelectionChip";

type Props = {
  subcategoryId: SubcategoryId;
  groups: RequirementGroup[];
  language: SupportedLanguage;
  onUpdateGroup: (index: number, patch: Partial<RequirementGroup>) => void;
  onAddGroup: () => void;
  onRemoveGroup: (index: number) => void;
};

type ActiveSheetState = {
  groupIndex: number;
  field: "classId" | "subjectIds" | "courseId" | "examId" | "topicIds";
  title: string;
  options: CatalogueOption[];
  selectedIds: string[];
  multi: boolean;
} | null;

export function StudentGroupEditor({
  subcategoryId,
  groups,
  language,
  onUpdateGroup,
  onAddGroup,
  onRemoveGroup,
}: Props) {
  const { strings } = usePostJobStrings();
  const [sheet, setSheet] = useState<ActiveSheetState>(null);

  const renderGroupCard = (group: RequirementGroup, idx: number) => {
    const context = getFilteredOptionsForGroup(subcategoryId, group);

    return (
      <View key={group.id} style={styles.groupCard}>
        <View style={styles.groupHeader}>
          <View style={styles.groupTitleRow}>
            <View style={styles.groupIndexBadge}>
              <Ionicons name="person-outline" size={14} color={POST_JOB_COLORS.primaryDark} />
            </View>
            <Text style={styles.groupTitle}>
              {groups.length > 1
                ? `${strings.stage2.studentGroupPrefix} #${idx + 1}`
                : strings.stage2.studentGroupsTitle}
            </Text>
          </View>
          {groups.length > 1 ? (
            <Pressable
              onPress={() => {
                triggerSmoothLayoutTransition();
                onRemoveGroup(idx);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${strings.stage2.removeStudent} ${idx + 1}`}
              style={({ pressed }) => [styles.removeBtn, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="trash-outline" size={16} color={POST_JOB_COLORS.error} />
              <Text style={styles.removeText}>{strings.stage2.removeStudent}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Student count pill stepper */}
        <View style={styles.stepperRow}>
          <Text style={styles.fieldLabel}>{strings.stage2.studentsCountLabel}</Text>
          <View style={styles.stepperPill}>
            <Pressable
              onPress={() =>
                onUpdateGroup(idx, { studentCount: Math.max(1, group.studentCount - 1) })
              }
              accessibilityRole="button"
              accessibilityLabel="Decrease student count"
              style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="remove" size={18} color={POST_JOB_COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.stepValue}>{group.studentCount}</Text>
            <Pressable
              onPress={() =>
                onUpdateGroup(idx, { studentCount: Math.min(20, group.studentCount + 1) })
              }
              accessibilityRole="button"
              accessibilityLabel="Increase student count"
              style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="add" size={18} color={POST_JOB_COLORS.primary} />
            </Pressable>
          </View>
        </View>

        {/* SCHOOL TUITION */}
        {subcategoryId === "school-tuition" ? (
          <View style={styles.fieldsStack}>
            <Text style={styles.fieldLabel}>{strings.stage2.classLabel} *</Text>
            <AnimatedPressable
              onPress={() =>
                setSheet({
                  groupIndex: idx,
                  field: "classId",
                  title: strings.stage2.classLabel,
                  options: OPTION_LISTS.schoolClasses,
                  selectedIds: group.classId ? [group.classId] : [],
                  multi: false,
                })
              }
              accessibilityRole="button"
              scaleTo={0.985}
              style={[styles.selectBtn, group.classId && styles.selectBtnFilled]}
            >
              <View style={styles.selectInner}>
                {group.classId ? (
                  <Ionicons name="checkmark-circle" size={19} color={POST_JOB_COLORS.primary} />
                ) : (
                  <Ionicons name="school-outline" size={19} color={POST_JOB_COLORS.textMuted} />
                )}
                <Text
                  style={group.classId ? styles.selectBtnTextFilled : styles.selectBtnPlaceholder}
                  numberOfLines={1}
                >
                  {group.classId
                    ? getOptionLabel("schoolClasses", group.classId, language)
                    : strings.stage2.classLabel}
                </Text>
              </View>
              <Ionicons name="chevron-down" size={19} color={POST_JOB_COLORS.textSecondary} />
            </AnimatedPressable>

            <View style={styles.subDivider} />

            <Text style={styles.fieldLabel}>{strings.stage2.boardLabel}</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.schoolBoards.map((board) => (
                <SelectionChip
                  key={board.id}
                  label={getLocalizedText(board.label, language)}
                  selected={group.boardId === board.id}
                  onPress={() => onUpdateGroup(idx, { boardId: board.id })}
                />
              ))}
            </View>

            {context.showStream ? (
              <View style={styles.fieldsStack}>
                <Text style={styles.fieldLabel}>{strings.stage2.streamLabel}</Text>
                <View style={styles.chipRow}>
                  {OPTION_LISTS.schoolStreams.map((stream) => (
                    <SelectionChip
                      key={stream.id}
                      label={getLocalizedText(stream.label, language)}
                      selected={group.streamId === stream.id}
                      onPress={() => onUpdateGroup(idx, { streamId: stream.id })}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.subDivider} />

            <View style={styles.labelWithCountRow}>
              <Text style={styles.fieldLabel}>{strings.stage2.subjectsLabel} *</Text>
              {group.subjectIds.length > 0 ? (
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{group.subjectIds.length} selected</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.chipRow}>
              {context.subjects.slice(0, 8).map((subj) => {
                const selected = group.subjectIds.includes(subj.id);
                return (
                  <SelectionChip
                    key={subj.id}
                    label={getLocalizedText(subj.shortLabel ?? subj.label, language)}
                    selected={selected}
                    onPress={() =>
                      onUpdateGroup(idx, {
                        subjectIds: selected
                          ? group.subjectIds.filter((s) => s !== subj.id)
                          : [...group.subjectIds, subj.id],
                      })
                    }
                  />
                );
              })}
              {context.subjects.length > 8 ? (
                <SelectionChip
                  label={`${strings.stage2.selectSubjectsBtn} (${group.subjectIds.length})`}
                  selected={group.subjectIds.length > 0}
                  iconName="search-outline"
                  onPress={() =>
                    setSheet({
                      groupIndex: idx,
                      field: "subjectIds",
                      title: strings.stage2.subjectsLabel,
                      options: context.subjects,
                      selectedIds: group.subjectIds,
                      multi: true,
                    })
                  }
                />
              ) : null}
            </View>

            <View style={styles.subDivider} />

            <Text style={styles.fieldLabel}>{strings.stage2.levelLabel}</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.learnerLevels.map((lvl) => (
                <SelectionChip
                  key={lvl.id}
                  label={getLocalizedText(lvl.label, language)}
                  selected={group.levelId === lvl.id}
                  onPress={() => onUpdateGroup(idx, { levelId: lvl.id })}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>{strings.stage2.mediumLabel}</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.instructionMediums.map((med) => (
                <SelectionChip
                  key={med.id}
                  label={getLocalizedText(med.label, language)}
                  selected={group.mediumId === med.id}
                  onPress={() => onUpdateGroup(idx, { mediumId: med.id })}
                />
              ))}
            </View>
          </View>
        ) : null}

        {/* COLLEGE TUITION */}
        {subcategoryId === "college-tuition" ? (
          <View style={styles.fieldsStack}>
            <Text style={styles.fieldLabel}>{strings.stage2.courseLabel} *</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.collegeCourses.slice(0, 6).map((course) => (
                <SelectionChip
                  key={course.id}
                  label={getLocalizedText(course.label, language)}
                  selected={group.courseId === course.id}
                  onPress={() => onUpdateGroup(idx, { courseId: course.id })}
                />
              ))}
              <SelectionChip
                label="All courses..."
                selected={false}
                iconName="search-outline"
                onPress={() =>
                  setSheet({
                    groupIndex: idx,
                    field: "courseId",
                    title: strings.stage2.courseLabel,
                    options: OPTION_LISTS.collegeCourses,
                    selectedIds: group.courseId ? [group.courseId] : [],
                    multi: false,
                  })
                }
              />
            </View>

            <View style={styles.subDivider} />
            <Text style={styles.fieldLabel}>{strings.stage2.branchLabel}</Text>
            <View style={styles.chipRow}>
              {context.branches.map((branch) => (
                <SelectionChip
                  key={branch.id}
                  label={getLocalizedText(branch.label, language)}
                  selected={group.branchId === branch.id}
                  onPress={() => onUpdateGroup(idx, { branchId: branch.id })}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>{strings.stage2.yearLabel}</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.collegeYears.map((yr) => (
                <SelectionChip
                  key={yr.id}
                  label={getLocalizedText(yr.label, language)}
                  selected={group.yearSemesterId === yr.id}
                  onPress={() => onUpdateGroup(idx, { yearSemesterId: yr.id })}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>{strings.stage2.purposeLabel}</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.collegePurposes.map((p) => (
                <SelectionChip
                  key={p.id}
                  label={getLocalizedText(p.label, language)}
                  selected={group.purposeId === p.id}
                  onPress={() => onUpdateGroup(idx, { purposeId: p.id })}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>{strings.stage2.subjectsLabel}</Text>
            <AnimatedPressable
              onPress={() =>
                setSheet({
                  groupIndex: idx,
                  field: "subjectIds",
                  title: strings.stage2.subjectsLabel,
                  options: context.subjects,
                  selectedIds: group.subjectIds,
                  multi: true,
                })
              }
              scaleTo={0.985}
              style={[styles.selectBtn, group.subjectIds.length > 0 && styles.selectBtnFilled]}
            >
              <Text
                style={
                  group.subjectIds.length > 0 ? styles.selectBtnTextFilled : styles.selectBtnPlaceholder
                }
                numberOfLines={2}
              >
                {group.subjectIds.length > 0
                  ? group.subjectIds
                      .map((id) => getOptionLabel("collegeSubjects", id, language))
                      .join(", ")
                  : strings.stage2.selectSubjectsBtn}
              </Text>
              <Ionicons name="search-outline" size={20} color={POST_JOB_COLORS.textSecondary} />
            </AnimatedPressable>
          </View>
        ) : null}

        {/* COMPETITIVE EXAMS */}
        {subcategoryId === "competitive-exams" ? (
          <View style={styles.fieldsStack}>
            <Text style={styles.fieldLabel}>{strings.stage2.examLabel} *</Text>
            <AnimatedPressable
              onPress={() =>
                setSheet({
                  groupIndex: idx,
                  field: "examId",
                  title: strings.stage2.examLabel,
                  options: OPTION_LISTS.competitiveExams,
                  selectedIds: group.examId ? [group.examId] : [],
                  multi: false,
                })
              }
              scaleTo={0.985}
              style={[styles.selectBtn, group.examId && styles.selectBtnFilled]}
            >
              <View style={styles.selectInner}>
                {group.examId ? (
                  <Ionicons name="checkmark-circle" size={19} color={POST_JOB_COLORS.primary} />
                ) : (
                  <Ionicons name="trophy-outline" size={19} color={POST_JOB_COLORS.textMuted} />
                )}
                <Text
                  style={group.examId ? styles.selectBtnTextFilled : styles.selectBtnPlaceholder}
                  numberOfLines={1}
                >
                  {group.examId
                    ? getOptionLabel("competitiveExams", group.examId, language)
                    : strings.stage2.examLabel}
                </Text>
              </View>
              <Ionicons name="search-outline" size={20} color={POST_JOB_COLORS.textSecondary} />
            </AnimatedPressable>

            <Text style={styles.fieldLabel}>{strings.stage2.examScopeLabel}</Text>
            <View style={styles.chipRow}>
              {OPTION_LISTS.competitiveExamScopes.map((sc) => (
                <SelectionChip
                  key={sc.id}
                  label={getLocalizedText(sc.label, language)}
                  selected={group.examScopeId === sc.id}
                  onPress={() => onUpdateGroup(idx, { examScopeId: sc.id })}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>{strings.stage2.subjectsLabel}</Text>
            <View style={styles.chipRow}>
              {context.subjects.map((sub) => {
                const selected = group.subjectIds.includes(sub.id);
                return (
                  <SelectionChip
                    key={sub.id}
                    label={getLocalizedText(sub.label, language)}
                    selected={selected}
                    onPress={() =>
                      onUpdateGroup(idx, {
                        subjectIds: selected
                          ? group.subjectIds.filter((x) => x !== sub.id)
                          : [...group.subjectIds, sub.id],
                      })
                    }
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {/* COMPUTER / VOCATIONAL / LANGUAGES & CREATIVE */}
        {(subcategoryId === "computer-it-courses" ||
          subcategoryId === "vocational-skills" ||
          subcategoryId === "languages-creative") ? (
          <View style={styles.fieldsStack}>
            <View style={styles.labelWithCountRow}>
              <Text style={styles.fieldLabel}>{strings.stage2.topicsLabel} *</Text>
              {group.topicIds.length > 0 ? (
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{group.topicIds.length} selected</Text>
                </View>
              ) : null}
            </View>
            {(() => {
              const listKey =
                subcategoryId === "computer-it-courses"
                  ? "computerTopics"
                  : subcategoryId === "vocational-skills"
                    ? "vocationalSkills"
                    : "languagesCreativeTopics";
              const list = OPTION_LISTS[listKey];
              return (
                <>
                  <View style={styles.chipRow}>
                    {list.slice(0, 8).map((opt) => {
                      const selected = group.topicIds.includes(opt.id);
                      return (
                        <SelectionChip
                          key={opt.id}
                          label={getLocalizedText(opt.label, language)}
                          selected={selected}
                          onPress={() =>
                            onUpdateGroup(idx, {
                              topicIds: selected
                                ? group.topicIds.filter((x) => x !== opt.id)
                                : [...group.topicIds, opt.id],
                            })
                          }
                        />
                      );
                    })}
                  </View>
                  {list.length > 8 ? (
                    <AnimatedPressable
                      onPress={() =>
                        setSheet({
                          groupIndex: idx,
                          field: "topicIds",
                          title: strings.stage2.topicsLabel,
                          options: list,
                          selectedIds: group.topicIds,
                          multi: true,
                        })
                      }
                      scaleTo={0.985}
                      style={[styles.selectBtn, group.topicIds.length > 0 && styles.selectBtnFilled]}
                    >
                      <Text
                        style={
                          group.topicIds.length > 0
                            ? styles.selectBtnTextFilled
                            : styles.selectBtnPlaceholder
                        }
                      >
                        {strings.stage2.searchSubjectsPlaceholder} ({group.topicIds.length})
                      </Text>
                      <Ionicons name="search-outline" size={20} color={POST_JOB_COLORS.textSecondary} />
                    </AnimatedPressable>
                  ) : null}
                </>
              );
            })()}
          </View>
        ) : null}

        <TextInput
          value={group.notes ?? ""}
          onChangeText={(txt) => onUpdateGroup(idx, { notes: txt })}
          placeholder={strings.stage2.groupNotesPlaceholder}
          placeholderTextColor={POST_JOB_COLORS.textMuted}
          maxLength={300}
          style={styles.notesInput}
        />
      </View>
    );
  };

  return (
    <View style={styles.wrapper}>
      {groups.map(renderGroupCard)}

      {subcategoryId === "school-tuition" && groups.length < 10 ? (
        <AnimatedPressable
          onPress={() => {
            triggerSmoothLayoutTransition();
            onAddGroup();
          }}
          accessibilityRole="button"
          accessibilityLabel={strings.stage2.addAnotherStudent}
          scaleTo={0.98}
          style={styles.addStudentBtn}
        >
          <Ionicons name="person-add-outline" size={18} color={POST_JOB_COLORS.primary} />
          <Text style={styles.addStudentText}>{strings.stage2.addAnotherStudent}</Text>
        </AnimatedPressable>
      ) : null}

      {sheet ? (
        <SearchableOptionsSheet
          visible={Boolean(sheet)}
          title={sheet.title}
          options={sheet.options}
          selectedIds={sheet.selectedIds}
          multi={sheet.multi}
          language={language}
          searchPlaceholder={strings.stage2.searchSubjectsPlaceholder}
          onClose={() => setSheet(null)}
          onSelect={(nextIds) => {
            if (!sheet) return;
            if (sheet.multi) {
              if (sheet.field === "subjectIds") {
                onUpdateGroup(sheet.groupIndex, { subjectIds: nextIds });
              } else if (sheet.field === "topicIds") {
                onUpdateGroup(sheet.groupIndex, { topicIds: nextIds });
              }
            } else {
              const single = nextIds[0];
              if (single) {
                onUpdateGroup(sheet.groupIndex, { [sheet.field]: single });
              }
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 12,
  },
  groupCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    padding: 14,
    gap: 12,
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  groupTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  groupIndexBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  groupTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  removeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 38,
    paddingHorizontal: 8,
  },
  removeText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  stepperPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    borderRadius: 10,
    padding: 4,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.surface,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: {
    fontSize: 16,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    minWidth: 26,
    textAlign: "center",
  },
  fieldsStack: {
    gap: 8,
  },
  subDivider: {
    height: 1,
    backgroundColor: POST_JOB_COLORS.border,
    marginVertical: 4,
    opacity: 0.65,
  },
  labelWithCountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  countBadge: {
    backgroundColor: POST_JOB_COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  countBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  fieldLabel: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 2,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  selectBtn: {
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  selectInner: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selectBtnFilled: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  selectBtnPlaceholder: {
    fontSize: 15,
    color: POST_JOB_COLORS.textSecondary,
    flex: 1,
  },
  selectBtnTextFilled: {
    fontSize: 15,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
    flex: 1,
  },
  notesInput: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 12,
    fontSize: 14.5,
    color: POST_JOB_COLORS.textPrimary,
  },
  addStudentBtn: {
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  addStudentText: {
    fontSize: 15,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
});
