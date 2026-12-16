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
  SCHOOL_CLASSES,
  SENIOR_SECONDARY_CLASS_IDS,
  SUBCATEGORY_BY_ID,
  filterSchoolBoardsForClasses,
  filterSchoolStreamsForBoard,
  filterSchoolSubjectsForContext,
  getLocalizedText,
  getOptionLabel,
  hasIncompatibleClassMix,
  validateJobStage,
  type CatalogueOption,
  type RequirementGroup,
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

type OpenSection = "class" | "board" | "subjects" | null;

const STAGE2_COPY: Record<
  SupportedLanguage,
  {
    heading: string;
    subtitle: string;
    studentsTitle: string;
    whichClass: string;
    whichClassSub: string;
    whichStream: string;
    confirmClasses: string;
    schoolSyllabus: string;
    otherBoardPlaceholder: string;
    whichSubjects: string;
    whichSubjectsSub: string;
    allSubjectsTitle: string;
    viewAllSubjects: string;
    showFewerSubjects: string;
    otherSubjectPlaceholder: string;
    addSubjectBtn: string;
    confirmSubjects: string;
    addAnotherStudent: string;
    addAnotherStudentSub: string;
    yourRequirements: string;
    subjectsPending: string;
    allSubjectsShort: string;
    incompatibleMixHint: string;
    studentSingular: string;
    studentPlural: string;
    removeTitle: string;
    removeBody: string;
    removeCancel: string;
    removeConfirm: string;
    studentTab: string;
  }
> = {
  en: {
    heading: "Who needs tuition?",
    subtitle: "Select the classes and subjects you need.",
    studentsTitle: "Number of students",
    whichClass: "Which class?",
    whichClassSub: "Select one or more classes",
    whichStream: "Which stream?",
    confirmClasses: "Confirm classes",
    schoolSyllabus: "School syllabus",
    otherBoardPlaceholder: "Enter board name (e.g. Montessori, ICSE)",
    whichSubjects: "Which subjects?",
    whichSubjectsSub: "Select all required subjects",
    allSubjectsTitle: "All subjects",
    viewAllSubjects: "View all subjects",
    showFewerSubjects: "Show fewer subjects",
    otherSubjectPlaceholder: "Type subject name (e.g. Robotics)",
    addSubjectBtn: "Add",
    confirmSubjects: "Confirm subjects",
    addAnotherStudent: "Add another student",
    addAnotherStudentSub: "For different classes, boards or subjects",
    yourRequirements: "Your requirements",
    subjectsPending: "Subjects pending",
    allSubjectsShort: "All subjects",
    incompatibleMixHint:
      "Selected classes span different school levels. Tap 'Add another student' below if they need separate tutors or subjects.",
    studentSingular: "student",
    studentPlural: "students",
    removeTitle: "Remove this student?",
    removeBody: "Their class and subject selections will be cleared.",
    removeCancel: "Keep",
    removeConfirm: "Remove",
    studentTab: "Student",
  },
  te: {
    heading: "ట్యూషన్ ఎవరికి కావాలి?",
    subtitle: "తరగతులు మరియు సబ్జెక్టులను ఎంచుకోండి.",
    studentsTitle: "విద్యార్థుల సంఖ్య",
    whichClass: "ఏ తరగతి?",
    whichClassSub: "ఒకటి లేదా అంతకంటే ఎక్కువ తరగతులు ఎంచుకోండి",
    whichStream: "ఏ స్ట్రీమ్?",
    confirmClasses: "తరగతులు నిర్ధారించండి",
    schoolSyllabus: "స్కూల్ సిలబస్",
    otherBoardPlaceholder: "బోర్డు పేరు రాయండి",
    whichSubjects: "ఏ సబ్జెక్టులు?",
    whichSubjectsSub: "అవసరమైన అన్ని సబ్జెక్టులు ఎంచుకోండి",
    allSubjectsTitle: "అన్ని సబ్జెక్టులు",
    viewAllSubjects: "అన్ని సబ్జెక్టులు చూడండి",
    showFewerSubjects: "తక్కువ సబ్జెక్టులు చూపించు",
    otherSubjectPlaceholder: "సబ్జెక్ట్ పేరు రాయండి",
    addSubjectBtn: "చేర్చు",
    confirmSubjects: "సబ్జెక్టులు నిర్ధారించండి",
    addAnotherStudent: "మరో విద్యార్థిని చేర్చండి",
    addAnotherStudentSub: "వేర్వేరు తరగతులు, బోర్డులు లేదా సబ్జెక్టుల కోసం",
    yourRequirements: "మీ అవసరాలు",
    subjectsPending: "సబ్జెక్టులు ఎంచుకోలేదు",
    allSubjectsShort: "అన్ని సబ్జెక్టులు",
    incompatibleMixHint:
      "ఎంచుకున్న తరగతులు వేర్వేరు స్థాయిలలో ఉన్నాయి. వేర్వేరు సబ్జెక్టుల కోసం క్రింద 'మరో విద్యార్థిని చేర్చండి' వాడండి.",
    studentSingular: "విద్యార్థి",
    studentPlural: "విద్యార్థులు",
    removeTitle: "ఈ విద్యార్థిని తొలగించాలా?",
    removeBody: "తరగతి మరియు సబ్జెక్ట్ ఎంపికలు తొలగించబడతాయి.",
    removeCancel: "ఉంచు",
    removeConfirm: "తొలగించు",
    studentTab: "విద్యార్థి",
  },
  hi: {
    heading: "ट्यूशन किसे चाहिए?",
    subtitle: "आवश्यक कक्षाएं और विषय चुनें।",
    studentsTitle: "छात्रों की संख्या",
    whichClass: "कौन सी कक्षा?",
    whichClassSub: "एक या अधिक कक्षाएं चुनें",
    whichStream: "कौन सी स्ट्रीम?",
    confirmClasses: "कक्षाएं पक्की करें",
    schoolSyllabus: "स्कूल बोर्ड / सिलेबस",
    otherBoardPlaceholder: "बोर्ड का नाम लिखें",
    whichSubjects: "कौन से विषय?",
    whichSubjectsSub: "सभी आवश्यक विषय चुनें",
    allSubjectsTitle: "सभी विषय",
    viewAllSubjects: "सभी विषय देखें",
    showFewerSubjects: "कम विषय दिखाएं",
    otherSubjectPlaceholder: "विषय का नाम लिखें",
    addSubjectBtn: "जोड़ें",
    confirmSubjects: "विषय पक्के करें",
    addAnotherStudent: "एक और छात्र जोड़ें",
    addAnotherStudentSub: "अलग कक्षा, बोर्ड या विषय के लिए",
    yourRequirements: "आपकी आवश्यकताएं",
    subjectsPending: "विषय चुनना बाकी",
    allSubjectsShort: "सभी विषय",
    incompatibleMixHint:
      "चुनी गई कक्षाएं अलग-अलग स्तर की हैं। अलग ट्यूटर या विषय के लिए नीचे 'एक और छात्र जोड़ें' चुनें।",
    studentSingular: "छात्र",
    studentPlural: "छात्र",
    removeTitle: "इस छात्र को हटाएं?",
    removeBody: "इनकी कक्षा और विषय चयन हट जाएंगे।",
    removeCancel: "रखें",
    removeConfirm: "हटाएं",
    studentTab: "छात्र",
  },
};

function getGroupClassIds(g: RequirementGroup): string[] {
  if (g.classIds && g.classIds.length > 0) return g.classIds;
  return g.classId ? [g.classId] : [];
}

export function SchoolRequirementsScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();
  const copy = STAGE2_COPY[language] ?? STAGE2_COPY.en;
  const responsive = usePostJobResponsive();
  const { width, fontScale } = responsive;

  const draft = useJobDraftStore((s) => s.draft);
  const errors = useJobDraftStore((s) => s.errors);
  const groupChangeNotice = useJobDraftStore((s) => s.groupChangeNotice);
  const clearGroupChangeNotice = useJobDraftStore((s) => s.clearGroupChangeNotice);
  const updateGroup = useJobDraftStore((s) => s.updateGroup);
  const addGroup = useJobDraftStore((s) => s.addGroup);
  const removeGroup = useJobDraftStore((s) => s.removeGroup);
  const validateStage = useJobDraftStore((s) => s.validateStage);

  const [activeGroupIdx, setActiveGroupIdx] = useState(0);
  const [openSection, setOpenSection] = useState<OpenSection>("class");
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [customSubjectInput, setCustomSubjectInput] = useState("");
  const [pendingRemoveIdx, setPendingRemoveIdx] = useState<number | null>(null);

  const safeIdx = Math.min(activeGroupIdx, Math.max(0, draft.requirementGroups.length - 1));
  const activeGroup = draft.requirementGroups[safeIdx] ?? draft.requirementGroups[0]!;
  const activeClassIds = getGroupClassIds(activeGroup);

  const hasSenior = activeClassIds.some((id) => SENIOR_SECONDARY_CLASS_IDS.has(id));
  const isClassDone = activeClassIds.length > 0 && (!hasSenior || Boolean(activeGroup.streamId));
  const isBoardDone =
    Boolean(activeGroup.boardId) &&
    (activeGroup.boardId !== "other" || Boolean(activeGroup.customBoardName?.trim()));
  const isSubjectsDone =
    Boolean(activeGroup.allSubjects) ||
    (activeGroup.subjectIds.length > 0 &&
      (!activeGroup.subjectIds.includes("other-subject") ||
        (activeGroup.customSubjects?.length ?? 0) > 0));

  const stage2Issues = useMemo(
    () => validateJobStage(draft, 2, language),
    [draft, language],
  );
  const isStage2Valid = stage2Issues.length === 0;

  const boards = useMemo(() => filterSchoolBoardsForClasses(activeClassIds), [activeClassIds]);
  const streams = useMemo(
    () => filterSchoolStreamsForBoard(activeGroup.boardId),
    [activeGroup.boardId],
  );
  const applicableSubjects = useMemo(
    () => filterSchoolSubjectsForContext(activeClassIds, activeGroup.streamId),
    [activeClassIds, activeGroup.streamId],
  );

  // Exclude "all-subjects" from chip grid because it has its dedicated hero toggle card above
  const subjectChipsList = useMemo(
    () => applicableSubjects.filter((s) => s.id !== "all-subjects"),
    [applicableSubjects],
  );
  const visibleSubjectChips = showAllSubjects ? subjectChipsList : subjectChipsList.slice(0, 10);

  const classColCount = width < 350 || fontScale >= 1.35 ? 2 : 3;
  const twoColFallback = width < 340 || fontScale >= 1.35;

  const toggleSection = (section: Exclude<OpenSection, null>) => {
    setOpenSection((prev) => (prev === section ? null : section));
  };

  const handleToggleClass = (classId: string) => {
    clearGroupChangeNotice();
    const exists = activeClassIds.includes(classId);
    const nextClassIds = exists
      ? activeClassIds.filter((id) => id !== classId)
      : [...activeClassIds, classId];
    // Preserve natural curriculum order
    const ordered = SCHOOL_CLASSES.map((c) => c.id).filter((id) => nextClassIds.includes(id));
    updateGroup(safeIdx, { classIds: ordered, classId: ordered[0] });
  };

  const handleSelectBoard = (board: CatalogueOption) => {
    clearGroupChangeNotice();
    updateGroup(safeIdx, {
      boardId: board.id,
      boardState: undefined,
      customBoardName: board.id === "other" ? activeGroup.customBoardName : undefined,
    });
    if (board.id !== "other") {
      setOpenSection(isClassDone ? (isSubjectsDone ? null : "subjects") : "class");
    }
  };

  const handleToggleAllSubjects = () => {
    const nextAll = !activeGroup.allSubjects;
    updateGroup(safeIdx, {
      allSubjects: nextAll,
      subjectIds: nextAll ? [] : activeGroup.subjectIds,
      customSubjects: nextAll ? [] : activeGroup.customSubjects,
    });
  };

  const handleToggleSubject = (subjectId: string) => {
    const current = activeGroup.subjectIds.filter((id) => id !== "all-subjects");
    const next = current.includes(subjectId)
      ? current.filter((id) => id !== subjectId)
      : [...current, subjectId];
    updateGroup(safeIdx, {
      allSubjects: false,
      subjectIds: next,
    });
  };

  const handleAddCustomSubject = () => {
    const clean = customSubjectInput.trim().slice(0, 60);
    if (!clean) return;
    const existing = activeGroup.customSubjects ?? [];
    if (!existing.includes(clean)) {
      updateGroup(safeIdx, {
        allSubjects: false,
        subjectIds: activeGroup.subjectIds.includes("other-subject")
          ? activeGroup.subjectIds
          : [...activeGroup.subjectIds, "other-subject"],
        customSubjects: [...existing, clean],
      });
    }
    setCustomSubjectInput("");
  };

  const confirmRemoveGroup = (idx: number) => {
    triggerSmoothLayoutTransition();
    removeGroup(idx);
    setActiveGroupIdx((prev) => Math.max(0, prev >= idx ? prev - 1 : prev));
    setPendingRemoveIdx(null);
  };

  const handleRemoveGroup = (idx: number) => {
    const target = draft.requirementGroups[idx];
    const hasData =
      target &&
      (getGroupClassIds(target).length > 0 ||
        target.allSubjects ||
        target.subjectIds.length > 0);
    if (!hasData) {
      confirmRemoveGroup(idx);
      return;
    }
    setPendingRemoveIdx(idx);
  };

  const handleAddAnotherStudent = () => {
    triggerSmoothLayoutTransition();
    const nextIdx = draft.requirementGroups.length;
    const inheritedBoardId = activeGroup.boardId;
    addGroup();
    if (inheritedBoardId) {
      updateGroup(nextIdx, { boardId: inheritedBoardId });
    }
    setActiveGroupIdx(nextIdx);
    setOpenSection("class");
    setShowAllSubjects(false);
  };

  const handleContinue = () => {
    const issues = validateStage(2);
    if (issues.length === 0) {
      onNext();
      return;
    }
    // Expand the first incomplete section cleanly
    const first = issues[0]!;
    if (first.code === "SCHOOL_CLASS_REQUIRED" || first.code === "SCHOOL_STREAM_REQUIRED") {
      setOpenSection("class");
    } else if (first.code === "SCHOOL_BOARD_REQUIRED" || first.code === "SCHOOL_CUSTOM_BOARD_REQUIRED") {
      setOpenSection("board");
    } else {
      setOpenSection("subjects");
    }
  };

  const classSummaryText =
    activeClassIds.length > 0
      ? activeClassIds.map((id) => getOptionLabel("schoolClasses", id, language, true)).join(", ")
      : copy.whichClassSub;

  const boardSummaryText = activeGroup.boardId
    ? activeGroup.boardId === "other" && activeGroup.customBoardName?.trim()
      ? activeGroup.customBoardName.trim()
      : getOptionLabel("schoolBoards", activeGroup.boardId, language, true)
    : copy.schoolSyllabus;

  const subjectsSummaryText = activeGroup.allSubjects
    ? copy.allSubjectsShort
    : activeGroup.subjectIds.length > 0
      ? [
          ...activeGroup.subjectIds
            .filter((id) => id !== "other-subject")
            .map((id) => getOptionLabel("schoolSubjects", id, language, true)),
          ...(activeGroup.customSubjects ?? []),
        ].join(", ")
      : copy.whichSubjectsSub;

  const subDef = SUBCATEGORY_BY_ID.get("school-tuition");
  const subTitle = subDef ? getLocalizedText(subDef.name, language) : "School tuition";
  const stepLabel = strings.header.stepOfTotal
    .replace("{current}", "2")
    .replace("{total}", "8");

  const groupErrorFor = (paths: string[]) =>
    errors.find(
      (e) =>
        e.stage === 2 &&
        paths.some((p) => e.path === `requirementGroups.${safeIdx}.${p}` || e.path.includes(p)),
    )?.message;

  const classError = groupErrorFor(["classIds", "streamId"]);
  const boardError = groupErrorFor(["boardId", "customBoardName"]);
  const subjectError = groupErrorFor(["subjectIds", "customSubjects"]);

  const classRows: CatalogueOption[][] = [];
  for (let i = 0; i < SCHOOL_CLASSES.length; i += classColCount) {
    classRows.push(SCHOOL_CLASSES.slice(i, i + classColCount));
  }

  const boardRows: CatalogueOption[][] = [];
  const boardCol = twoColFallback ? 1 : 2;
  for (let i = 0; i < boards.length; i += boardCol) {
    boardRows.push(boards.slice(i, i + boardCol));
  }

  const subjectRows: CatalogueOption[][] = [];
  const subjCol = twoColFallback ? 1 : 2;
  for (let i = 0; i < visibleSubjectChips.length; i += subjCol) {
    subjectRows.push(visibleSubjectChips.slice(i, i + subjCol));
  }

  const hasAnySummary = draft.requirementGroups.some(
    (g) => getGroupClassIds(g).length > 0 || g.allSubjects || g.subjectIds.length > 0,
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent, responsive.contentContainerStyle]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Step & Category Row */}
        <View style={styles.metaRow}>
          <Text style={styles.stepLabel}>{stepLabel}</Text>
          <Pressable onPress={onBack} accessibilityRole="button">
            <Text style={styles.categoryPillText}>{subTitle}</Text>
          </Pressable>
        </View>

        <View style={styles.intro}>
          <Text style={styles.title}>{copy.heading}</Text>
        </View>

        {/* Group Switcher when multiple student groups exist */}
        {draft.requirementGroups.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.groupTabsRow}
          >
            {draft.requirementGroups.map((g, idx) => {
              const active = idx === safeIdx;
              const cls = getGroupClassIds(g);
              const label =
                cls.length > 0
                  ? `${copy.studentTab} ${idx + 1}: ${getOptionLabel("schoolClasses", cls[0]!, language, true)}`
                  : `${copy.studentTab} ${idx + 1}`;
              return (
                <Pressable
                  key={g.id}
                  onPress={() => {
                    triggerSmoothLayoutTransition();
                    setActiveGroupIdx(idx);
                    setOpenSection(getGroupClassIds(g).length === 0 ? "class" : null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.groupTab, active && styles.groupTabActive]}
                >
                  <Text style={[styles.groupTabText, active && styles.groupTabTextActive]}>
                    {label}
                  </Text>
                  <Pressable
                    onPress={() => handleRemoveGroup(idx)}
                    accessibilityRole="button"
                    accessibilityLabel={`${copy.removeConfirm} ${idx + 1}`}
                    hitSlop={8}
                  >
                    <Ionicons
                      name="close-circle"
                      size={16}
                      color={active ? POST_JOB_COLORS.primaryDark : POST_JOB_COLORS.textMuted}
                    />
                  </Pressable>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Notice when changing class/board/stream removed incompatible selections */}
        {groupChangeNotice ? (
          <View style={styles.noticeBanner}>
            <Ionicons name="information-circle-outline" size={18} color={POST_JOB_COLORS.warning} />
            <Text style={styles.noticeText}>{groupChangeNotice}</Text>
            <Pressable onPress={clearGroupChangeNotice} accessibilityRole="button" hitSlop={8}>
              <Ionicons name="close" size={18} color={POST_JOB_COLORS.warning} />
            </Pressable>
          </View>
        ) : null}

        {/* 1. Compact Number of students stepper card */}
        <View style={[styles.compactCard, POST_JOB_SHADOWS.card]}>
          <View style={styles.stepperRow}>
            <View style={styles.compactIconSquircle}>
              <Ionicons name="people-outline" size={18} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.compactTitle}>{copy.studentsTitle}</Text>
            </View>
            <View style={styles.stepperControls}>
              <Pressable
                onPress={() =>
                  updateGroup(safeIdx, { studentCount: Math.max(1, activeGroup.studentCount - 1) })
                }
                disabled={activeGroup.studentCount <= 1}
                accessibilityRole="button"
                accessibilityLabel="Decrease number of students"
                style={[
                  styles.compactStepBtn,
                  activeGroup.studentCount <= 1 && styles.stepBtnDisabled,
                ]}
              >
                <Ionicons name="remove" size={15} color={POST_JOB_COLORS.textPrimary} />
              </Pressable>
              <Text style={styles.compactStepVal}>{activeGroup.studentCount}</Text>
              <Pressable
                onPress={() =>
                  updateGroup(safeIdx, { studentCount: Math.min(20, activeGroup.studentCount + 1) })
                }
                disabled={activeGroup.studentCount >= 20}
                accessibilityRole="button"
                accessibilityLabel="Increase number of students"
                style={[
                  styles.compactStepBtn,
                  activeGroup.studentCount >= 20 && styles.stepBtnDisabled,
                ]}
              >
                <Ionicons name="add" size={15} color={POST_JOB_COLORS.textPrimary} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* 2. Which class? Accordion */}
        <View
          style={[
            styles.card,
            POST_JOB_SHADOWS.card,
            openSection === "class" && styles.cardActive,
            Boolean(classError) && styles.cardError,
          ]}
        >
          <Pressable
            onPress={() => toggleSection("class")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "class" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconSquirclePlain}>
              <Ionicons name="school-outline" size={20} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.cardTitle}>{copy.whichClass}</Text>
              <Text style={styles.cardSub} numberOfLines={2}>
                {classSummaryText}
              </Text>
            </View>
            {isClassDone ? (
              <Ionicons name="checkmark-circle-outline" size={20} color={POST_JOB_COLORS.primary} />
            ) : null}
            <SmoothChevron expanded={openSection === "class"} />
          </Pressable>

          {classError ? <Text style={styles.inlineError}>{classError}</Text> : null}

          <SmoothAccordion expanded={openSection === "class"}>
            <View style={styles.accordionBody}>
              <View style={styles.grid}>
                {classRows.map((row, rIdx) => (
                  <View key={`cls-row-${rIdx}`} style={styles.gridRow}>
                    {row.map((opt) => {
                      const selected = activeClassIds.includes(opt.id);
                      const label = getOptionLabel("schoolClasses", opt.id, language, true);
                      return (
                        <AnimatedPressable
                          key={opt.id}
                          onPress={() => handleToggleClass(opt.id)}
                          scaleTo={0.96}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={getLocalizedText(opt.label, language)}
                          style={[styles.classChip, selected && styles.classChipSelected]}
                        >
                          <Text
                            style={[styles.classChipText, selected && styles.classChipTextSelected]}
                          >
                            {label}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                    {row.length < classColCount
                      ? Array.from({ length: classColCount - row.length }).map((_, padIdx) => (
                          <View key={`pad-${padIdx}`} style={{ flex: 1 }} />
                        ))
                      : null}
                  </View>
                ))}
              </View>

              {hasIncompatibleClassMix(activeClassIds) ? (
                <View style={styles.hintBanner}>
                  <Ionicons name="bulb-outline" size={16} color={POST_JOB_COLORS.warning} />
                  <Text style={styles.hintBannerText}>{copy.incompatibleMixHint}</Text>
                </View>
              ) : null}

              {hasSenior ? (
                <View style={styles.streamBlock}>
                  <Text style={styles.streamTitle}>{copy.whichStream}</Text>
                  <View style={styles.wrapRow}>
                    {streams.map((st) => {
                      const selected = activeGroup.streamId === st.id;
                      const label = getOptionLabel("schoolStreams", st.id, language, true);
                      return (
                        <Pressable
                          key={st.id}
                          onPress={() => updateGroup(safeIdx, { streamId: st.id })}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={getLocalizedText(st.label, language)}
                          style={[styles.streamChip, selected && styles.classChipSelected]}
                        >
                          <Text
                            style={[styles.streamChipText, selected && styles.classChipTextSelected]}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <Pressable
                onPress={() => {
                  if (!isClassDone) return;
                  setOpenSection(isBoardDone ? (isSubjectsDone ? null : "subjects") : "board");
                }}
                disabled={!isClassDone}
                accessibilityRole="button"
                accessibilityState={{ disabled: !isClassDone }}
                style={[styles.confirmBtn, isClassDone && styles.confirmBtnActive]}
              >
                <Text style={[styles.confirmBtnText, isClassDone && styles.confirmBtnTextActive]}>
                  {copy.confirmClasses} ✓
                </Text>
              </Pressable>
            </View>
          </SmoothAccordion>
        </View>

        {/* 3. School syllabus (Board) Accordion */}
        <View
          style={[
            styles.card,
            POST_JOB_SHADOWS.card,
            openSection === "board" && styles.cardActive,
            Boolean(boardError) && styles.cardError,
          ]}
        >
          <Pressable
            onPress={() => toggleSection("board")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "board" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconSquirclePlain}>
              <Ionicons name="book-outline" size={20} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.cardTitle}>{copy.schoolSyllabus}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {boardSummaryText}
              </Text>
            </View>
            {isBoardDone ? (
              <Ionicons name="checkmark-circle-outline" size={20} color={POST_JOB_COLORS.primary} />
            ) : null}
            <SmoothChevron expanded={openSection === "board"} />
          </Pressable>

          {boardError ? <Text style={styles.inlineError}>{boardError}</Text> : null}

          <SmoothAccordion expanded={openSection === "board"}>
            <View style={styles.accordionBody}>
              <View style={styles.grid}>
                {boardRows.map((row, rIdx) => (
                  <View key={`brd-row-${rIdx}`} style={styles.gridRow}>
                    {row.map((board) => {
                      const selected = activeGroup.boardId === board.id;
                      const title = getOptionLabel("schoolBoards", board.id, language, true);
                      const desc = board.subtitle
                        ? getLocalizedText(board.subtitle, language)
                        : "";
                      return (
                        <AnimatedPressable
                          key={board.id}
                          onPress={() => handleSelectBoard(board)}
                          scaleTo={0.97}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={`${title}. ${desc}`}
                          style={[styles.boardCard, selected && styles.boardCardSelected]}
                        >
                          <View style={styles.boardTop}>
                            <Text style={[styles.boardTitle, selected && styles.boardTitleSelected]}>
                              {title}
                            </Text>
                            {selected ? (
                              <Ionicons
                                name="checkmark-circle-outline"
                                size={18}
                                color={POST_JOB_COLORS.primary}
                              />
                            ) : (
                              <View style={styles.radioDot} />
                            )}
                          </View>
                          {desc ? <Text style={styles.boardSub}>{desc}</Text> : null}
                        </AnimatedPressable>
                      );
                    })}
                    {!twoColFallback && row.length === 1 ? <View style={{ flex: 1 }} /> : null}
                  </View>
                ))}
              </View>

              {activeGroup.boardId === "other" ? (
                <TextInput
                  value={activeGroup.customBoardName ?? ""}
                  onChangeText={(txt) => updateGroup(safeIdx, { customBoardName: txt })}
                  placeholder={copy.otherBoardPlaceholder}
                  placeholderTextColor={POST_JOB_COLORS.textMuted}
                  maxLength={60}
                  style={styles.textInput}
                />
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* 4. Which subjects? Accordion */}
        <View
          style={[
            styles.card,
            POST_JOB_SHADOWS.card,
            openSection === "subjects" && styles.cardActive,
            Boolean(subjectError) && styles.cardError,
          ]}
        >
          <Pressable
            onPress={() => toggleSection("subjects")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "subjects" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconSquirclePlain}>
              <Ionicons name="library-outline" size={20} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.cardTitle}>{copy.whichSubjects}</Text>
              <Text style={styles.cardSub} numberOfLines={2}>
                {subjectsSummaryText}
              </Text>
            </View>
            {isSubjectsDone ? (
              <Ionicons name="checkmark-circle-outline" size={20} color={POST_JOB_COLORS.primary} />
            ) : null}
            <SmoothChevron expanded={openSection === "subjects"} />
          </Pressable>

          {subjectError ? <Text style={styles.inlineError}>{subjectError}</Text> : null}

          <SmoothAccordion expanded={openSection === "subjects"}>
            <View style={styles.accordionBody}>
              {/* Mutually exclusive "All subjects" hero toggle */}
              <AnimatedPressable
                onPress={handleToggleAllSubjects}
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityState={{ selected: Boolean(activeGroup.allSubjects) }}
                style={[
                  styles.allSubjectsCard,
                  activeGroup.allSubjects && styles.allSubjectsCardSelected,
                ]}
              >
                <Ionicons name="albums-outline" size={20} color={POST_JOB_COLORS.primary} />
                <Text style={[styles.allSubjectsTitle, { flex: 1 }]}>
                  {copy.allSubjectsTitle}
                </Text>
                <View
                  style={[
                    styles.allSubjectsDot,
                    activeGroup.allSubjects && styles.allSubjectsDotActive,
                  ]}
                >
                  {activeGroup.allSubjects ? (
                    <Ionicons name="checkmark" size={13} color={POST_JOB_COLORS.white} />
                  ) : null}
                </View>
              </AnimatedPressable>

              {/* Subject 2-column chips */}
              <View style={styles.grid}>
                {subjectRows.map((row, rIdx) => (
                  <View key={`sub-row-${rIdx}`} style={styles.gridRow}>
                    {row.map((subj) => {
                      const selected =
                        !activeGroup.allSubjects && activeGroup.subjectIds.includes(subj.id);
                      const label = getOptionLabel("schoolSubjects", subj.id, language, true);
                      return (
                        <Pressable
                          key={subj.id}
                          onPress={() => handleToggleSubject(subj.id)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          style={[styles.subjectChip, selected && styles.classChipSelected]}
                        >
                          <View
                            style={[
                              styles.subjectDot,
                              selected && styles.subjectDotSelected,
                            ]}
                          />
                          <Text
                            style={[styles.subjectChipText, selected && styles.classChipTextSelected]}
                            numberOfLines={2}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                    {!twoColFallback && row.length === 1 ? <View style={{ flex: 1 }} /> : null}
                  </View>
                ))}
              </View>

              {/* Moderated "Other" custom subject entry */}
              {!activeGroup.allSubjects && activeGroup.subjectIds.includes("other-subject") ? (
                <View style={styles.customSubjBox}>
                  <View style={styles.customSubjRow}>
                    <TextInput
                      value={customSubjectInput}
                      onChangeText={setCustomSubjectInput}
                      placeholder={copy.otherSubjectPlaceholder}
                      placeholderTextColor={POST_JOB_COLORS.textMuted}
                      maxLength={60}
                      returnKeyType="done"
                      onSubmitEditing={handleAddCustomSubject}
                      style={[styles.textInput, { flex: 1 }]}
                    />
                    <Pressable
                      onPress={handleAddCustomSubject}
                      accessibilityRole="button"
                      style={styles.addCustomBtn}
                    >
                      <Text style={styles.addCustomBtnText}>{copy.addSubjectBtn}</Text>
                    </Pressable>
                  </View>
                  {(activeGroup.customSubjects?.length ?? 0) > 0 ? (
                    <View style={styles.wrapRow}>
                      {activeGroup.customSubjects!.map((cs) => (
                        <Pressable
                          key={cs}
                          onPress={() =>
                            updateGroup(safeIdx, {
                              customSubjects: activeGroup.customSubjects!.filter((x) => x !== cs),
                            })
                          }
                          accessibilityRole="button"
                          style={styles.customSubjPill}
                        >
                          <Text style={styles.customSubjPillText}>{cs}</Text>
                          <Ionicons name="close" size={14} color={POST_JOB_COLORS.primaryDark} />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Expand / Collapse all subjects */}
              {subjectChipsList.length > 10 ? (
                <Pressable
                  onPress={() => {
                    triggerSmoothLayoutTransition();
                    setShowAllSubjects((prev) => !prev);
                  }}
                  accessibilityRole="button"
                  style={styles.secondaryActionBtn}
                >
                  <Text style={styles.secondaryActionText}>
                    {showAllSubjects ? copy.showFewerSubjects : copy.viewAllSubjects}
                  </Text>
                  <Ionicons
                    name={showAllSubjects ? "chevron-up" : "chevron-down"}
                    size={16}
                    color={POST_JOB_COLORS.textPrimary}
                  />
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => {
                  if (!isSubjectsDone) return;
                  setOpenSection(null);
                }}
                disabled={!isSubjectsDone}
                accessibilityRole="button"
                accessibilityState={{ disabled: !isSubjectsDone }}
                style={[styles.confirmBtn, isSubjectsDone && styles.confirmBtnActive]}
              >
                <Text
                  style={[styles.confirmBtnText, isSubjectsDone && styles.confirmBtnTextActive]}
                >
                  {copy.confirmSubjects} ✓
                </Text>
              </Pressable>
            </View>
          </SmoothAccordion>
        </View>

        {/* 5. Add another student card */}
        <AnimatedPressable
          onPress={handleAddAnotherStudent}
          scaleTo={0.98}
          accessibilityRole="button"
          style={[styles.card, styles.addStudentCard, POST_JOB_SHADOWS.card]}
        >
          <View style={styles.iconSquircle}>
            <Ionicons name="add-circle-outline" size={22} color={POST_JOB_COLORS.primary} />
          </View>
          <View style={styles.cardHeaderText}>
            <Text style={styles.addStudentTitle}>{copy.addAnotherStudent}</Text>
            <Text style={styles.cardSub}>{copy.addAnotherStudentSub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={POST_JOB_COLORS.textMuted} />
        </AnimatedPressable>

        {/* 6. Compact Requirement Summary Card */}
        {hasAnySummary ? (
          <View style={styles.summaryCard}>
            <View style={styles.summaryHeader}>
              <Ionicons name="clipboard-outline" size={17} color={POST_JOB_COLORS.primaryDark} />
              <Text style={styles.summaryTitle}>{copy.yourRequirements}</Text>
            </View>
            {draft.requirementGroups.map((g, idx) => {
              const gClasses = getGroupClassIds(g)
                .map((id) => getOptionLabel("schoolClasses", id, language, true))
                .join(", ");
              const gBoard = g.boardId
                ? g.boardId === "other" && g.customBoardName?.trim()
                  ? g.customBoardName.trim()
                  : getOptionLabel("schoolBoards", g.boardId, language, true)
                : "";
              const gSubj = g.allSubjects
                ? copy.allSubjectsShort
                : g.subjectIds.length > 0
                  ? [
                      ...g.subjectIds
                        .filter((id) => id !== "other-subject")
                        .map((id) => getOptionLabel("schoolSubjects", id, language, true)),
                      ...(g.customSubjects ?? []),
                    ].join(", ")
                  : copy.subjectsPending;
              const studentWord = g.studentCount > 1 ? copy.studentPlural : copy.studentSingular;

              return (
                <Pressable
                  key={g.id}
                  onPress={() => {
                    triggerSmoothLayoutTransition();
                    setActiveGroupIdx(idx);
                    setOpenSection(getGroupClassIds(g).length === 0 ? "class" : "subjects");
                  }}
                  accessibilityRole="button"
                  style={[styles.summaryGroupRow, idx > 0 && styles.summaryGroupDivider]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.summaryPrimary}>
                      {g.studentCount} {studentWord}
                      {gClasses ? ` · ${gClasses}` : ""}
                    </Text>
                    <Text style={styles.summarySecondary}>
                      {[gBoard, gSubj].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <Ionicons name="create-outline" size={16} color={POST_JOB_COLORS.primaryDark} />
                  {draft.requirementGroups.length > 1 ? (
                    <Pressable
                      onPress={() => handleRemoveGroup(idx)}
                      accessibilityRole="button"
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={17} color={POST_JOB_COLORS.error} />
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={handleContinue}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        disabled={!isStage2Valid}
        errorMessage={errors[0]?.stage === 2 ? errors[0].message : null}
      />

      <Modal
        visible={pendingRemoveIdx !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingRemoveIdx(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Ionicons name="trash-outline" size={20} color={POST_JOB_COLORS.error} />
            </View>
            <Text style={styles.modalTitle}>{copy.removeTitle}</Text>
            <Text style={styles.modalBody}>{copy.removeBody}</Text>
            <View style={styles.modalActions}>
              <AnimatedPressable
                onPress={() => setPendingRemoveIdx(null)}
                accessibilityRole="button"
                accessibilityLabel={copy.removeCancel}
                scaleTo={0.97}
                style={styles.modalKeepBtn}
              >
                <Text style={styles.modalKeepText} numberOfLines={1}>
                  {copy.removeCancel}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                onPress={() => {
                  if (pendingRemoveIdx !== null) {
                    confirmRemoveGroup(pendingRemoveIdx);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={copy.removeConfirm}
                scaleTo={0.97}
                style={styles.modalRemoveBtn}
              >
                <Text style={styles.modalRemoveText} numberOfLines={1}>
                  {copy.removeConfirm}
                </Text>
              </AnimatedPressable>
            </View>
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
  intro: {
    gap: 3,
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
  groupTabsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  groupTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
  },
  groupTabActive: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  groupTabText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  groupTabTextActive: {
    color: POST_JOB_COLORS.primaryDark,
  },
  noticeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: POST_JOB_COLORS.warningBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.warningBorder,
    padding: 12,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: POST_JOB_COLORS.warning,
    lineHeight: 18,
  },
  card: {
    width: "100%",
    minWidth: 0,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 14,
  },
  cardActive: {
    borderColor: POST_JOB_COLORS.primaryBorder,
    borderWidth: 1.5,
  },
  cardError: {
    borderColor: POST_JOB_COLORS.error,
  },
  compactCard: {
    width: "100%",
    minWidth: 0,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  compactIconSquircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  compactTitle: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  compactStepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  compactStepVal: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    minWidth: 18,
    textAlign: "center",
  },
  countBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  suggestionText: {
    flex: 1,
    fontSize: 12.5,
    color: POST_JOB_COLORS.primaryDark,
    lineHeight: 17,
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconSquircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  iconSquirclePlain: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  cardSub: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 18,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnDisabled: {
    opacity: 0.4,
  },
  stepVal: {
    fontSize: 16,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    minWidth: 18,
    textAlign: "center",
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
  },
  accordionBody: {
    width: "100%",
    marginTop: 14,
    gap: 12,
  },
  inlineError: {
    marginTop: 6,
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  grid: {
    width: "100%",
    gap: 8,
  },
  gridRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "stretch",
    gap: 8,
  },
  classChip: {
    flex: 1,
    minWidth: 0,
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  classChipSelected: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    borderWidth: 1.5,
    backgroundColor: POST_JOB_COLORS.primaryDark,
  },
  classChipText: {
    fontSize: 13.5,
    fontWeight: "500",
    color: POST_JOB_COLORS.textPrimary,
    textAlign: "center",
    flexShrink: 1,
  },
  classChipTextSelected: {
    color: POST_JOB_COLORS.white,
    fontWeight: "700",
  },
  hintBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: POST_JOB_COLORS.warningBg,
    borderRadius: 10,
    padding: 10,
  },
  hintBannerText: {
    flex: 1,
    fontSize: 12.5,
    color: POST_JOB_COLORS.warning,
    lineHeight: 17,
  },
  streamBlock: {
    gap: 8,
    paddingTop: 4,
  },
  streamTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  streamChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  streamChipText: {
    fontSize: 13.5,
    fontWeight: "500",
    color: POST_JOB_COLORS.textPrimary,
  },
  confirmBtn: {
    minHeight: POST_JOB_LAYOUT.minTouchTarget,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  confirmBtnActive: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    backgroundColor: POST_JOB_COLORS.primaryDeep,
  },
  confirmBtnText: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textMuted,
  },
  confirmBtnTextActive: {
    color: POST_JOB_COLORS.white,
  },
  boardTitleSelected: {
    color: POST_JOB_COLORS.primaryDeep,
    fontWeight: "700",
  },
  boardCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 74,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    padding: 12,
    justifyContent: "space-between",
    gap: 4,
  },
  boardCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    borderWidth: 1.5,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  boardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  boardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    flexShrink: 1,
  },
  boardSub: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
  },
  radioDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.borderStrong,
  },
  textInput: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 12,
    fontSize: 15,
    color: POST_JOB_COLORS.textPrimary,
  },
  allSubjectsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    padding: 12,
    minHeight: 58,
  },
  allSubjectsCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    borderWidth: 1.5,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  allSubjectsTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  allSubjectsSub: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
  },
  allSubjectsDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: POST_JOB_COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  allSubjectsDotActive: {
    backgroundColor: POST_JOB_COLORS.primary,
  },
  subjectChip: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  subjectDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: POST_JOB_COLORS.borderStrong,
  },
  subjectDotSelected: {
    backgroundColor: POST_JOB_COLORS.primary,
  },
  subjectChipText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "500",
    color: POST_JOB_COLORS.textPrimary,
  },
  customSubjBox: {
    gap: 8,
  },
  customSubjRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  addCustomBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  addCustomBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: POST_JOB_COLORS.white,
  },
  customSubjPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  customSubjPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
  secondaryActionBtn: {
    minHeight: 44,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
  },
  secondaryActionText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  addStudentCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 68,
  },
  addStudentTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.primary,
  },
  summaryCard: {
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    padding: 14,
    gap: 8,
  },
  summaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  summaryTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  summaryGroupRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  summaryGroupDivider: {
    borderTopWidth: 1,
    borderTopColor: POST_JOB_COLORS.primarySoft,
    paddingTop: 8,
  },
  summaryPrimary: {
    fontSize: 14,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  summarySecondary: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 332,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 20,
    alignItems: "center",
    gap: 8,
  },
  modalIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  modalTitle: {
    fontSize: 17.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    textAlign: "center",
  },
  modalBody: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
    textAlign: "center",
    lineHeight: 19,
  },
  modalActions: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
    width: "100%",
    marginTop: 10,
  },
  modalKeepBtn: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  modalKeepText: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  modalRemoveBtn: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.error,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  modalRemoveText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
