import React, { useMemo, useState } from "react";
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
import {
  PREFERRED_LANGUAGES,
  SUBCATEGORY_BY_ID,
  TUTOR_EXPERIENCE_LEVELS,
  TUTOR_GENDERS,
  TUTOR_QUALIFICATIONS,
  TUTOR_RESPONSIBILITIES,
  getLocalizedText,
  getOptionLabel,
  type JobAssignmentInput,
  type SupportedLanguage,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { AnimatedPressable, triggerSmoothLayoutTransition } from "../components/AnimatedPressable";
import { SmoothAccordion, SmoothChevron } from "../components/SmoothAccordion";
import { StickyFooter } from "../components/StickyFooter";
import { useJobDraftStore } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { usePostJobResponsive } from "../responsive";

type Props = {
  onBack: () => void;
  onNext: () => void;
};

type OpenSection = "tutors" | "experience" | "language" | "more" | null;

type Stage3Copy = {
  stepLabel: string;
  heading: string;
  tutorsCardTitle: string;
  oneTutorTitle: string;
  oneTutorSub: string;
  multipleTutorsTitle: string;
  multipleTutorsSub: string;
  eitherTitle: string;
  eitherSub: string;
  tutorCountLabel: string;
  assignBtn: string;
  assignModalTitle: string;
  assignModalDone: string;
  addTutorBtn: string;
  unassignedWarn: string;
  tutorPrefix: string;
  genderTitle: string;
  optionalTag: string;
  expTitle: string;
  customYearsPlaceholder: string;
  langTitle: string;
  anyLang: string;
  moreLangs: string;
  fewerLangs: string;
  matchAny: string;
  matchAll: string;
  moreTitle: string;
  qualificationLabel: string;
  responsibilitiesLabel: string;
  notesPlaceholder: string;
  studentSingular: string;
  studentPlural: string;
  allSubjects: string;
  tutorsUnit: string;
};

const COPY: Record<SupportedLanguage, Stage3Copy> = {
  en: {
    stepLabel: "STEP 3 OF 8",
    heading: "Who should teach?",
    tutorsCardTitle: "How many tutors?",
    oneTutorTitle: "One tutor",
    oneTutorSub: "Teaches all subjects",
    multipleTutorsTitle: "Multiple tutors",
    multipleTutorsSub: "Different tutors per subject or student",
    eitherTitle: "Either is fine",
    eitherSub: "Open to one or multiple",
    tutorCountLabel: "Number of tutors",
    assignBtn: "Assign what each tutor teaches",
    assignModalTitle: "Assign tutors",
    assignModalDone: "Done",
    addTutorBtn: "Add tutor",
    unassignedWarn: "Some subjects are not assigned yet",
    tutorPrefix: "Tutor",
    genderTitle: "Preferred tutor",
    optionalTag: "Optional",
    expTitle: "Teaching experience",
    customYearsPlaceholder: "Min years (e.g. 2)",
    langTitle: "Teaching language",
    anyLang: "Any language",
    moreLangs: "More languages",
    fewerLangs: "Fewer languages",
    matchAny: "Any one",
    matchAll: "All selected",
    moreTitle: "More preferences",
    qualificationLabel: "Qualification",
    responsibilitiesLabel: "Teaching responsibilities",
    notesPlaceholder: "Other instructions (optional)",
    studentSingular: "student",
    studentPlural: "students",
    allSubjects: "All subjects",
    tutorsUnit: "tutors",
  },
  te: {
    stepLabel: "దశ 3 / 8",
    heading: "ఎవరు ట్యూషన్ చెప్పాలి?",
    tutorsCardTitle: "ఎంతమంది ట్యూటర్లు కావాలి?",
    oneTutorTitle: "ఒక ట్యూటర్",
    oneTutorSub: "అన్ని సబ్జెక్టులు ఒకరే చెబుతారు",
    multipleTutorsTitle: "ఎక్కువ మంది ట్యూటర్లు",
    multipleTutorsSub: "వేరు వేరు సబ్జెక్టులకు వేరు ట్యూటర్లు",
    eitherTitle: "ఏదైనా పరవాలేదు",
    eitherSub: "ఒకరు లేదా ఎక్కువ మంది",
    tutorCountLabel: "ట్యూటర్ల సంఖ్య",
    assignBtn: "ప్రతి ట్యూటర్ ఏమి చెప్పాలో ఎంచుకోండి",
    assignModalTitle: "ట్యూటర్ల కేటాయింపు",
    assignModalDone: "పూర్తయింది",
    addTutorBtn: "ట్యూటర్‌ను జోడించండి",
    unassignedWarn: "కొన్ని సబ్జెక్టులు ఇంకా కేటాయించలేదు",
    tutorPrefix: "ట్యూటర్",
    genderTitle: "ట్యూటర్ ప్రాధాన్యత",
    optionalTag: "ఐచ్ఛికం",
    expTitle: "బోధనా అనుభవం",
    customYearsPlaceholder: "కనీస సంవత్సరాలు (ఉదా. 2)",
    langTitle: "బోధించే భాష",
    anyLang: "ఏ భాషైనా",
    moreLangs: "మరిన్ని భాషలు",
    fewerLangs: "తక్కువ భాషలు",
    matchAny: "ఏదైనా ఒకటి",
    matchAll: "అన్నీ రావాలి",
    moreTitle: "మరిన్ని ఎంపికలు",
    qualificationLabel: "విద్యార్హత",
    responsibilitiesLabel: "బోధనా బాధ్యతలు",
    notesPlaceholder: "ఇతర సూచనలు (ఐచ్ఛికం)",
    studentSingular: "విద్యార్థి",
    studentPlural: "విద్యార్థులు",
    allSubjects: "అన్ని సబ్జెక్టులు",
    tutorsUnit: "ట్యూటర్లు",
  },
  hi: {
    stepLabel: "चरण 3 / 8",
    heading: "कौन पढ़ाए?",
    tutorsCardTitle: "कितने ट्यूटर चाहिए?",
    oneTutorTitle: "एक ट्यूटर",
    oneTutorSub: "सभी विषय एक ही पढ़ाएंगे",
    multipleTutorsTitle: "एक से अधिक ट्यूटर",
    multipleTutorsSub: "अलग-अलग विषय या छात्र के लिए",
    eitherTitle: "कोई भी विकल्प ठीक है",
    eitherSub: "एक या अधिक दोनों चलेंगे",
    tutorCountLabel: "ट्यूटर की संख्या",
    assignBtn: "हर ट्यूटर को विषय सौंपें",
    assignModalTitle: "ट्यूटर असाइन करें",
    assignModalDone: "हो गया",
    addTutorBtn: "ट्यूटर जोड़ें",
    unassignedWarn: "कुछ विषय अभी असाइन नहीं हैं",
    tutorPrefix: "ट्यूटर",
    genderTitle: "पसंदीदा ट्यूटर",
    optionalTag: "वैकल्पिक",
    expTitle: "पढ़ाने का अनुभव",
    customYearsPlaceholder: "न्यूनतम वर्ष (जैसे 2)",
    langTitle: "पढ़ाने की भाषा",
    anyLang: "कोई भी भाषा",
    moreLangs: "और भाषाएं",
    fewerLangs: "कम भाषाएं",
    matchAny: "कोई एक",
    matchAll: "सभी चुनी हुई",
    moreTitle: "और विकल्प",
    qualificationLabel: "योग्यता",
    responsibilitiesLabel: "पढ़ाने की जिम्मेदारियां",
    notesPlaceholder: "अन्य निर्देश (वैकल्पिक)",
    studentSingular: "छात्र",
    studentPlural: "छात्र",
    allSubjects: "सभी विषय",
    tutorsUnit: "ट्यूटर",
  },
};

export function SchoolTutorPreferencesScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const copy = COPY[language] ?? COPY.en;

  const draft = useJobDraftStore((s) => s.draft);
  const setPreferences = useJobDraftStore((s) => s.setPreferences);
  const setTutorArrangement = useJobDraftStore((s) => s.setTutorArrangement);

  const [openSection, setOpenSection] = useState<OpenSection>(null);
  const [showMoreLangs, setShowMoreLangs] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);

  const subcategoryLabel = useMemo(() => {
    const sub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
    return sub ? getLocalizedText(sub.name, language) : "School tuition";
  }, [draft.subcategoryId, language]);

  // Inherited Stage 2 summary
  const stage2Summary = useMemo(() => {
    const first = draft.requirementGroups[0];
    if (!first) return { primary: "", secondary: "" };

    const totalStudents = draft.requirementGroups.reduce((sum, g) => sum + (g.studentCount || 1), 0);
    const classIds =
      first.classIds && first.classIds.length > 0
        ? first.classIds
        : first.classId
          ? [first.classId]
          : [];
    const classesText = classIds
      .map((id) => getOptionLabel("schoolClasses", id, language, true))
      .join(", ");
    const boardText = first.boardId
      ? first.boardId === "other" && first.customBoardName?.trim()
        ? first.customBoardName.trim()
        : getOptionLabel("schoolBoards", first.boardId, language, true)
      : "";

    const primary = [classesText, boardText].filter(Boolean).join(" · ");
    const studentWord = totalStudents > 1 ? copy.studentPlural : copy.studentSingular;

    const allSubjIds = Array.from(
      new Set(draft.requirementGroups.flatMap((g) => (g.allSubjects ? [] : g.subjectIds))),
    );
    const hasAll = draft.requirementGroups.some((g) => g.allSubjects);
    const subjText = hasAll
      ? copy.allSubjects
      : allSubjIds
          .slice(0, 3)
          .map((id) => getOptionLabel("schoolSubjects", id, language, true))
          .join(", ") + (allSubjIds.length > 3 ? ` +${allSubjIds.length - 3}` : "");

    const secondary = [`${totalStudents} ${studentWord}`, subjText].filter(Boolean).join(" · ");
    return { primary, secondary };
  }, [draft.requirementGroups, language, copy.studentPlural, copy.studentSingular, copy.allSubjects]);

  // Distinct requirements available for multi-tutor assignment
  const allRequirementItems = useMemo(() => {
    const items: { key: string; groupId: string; subjectId: string; label: string }[] = [];
    draft.requirementGroups.forEach((g, gIdx) => {
      const groupPrefix =
        draft.requirementGroups.length > 1 ? `${copy.studentSingular} ${gIdx + 1} · ` : "";
      if (g.allSubjects) {
        items.push({
          key: `${g.id}:all`,
          groupId: g.id,
          subjectId: "all-subjects",
          label: `${groupPrefix}${copy.allSubjects}`,
        });
      } else {
        g.subjectIds.forEach((sid) => {
          items.push({
            key: `${g.id}:${sid}`,
            groupId: g.id,
            subjectId: sid,
            label: `${groupPrefix}${getOptionLabel("schoolSubjects", sid, language, true)}`,
          });
        });
      }
    });
    return items;
  }, [draft.requirementGroups, language, copy.allSubjects, copy.studentSingular]);

  const canDivideWork =
    allRequirementItems.length > 1 || draft.requirementGroups.length > 1;

  const arrangementType = draft.tutorArrangement.arrangementType;
  const isMultiple = arrangementType === "multiple_tutors" || arrangementType === "tutor_per_subject";
  const tutorCount = isMultiple ? Math.max(2, draft.tutorArrangement.totalTutorsNeeded || 2) : 1;

  const toggleSection = (section: OpenSection) => {
    triggerSmoothLayoutTransition();
    setOpenSection((prev) => (prev === section ? null : section));
  };

  const handleSelectArrangement = (nextType: "single_tutor" | "multiple_tutors" | "either") => {
    triggerSmoothLayoutTransition();
    if (nextType === "multiple_tutors") {
      const count = Math.max(2, draft.tutorArrangement.totalTutorsNeeded || 2);
      const existing = draft.tutorArrangement.assignments;
      const nextAssignments: JobAssignmentInput[] =
        existing.length >= 2
          ? existing
          : Array.from({ length: count }, (_, idx) => ({
              id: `assign-${idx + 1}`,
              title: `${copy.tutorPrefix} ${idx + 1}`,
              groupIds: [draft.requirementGroups[idx]?.id ?? draft.requirementGroups[0]?.id ?? "group-1"],
              subjectIds: allRequirementItems[idx] ? [allRequirementItems[idx]!.subjectId] : [],
              requiredTutors: 1,
            }));
      setTutorArrangement({
        arrangementType: "multiple_tutors",
        totalTutorsNeeded: nextAssignments.length,
        assignments: nextAssignments,
      });
    } else {
      setTutorArrangement({
        arrangementType: nextType,
        totalTutorsNeeded: 1,
        assignments: [
          {
            id: "assign-1",
            title: "Primary Tutor",
            groupIds: draft.requirementGroups.map((g) => g.id),
            subjectIds: allRequirementItems.map((i) => i.subjectId),
            requiredTutors: 1,
          },
        ],
      });
      setOpenSection(null);
    }
  };

  const handleTutorCountDelta = (delta: number) => {
    const nextCount = Math.min(10, Math.max(2, tutorCount + delta));
    if (nextCount === tutorCount) return;
    const current = [...draft.tutorArrangement.assignments];
    while (current.length < nextCount) {
      current.push({
        id: `assign-${current.length + 1}`,
        title: `${copy.tutorPrefix} ${current.length + 1}`,
        groupIds: [draft.requirementGroups[0]?.id ?? "group-1"],
        subjectIds: [],
        requiredTutors: 1,
      });
    }
    if (current.length > nextCount) {
      current.length = nextCount;
    }
    setTutorArrangement({
      arrangementType: "multiple_tutors",
      totalTutorsNeeded: nextCount,
      assignments: current,
    });
  };

  const toggleAssignmentSubject = (assignIdx: number, subjectId: string, groupId: string) => {
    const next = draft.tutorArrangement.assignments.map((a, idx) => {
      if (idx !== assignIdx) return a;
      const hasSubj = a.subjectIds.includes(subjectId);
      const subjectIds = hasSubj
        ? a.subjectIds.filter((s) => s !== subjectId)
        : [...a.subjectIds, subjectId];
      const groupIds = a.groupIds.includes(groupId) ? a.groupIds : [...a.groupIds, groupId];
      return { ...a, subjectIds, groupIds };
    });
    setTutorArrangement({ assignments: next });
  };

  const unassignedCount = useMemo(() => {
    if (!isMultiple || allRequirementItems.length === 0) return 0;
    const covered = new Set(
      draft.tutorArrangement.assignments.flatMap((a) => a.subjectIds),
    );
    return allRequirementItems.filter((item) => !covered.has(item.subjectId)).length;
  }, [isMultiple, allRequirementItems, draft.tutorArrangement.assignments]);

  // Summaries for collapsed accordion headers
  const tutorsSummary =
    arrangementType === "either"
      ? copy.eitherTitle
      : isMultiple
        ? `${tutorCount} ${copy.tutorsUnit}`
        : copy.oneTutorTitle;

  const expSummary = useMemo(() => {
    const level = draft.preferences.experienceLevel;
    if (level === "custom" && draft.preferences.customExperienceYears) {
      return `${draft.preferences.customExperienceYears}+ yrs`;
    }
    return getOptionLabel("tutorExperienceLevels", level, language);
  }, [draft.preferences.experienceLevel, draft.preferences.customExperienceYears, language]);

  const langIds = draft.preferences.preferredLanguages;
  const langSummary = useMemo(() => {
    if (langIds.length === 0) return copy.optionalTag;
    const names = langIds.map((id) => getOptionLabel("preferredLanguages", id, language));
    if (names.length === 1) return names[0]!;
    const joiner = draft.preferences.languageMatchMode === "all" ? " + " : " / ";
    return names.join(joiner);
  }, [langIds, draft.preferences.languageMatchMode, language, copy.optionalTag]);

  const selectedQualIds = draft.preferences.qualificationIds ?? [];
  const selectedRespIds = draft.preferences.responsibilityIds ?? [];
  const moreSummary = useMemo(() => {
    const count =
      selectedQualIds.filter((id) => id !== "any").length +
      selectedRespIds.length +
      (draft.preferences.customInstructions?.trim() ? 1 : 0);
    return count > 0 ? `${count} selected` : copy.optionalTag;
  }, [selectedQualIds, selectedRespIds, draft.preferences.customInstructions, copy.optionalTag]);

  const visibleLanguages = showMoreLangs ? PREFERRED_LANGUAGES : PREFERRED_LANGUAGES.slice(0, 3);
  const langTileWidth = responsive.threeColWidth;
  const twoColTileWidth = responsive.twoColWidth;

  const toggleLanguage = (langId: string) => {
    const exists = langIds.includes(langId);
    const next = exists ? langIds.filter((id) => id !== langId) : [...langIds, langId];
    setPreferences({
      preferredLanguages: next,
      languageMatchMode: next.length > 1 ? draft.preferences.languageMatchMode ?? "any" : "any",
    });
  };

  const toggleQualification = (qualId: string) => {
    if (qualId === "any") {
      setPreferences({ qualificationIds: [], qualificationPreference: "any" });
      return;
    }
    const exists = selectedQualIds.includes(qualId);
    const next = exists
      ? selectedQualIds.filter((id) => id !== qualId)
      : [...selectedQualIds.filter((id) => id !== "any"), qualId];
    const primary = (next[0] ?? "any") as typeof draft.preferences.qualificationPreference;
    setPreferences({ qualificationIds: next, qualificationPreference: primary });
  };

  const toggleResponsibility = (respId: string) => {
    const exists = selectedRespIds.includes(respId);
    const next = exists
      ? selectedRespIds.filter((id) => id !== respId)
      : [...selectedRespIds, respId];
    setPreferences({ responsibilityIds: next });
  };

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

        {stage2Summary.primary || stage2Summary.secondary ? (
          <AnimatedPressable
            onPress={onBack}
            accessibilityRole="button"
            scaleTo={0.98}
            style={[styles.card, styles.inheritedCard]}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="school-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              {stage2Summary.primary ? (
                <Text style={styles.inheritedPrimary} numberOfLines={1}>
                  {stage2Summary.primary}
                </Text>
              ) : null}
              {stage2Summary.secondary ? (
                <Text style={styles.inheritedSecondary} numberOfLines={1}>
                  {stage2Summary.secondary}
                </Text>
              ) : null}
            </View>
            <Ionicons name="create-outline" size={18} color={POST_JOB_COLORS.primary} />
          </AnimatedPressable>
        ) : null}

        {/* 1. Tutor arrangement */}
        <View style={[styles.card, openSection === "tutors" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("tutors")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "tutors" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="people-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.tutorsCardTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {tutorsSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "tutors"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "tutors"}>
            <View style={styles.sectionBody}>
              {(
                [
                  {
                    id: "single_tutor",
                    title: copy.oneTutorTitle,
                    sub: copy.oneTutorSub,
                    icon: "person-outline",
                    selected: arrangementType === "single_tutor",
                  },
                  {
                    id: "multiple_tutors",
                    title: copy.multipleTutorsTitle,
                    sub: copy.multipleTutorsSub,
                    icon: "people-outline",
                    selected: isMultiple,
                  },
                  {
                    id: "either",
                    title: copy.eitherTitle,
                    sub: copy.eitherSub,
                    icon: "swap-horizontal-outline",
                    selected: arrangementType === "either",
                  },
                ] as const
              ).map((opt) => (
                <Pressable
                  key={opt.id}
                  onPress={() => handleSelectArrangement(opt.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: opt.selected }}
                  style={[styles.optionRow, opt.selected && styles.optionRowSelected]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={19}
                    color={opt.selected ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
                  />
                  <View style={styles.flex1}>
                    <Text style={[styles.optionTitle, opt.selected && styles.optionTitleSelected]}>
                      {opt.title}
                    </Text>
                    <Text style={styles.optionSub}>{opt.sub}</Text>
                  </View>
                  <View style={[styles.radioDot, opt.selected && styles.radioDotActive]}>
                    {opt.selected ? <View style={styles.radioInner} /> : null}
                  </View>
                </Pressable>
              ))}

              {isMultiple ? (
                <View style={styles.multiTutorBox}>
                  <View style={styles.stepperRow}>
                    <Text style={styles.stepperLabel}>{copy.tutorCountLabel}</Text>
                    <View style={styles.stepperControls}>
                      <Pressable
                        onPress={() => handleTutorCountDelta(-1)}
                        disabled={tutorCount <= 2}
                        style={[styles.stepBtn, tutorCount <= 2 && styles.stepBtnDisabled]}
                      >
                        <Ionicons name="remove" size={16} color={POST_JOB_COLORS.textPrimary} />
                      </Pressable>
                      <Text style={styles.stepValue}>{tutorCount}</Text>
                      <Pressable
                        onPress={() => handleTutorCountDelta(1)}
                        disabled={tutorCount >= 10}
                        style={[styles.stepBtn, tutorCount >= 10 && styles.stepBtnDisabled]}
                      >
                        <Ionicons name="add" size={16} color={POST_JOB_COLORS.textPrimary} />
                      </Pressable>
                    </View>
                  </View>

                  {canDivideWork ? (
                    <AnimatedPressable
                      onPress={() => setAssignModalOpen(true)}
                      accessibilityRole="button"
                      scaleTo={0.98}
                      style={styles.assignBtn}
                    >
                      <Ionicons name="git-branch-outline" size={17} color={POST_JOB_COLORS.primary} />
                      <Text style={styles.assignBtnText}>{copy.assignBtn}</Text>
                      <Ionicons name="chevron-forward" size={16} color={POST_JOB_COLORS.primary} />
                    </AnimatedPressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* 2. Preferred tutor gender */}
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.inlineTitle}>
              <View style={styles.iconBadgeSmall}>
                <Ionicons name="person-circle-outline" size={18} color={POST_JOB_COLORS.primary} />
              </View>
              <Text style={styles.cardTitle}>{copy.genderTitle}</Text>
            </View>
            <Text style={styles.optionalText}>{copy.optionalTag}</Text>
          </View>
          <View style={styles.genderRow}>
            {TUTOR_GENDERS.map((g) => {
              const selected = draft.preferences.tutorGenderPreference === g.id;
              return (
                <Pressable
                  key={g.id}
                  onPress={() =>
                    setPreferences({
                      tutorGenderPreference: g.id as "any" | "female" | "male",
                    })
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.genderTile, selected && styles.chipSelected]}
                >
                  <Ionicons
                    name={g.id === "any" ? "people-outline" : "person-outline"}
                    size={18}
                    color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.textSecondary}
                  />
                  <Text
                    style={[styles.genderLabel, selected && styles.chipTextSelected]}
                    numberOfLines={1}
                  >
                    {getOptionLabel("tutorGenders", g.id, language)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 3. Teaching experience */}
        <View style={[styles.card, openSection === "experience" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("experience")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "experience" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="ribbon-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.expTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {expSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "experience"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "experience"}>
            <View style={styles.sectionBody}>
              <View style={styles.chipWrap}>
                {TUTOR_EXPERIENCE_LEVELS.map((exp) => {
                  const selected = draft.preferences.experienceLevel === exp.id;
                  return (
                    <Pressable
                      key={exp.id}
                      onPress={() =>
                        setPreferences({
                          experienceLevel: exp.id as typeof draft.preferences.experienceLevel,
                          customExperienceYears:
                            exp.id === "custom" ? draft.preferences.customExperienceYears : undefined,
                        })
                      }
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={[styles.chip, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {getOptionLabel("tutorExperienceLevels", exp.id, language)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {draft.preferences.experienceLevel === "custom" ? (
                <TextInput
                  value={
                    draft.preferences.customExperienceYears
                      ? String(draft.preferences.customExperienceYears)
                      : ""
                  }
                  onChangeText={(txt) => {
                    const num = Number(txt.replace(/[^0-9]/g, ""));
                    setPreferences({
                      customExperienceYears:
                        Number.isFinite(num) && num >= 1 ? Math.min(40, num) : undefined,
                    });
                  }}
                  placeholder={copy.customYearsPlaceholder}
                  placeholderTextColor={POST_JOB_COLORS.textMuted}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={styles.input}
                />
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* 4. Teaching language */}
        <View style={[styles.card, openSection === "language" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("language")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "language" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="language-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.langTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {langSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "language"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "language"}>
            <View style={styles.sectionBody}>
              <View style={styles.langGrid}>
                {visibleLanguages.map((langOpt) => {
                  const selected = langIds.includes(langOpt.id);
                  return (
                    <Pressable
                      key={langOpt.id}
                      onPress={() => toggleLanguage(langOpt.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      style={[
                        styles.langTile,
                        { width: langTileWidth },
                        selected && styles.chipSelected,
                      ]}
                    >
                      <Text
                        style={[styles.langTileText, selected && styles.chipTextSelected]}
                        numberOfLines={1}
                      >
                        {getOptionLabel("preferredLanguages", langOpt.id, language)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => {
                  triggerSmoothLayoutTransition();
                  setShowMoreLangs((prev) => !prev);
                }}
                accessibilityRole="button"
                style={styles.moreLangBtn}
              >
                <Text style={styles.textActionLabel}>
                  {showMoreLangs ? copy.fewerLangs : copy.moreLangs}
                </Text>
                <Ionicons
                  name={showMoreLangs ? "chevron-up" : "chevron-down"}
                  size={15}
                  color={POST_JOB_COLORS.primary}
                />
              </Pressable>

              {langIds.length > 1 ? (
                <View style={styles.matchModeRow}>
                  {(["any", "all"] as const).map((m) => {
                    const selected = (draft.preferences.languageMatchMode ?? "any") === m;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => setPreferences({ languageMatchMode: m })}
                        style={[styles.matchPill, selected && styles.chipSelected]}
                      >
                        <Text
                          style={[styles.matchPillText, selected && styles.chipTextSelected]}
                        >
                          {m === "any" ? copy.matchAny : copy.matchAll}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* 5. More preferences (Qualification, Responsibilities, Optional notes) */}
        <View style={[styles.card, openSection === "more" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("more")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "more" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="options-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.moreTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {moreSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "more"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "more"}>
            <View style={styles.moreBody}>
              {/* Qualification sub-block */}
              <View style={styles.subBlock}>
                <View style={styles.subHeader}>
                  <Ionicons name="school-outline" size={15} color={POST_JOB_COLORS.primary} />
                  <Text style={styles.subSectionLabel}>{copy.qualificationLabel}</Text>
                </View>
                <View style={styles.twoColGrid}>
                  {TUTOR_QUALIFICATIONS.filter((q) => q.id !== "any").map((qual) => {
                    const selected = selectedQualIds.includes(qual.id);
                    return (
                      <Pressable
                        key={qual.id}
                        onPress={() => toggleQualification(qual.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        style={[
                          styles.gridTile,
                          { width: twoColTileWidth },
                          selected && styles.chipSelected,
                        ]}
                      >
                        <Ionicons
                          name={selected ? "checkmark-circle" : "ellipse-outline"}
                          size={16}
                          color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.borderStrong}
                        />
                        <Text
                          style={[styles.gridTileText, selected && styles.chipTextSelected]}
                          numberOfLines={2}
                        >
                          {getOptionLabel("tutorQualifications", qual.id, language)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.subDivider} />

              {/* Teaching responsibilities sub-block */}
              <View style={styles.subBlock}>
                <View style={styles.subHeader}>
                  <Ionicons name="checkmark-done-outline" size={15} color={POST_JOB_COLORS.primary} />
                  <Text style={styles.subSectionLabel}>{copy.responsibilitiesLabel}</Text>
                </View>
                <View style={styles.twoColGrid}>
                  {TUTOR_RESPONSIBILITIES.map((resp) => {
                    const selected = selectedRespIds.includes(resp.id);
                    return (
                      <Pressable
                        key={resp.id}
                        onPress={() => toggleResponsibility(resp.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        style={[
                          styles.gridTile,
                          { width: twoColTileWidth },
                          selected && styles.chipSelected,
                        ]}
                      >
                        <Ionicons
                          name={selected ? "checkbox" : "square-outline"}
                          size={16}
                          color={selected ? POST_JOB_COLORS.white : POST_JOB_COLORS.borderStrong}
                        />
                        <Text
                          style={[styles.gridTileText, selected && styles.chipTextSelected]}
                          numberOfLines={2}
                        >
                          {getOptionLabel("tutorResponsibilities", resp.id, language)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.subDivider} />

              {/* Optional instructions sub-block */}
              <View style={styles.subBlock}>
                <View style={styles.notesHeader}>
                  <View style={styles.subHeader}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={15}
                      color={POST_JOB_COLORS.primary}
                    />
                    <Text style={styles.subSectionLabel}>{copy.notesPlaceholder}</Text>
                  </View>
                  <Text style={styles.charCount}>
                    {(draft.preferences.customInstructions ?? "").length}/200
                  </Text>
                </View>
                <TextInput
                  value={draft.preferences.customInstructions ?? ""}
                  onChangeText={(txt) => setPreferences({ customInstructions: txt.slice(0, 200) })}
                  placeholder={copy.notesPlaceholder}
                  placeholderTextColor={POST_JOB_COLORS.textMuted}
                  maxLength={200}
                  multiline
                  style={styles.notesInput}
                />
              </View>
            </View>
          </SmoothAccordion>
        </View>
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={onNext}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
      />

      {/* Focused bottom sheet for multiple tutor assignment */}
      <Modal
        visible={assignModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAssignModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{copy.assignModalTitle}</Text>
              <Pressable onPress={() => setAssignModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={POST_JOB_COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: responsive.sheetScrollMaxHeight }} contentContainerStyle={styles.sheetScrollContent}>
              {draft.tutorArrangement.assignments.map((assign, idx) => (
                <View key={assign.id} style={styles.assignBox}>
                  <Text style={styles.assignBoxTitle}>
                    {copy.tutorPrefix} {idx + 1}
                  </Text>
                  <View style={styles.chipWrap}>
                    {allRequirementItems.map((item) => {
                      const selected = assign.subjectIds.includes(item.subjectId);
                      return (
                        <Pressable
                          key={`${assign.id}-${item.key}`}
                          onPress={() =>
                            toggleAssignmentSubject(idx, item.subjectId, item.groupId)
                          }
                          style={[styles.chip, selected && styles.chipSelected]}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}

              {unassignedCount > 0 ? (
                <Text style={styles.unassignedText}>{copy.unassignedWarn}</Text>
              ) : null}
            </ScrollView>

            <AnimatedPressable
              onPress={() => setAssignModalOpen(false)}
              scaleTo={0.98}
              style={styles.sheetDoneBtn}
            >
              <Text style={styles.sheetDoneText}>{copy.assignModalDone}</Text>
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
    marginBottom: 2,
  },
  card: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 14,
    gap: 10,
    ...POST_JOB_SHADOWS.card,
  },
  cardActive: {
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  inheritedCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  inheritedPrimary: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  inheritedSecondary: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 40,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBadgeSmall: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  cardSub: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  inlineTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  optionalText: {
    fontSize: 12.5,
    fontWeight: "500",
    color: POST_JOB_COLORS.textMuted,
  },
  sectionBody: {
    paddingTop: 4,
    gap: 10,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    minHeight: 54,
  },
  optionRowSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  optionTitle: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  optionTitleSelected: {
    color: POST_JOB_COLORS.primaryDark,
  },
  optionSub: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  radioDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDotActive: {
    borderColor: POST_JOB_COLORS.primary,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: POST_JOB_COLORS.primary,
  },
  multiTutorBox: {
    gap: 10,
    paddingTop: 2,
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  stepperLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnDisabled: {
    opacity: 0.4,
  },
  stepValue: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    minWidth: 18,
    textAlign: "center",
  },
  assignBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    minHeight: 48,
  },
  assignBtnText: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
  genderRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  genderTile: {
    flexGrow: 1,
    flexBasis: 92,
    minHeight: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
  },
  genderLabel: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    justifyContent: "center",
  },
  chipSelected: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    backgroundColor: POST_JOB_COLORS.primaryDark,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  chipTextSelected: {
    color: POST_JOB_COLORS.white,
    fontWeight: "700",
  },
  input: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: 12,
    fontSize: 14,
    color: POST_JOB_COLORS.textPrimary,
  },
  textAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  textActionLabel: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.primary,
  },
  matchModeRow: {
    flexDirection: "row",
    gap: 8,
  },
  matchPill: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  matchPillText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  subSectionLabel: {
    fontSize: 13.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  langGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  langTile: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  langTileText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
    textAlign: "center",
  },
  moreLangBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 38,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  moreBody: {
    paddingTop: 6,
    gap: 12,
  },
  subBlock: {
    gap: 8,
  },
  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  subDivider: {
    height: 1,
    backgroundColor: POST_JOB_COLORS.border,
  },
  twoColGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  gridTile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
  },
  gridTileText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  notesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  charCount: {
    fontSize: 12,
    fontWeight: "500",
    color: POST_JOB_COLORS.textMuted,
  },
  notesInput: {
    minHeight: 64,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: POST_JOB_COLORS.textPrimary,
    textAlignVertical: "top",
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
    maxHeight: "82%",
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
    maxHeight: 380,
  },
  sheetScrollContent: {
    gap: 12,
    paddingBottom: 6,
  },
  assignBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 12,
    gap: 8,
  },
  assignBoxTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  unassignedText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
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
