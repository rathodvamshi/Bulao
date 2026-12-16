import { getLocalizedText, getOptionLabel, getSubcategoryDefinition } from "./catalogue/index";
import type { LocalizedText, SupportedLanguage } from "./catalogue/types";
import type {
  CompensationAllocation,
  CompensationSpec,
  CompensationUnit,
  DemoArrangement,
  JobDraftV2,
  TeachingMode,
} from "./schemas/jobV2";

export type GeneratedJobTextBundle = {
  title: string;
  shortSummary: string;
  description: string;
  compensationLabel: string;
  scheduleLabel: string;
  demoLabel: string;
  modeLabel: string;
};

function formatRupees(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString("en-IN")}`;
}

const COMP_UNIT_TEXT: Record<CompensationUnit, LocalizedText> = {
  per_hour: { en: "/hr", te: "/గంట", hi: "/घंटा" },
  per_session: { en: "/class", te: "/క్లాసు", hi: "/क्लास" },
  per_week: { en: "/week", te: "/వారానికి", hi: "/सप्ताह" },
  per_month: { en: "/month", te: "/నెలకు", hi: "/माह" },
  per_course: { en: "/course", te: "/కోర్సుకు", hi: "/कोर्स" },
  per_job: { en: " total", te: " మొత్తం", hi: " कुल" },
};

const COMP_ALLOC_TEXT: Record<CompensationAllocation, LocalizedText> = {
  total: { en: "", te: "", hi: "" },
  per_student: { en: "per student", te: "ఒక్కో విద్యార్థికి", hi: "प्रति छात्र" },
  per_tutor: { en: "per tutor", te: "ఒక్కో టీచర్‌కు", hi: "प्रति शिक्षक" },
  per_subject: { en: "per subject", te: "ఒక్కో సబ్జెక్ట్‌కు", hi: "प्रति विषय" },
};

const MODE_LABELS: Record<TeachingMode, LocalizedText> = {
  home_visit: { en: "Home tuition", te: "ఇంటి వద్ద ట్యూషన్", hi: "घर पर ट्यूशन" },
  online: { en: "Online classes", te: "ఆన్‌లైన్ క్లాసులు", hi: "ऑनलाइन क्लास" },
  tutor_location: { en: "At tutor's place", te: "టీచర్ వద్ద క్లాసులు", hi: "शिक्षक के स्थान पर" },
  hybrid: { en: "Home + Online (Hybrid)", te: "ఇల్లు + ఆన్‌లైన్", hi: "घर + ऑनलाइन" },
  flexible: { en: "Any teaching mode", te: "ఏదైనా విధానం", hi: "कोई भी तरीका" },
};

export function formatTeachingModeLabel(mode: TeachingMode, lang: SupportedLanguage): string {
  return MODE_LABELS[mode][lang] || MODE_LABELS[mode].en;
}

export function formatCompensationLabel(
  comp: CompensationSpec,
  lang: SupportedLanguage = "en",
): string {
  const unit = COMP_UNIT_TEXT[comp.unit][lang] || COMP_UNIT_TEXT[comp.unit].en;
  const alloc = COMP_ALLOC_TEXT[comp.allocation][lang] || "";
  const allocSuffix = alloc ? ` (${alloc})` : "";

  if (comp.type === "fixed") {
    return `${formatRupees(comp.amountPaise)}${unit}${allocSuffix}`;
  }
  if (comp.type === "range") {
    return `${formatRupees(comp.minPaise)}–${formatRupees(comp.maxPaise)}${unit}${allocSuffix}`;
  }
  if (comp.type === "after_demo") {
    const label = {
      en: "Decided after demo",
      te: "డెమో తర్వాత ఫీజు",
      hi: "डेमो के बाद तय होगा",
    }[lang];
    if (comp.guidelineMinPaise && comp.guidelineMaxPaise) {
      return `${label} (~${formatRupees(comp.guidelineMinPaise)}–${formatRupees(comp.guidelineMaxPaise)}${unit})`;
    }
    return label;
  }
  const label = {
    en: "Negotiable",
    te: "మాట్లాడుకోవచ్చు",
    hi: "बातचीत से तय",
  }[lang];
  if (comp.guidelineMinPaise && comp.guidelineMaxPaise) {
    return `${label} (~${formatRupees(comp.guidelineMinPaise)}–${formatRupees(comp.guidelineMaxPaise)}${unit})`;
  }
  return label;
}

export function formatDemoSummary(
  demo: DemoArrangement,
  lang: SupportedLanguage = "en",
): string {
  if (!demo.offered) {
    return {
      en: "Direct start (no separate demo)",
      te: "నేరుగా క్లాసులు (డెమో లేదు)",
      hi: "सीधे क्लास शुरू (अलग डेमो नहीं)",
    }[lang];
  }
  const feeText =
    demo.feeMode === "free"
      ? { en: "Free demo", te: "ఉచిత డెమో", hi: "मुफ्त डेमो" }[lang]
      : demo.feeMode === "discuss"
        ? { en: "Demo fee discussed", te: "డెమో ఫీజు చర్చించి నిర్ణయిస్తారు", hi: "डेमो शुल्क बातचीत से" }[lang]
        : demo.feeMode === "adjustable_if_hired"
          ? {
              en: `${formatRupees(demo.feePaise)} demo (adjusted in monthly fee)`,
              te: `${formatRupees(demo.feePaise)} డెమో (నెల ఫీజులో సర్దుబాటు)`,
              hi: `${formatRupees(demo.feePaise)} डेमो (मासिक शुल्क में समायोजित)`,
            }[lang]
          : {
              en: `Paid demo (${formatRupees(demo.feePaise)})`,
              te: `పెయిడ్ డెమో (${formatRupees(demo.feePaise)})`,
              hi: `पेड डेमो (${formatRupees(demo.feePaise)})`,
            }[lang];
  const durText = demo.durationFlexible
    ? { en: "Flexible duration", te: "ఫ్లెక్సిబుల్ సమయం", hi: "लचीली अवधि" }[lang]
    : `${demo.durationMinutes} min`;
  return `${feeText} • ${durText}`;
}

export function formatScheduleSummary(
  draft: Pick<JobDraftV2, "schedule">,
  lang: SupportedLanguage = "en",
): string {
  const { schedule } = draft;
  const days = schedule.sessionsPerWeek;
  const startLabel = {
    immediately: { en: "Start ASAP", te: "తక్షణం", hi: "तुरंत शुरू" },
    this_week: { en: "Start this week", te: "ఈ వారం", hi: "इस सप्ताह" },
    specific_date: {
      en: schedule.startDateIso ? `From ${schedule.startDateIso}` : "Scheduled date",
      te: schedule.startDateIso ? `${schedule.startDateIso} నుండి` : "నిర్దిష్ట తేదీ",
      hi: schedule.startDateIso ? `${schedule.startDateIso} से` : "निश्चित तिथि",
    },
    after_demo: { en: "After demo", te: "డెమో తర్వాత", hi: "डेमो के बाद" },
    flexible: { en: "Flexible start", te: "ఫ్లెక్సిబుల్", hi: "लचीला समय" },
  }[schedule.startPolicy][lang];

  const freqUnit = {
    en: `${days} days/wk`,
    te: `వారానికి ${days} రోజులు`,
    hi: `${days} दिन/सप्ताह`,
  }[lang];

  return `${startLabel} • ${freqUnit} • ${schedule.startTime}–${schedule.endTime}`;
}

function summarizeGroupShort(
  draft: JobDraftV2,
  lang: SupportedLanguage,
): { subjectPhrase: string; learnerPhrase: string } {
  const g0 = draft.requirementGroups[0];
  const groupCount = draft.requirementGroups.length;
  const totalStudents = draft.requirementGroups.reduce((s, g) => s + g.studentCount, 0);

  if (!g0) {
    const sub = getSubcategoryDefinition(draft.subcategoryId);
    return {
      subjectPhrase: sub ? getLocalizedText(sub.name, lang) : draft.subcategoryId,
      learnerPhrase: "",
    };
  }

  if (draft.subcategoryId === "school-tuition") {
    const classNames = Array.from(
      new Set(
        draft.requirementGroups.flatMap((g) => {
          const ids = g.classIds && g.classIds.length > 0 ? g.classIds : g.classId ? [g.classId] : [];
          return ids.map((id) => getOptionLabel("schoolClasses", id, lang, true));
        }),
      ),
    );
    const boardLabel =
      g0.boardId === "not-sure"
        ? ""
        : g0.boardId === "other" && g0.customBoardName?.trim()
          ? g0.customBoardName.trim()
          : g0.boardId
            ? getOptionLabel("schoolBoards", g0.boardId, lang, true).split(" ")[0]
            : "";
    const hasAll = draft.requirementGroups.some((g) => g.allSubjects);
    const subjLabels = hasAll
      ? [
          lang === "te"
            ? "అన్ని సబ్జెక్టులు"
            : lang === "hi"
              ? "सभी विषय"
              : "All Subjects",
        ]
      : Array.from(
          new Set(
            draft.requirementGroups.flatMap((g) => [
              ...g.subjectIds
                .filter((id) => id !== "other-subject")
                .map((id) => getOptionLabel("schoolSubjects", id, lang, true)),
              ...(g.customSubjects ?? []),
            ]),
          ),
        );
    const subjectsStr =
      subjLabels.length > 2
        ? `${subjLabels.slice(0, 2).join(", ")} +${subjLabels.length - 2}`
        : subjLabels.join(" & ");
    const classStr =
      classNames.length > 2
        ? `${classNames.slice(0, 2).join(", ")} +${classNames.length - 2}`
        : classNames.join(" & ");
    const prefix = [boardLabel, classStr].filter(Boolean).join(" ");
    const learnerCountTag =
      groupCount > 1 || totalStudents > 1
        ? ` (${totalStudents} ${lang === "en" ? "students" : lang === "te" ? "విద్యార్థులు" : "छात्र"})`
        : "";
    return {
      subjectPhrase: [prefix, subjectsStr].filter(Boolean).join(" "),
      learnerPhrase: learnerCountTag,
    };
  }

  if (draft.subcategoryId === "college-tuition") {
    const course = g0.courseId ? getOptionLabel("collegeCourses", g0.courseId, lang) : "";
    const subjs = g0.subjectIds.map((id) => getOptionLabel("collegeSubjects", id, lang));
    const subjStr = subjs.length > 2 ? `${subjs.slice(0, 2).join(", ")} +${subjs.length - 2}` : subjs.join(" & ");
    return {
      subjectPhrase: [course, subjStr].filter(Boolean).join(" – "),
      learnerPhrase: "",
    };
  }

  if (draft.subcategoryId === "competitive-exams") {
    const exam = g0.examId ? getOptionLabel("competitiveExams", g0.examId, lang) : "";
    const subjs = g0.subjectIds.map((id) => getOptionLabel("competitiveExamSubjects", id, lang));
    const subjStr = subjs.length > 0 ? ` (${subjs.slice(0, 2).join(", ")})` : "";
    return {
      subjectPhrase: `${exam}${subjStr}`,
      learnerPhrase: "",
    };
  }

  if (draft.subcategoryId === "computer-it-courses") {
    const topics = g0.topicIds.map((id) => getOptionLabel("computerTopics", id, lang));
    return {
      subjectPhrase: topics.length > 2 ? `${topics.slice(0, 2).join(", ")} +${topics.length - 2}` : topics.join(" & "),
      learnerPhrase: "",
    };
  }

  if (draft.subcategoryId === "vocational-skills") {
    const skills = g0.topicIds.map((id) => getOptionLabel("vocationalSkills", id, lang));
    return {
      subjectPhrase: skills.slice(0, 2).join(" & "),
      learnerPhrase: "",
    };
  }

  if (draft.subcategoryId === "languages-creative") {
    const topics = g0.topicIds.map((id) => getOptionLabel("languagesCreativeTopics", id, lang));
    return {
      subjectPhrase: topics.slice(0, 2).join(" & "),
      learnerPhrase: "",
    };
  }

  if (draft.customRoleLabel?.trim()) {
    return { subjectPhrase: draft.customRoleLabel.trim(), learnerPhrase: "" };
  }
  const natures = Array.isArray(draft.answers.otherWorkNatures) ? draft.answers.otherWorkNatures : [];
  const labelList = natures
    .slice(0, 2)
    .map((id) => getOptionLabel("otherWorkNatures", String(id), lang));
  return {
    subjectPhrase: labelList.join(" & "),
    learnerPhrase: "",
  };
}

export function generateDeterministicJobTitle(
  draft: JobDraftV2,
  lang: SupportedLanguage = draft.language,
): string {
  if (draft.customTitle?.trim()) {
    return draft.customTitle.trim().slice(0, 100);
  }
  const sub = getSubcategoryDefinition(draft.subcategoryId);
  const subName = sub ? getLocalizedText(sub.name, lang) : draft.subcategoryId;
  const { subjectPhrase, learnerPhrase } = summarizeGroupShort(draft, lang);

  const modeShort = {
    home_visit: { en: "Home Tutor", te: "హోమ్ ట్యూటర్", hi: "होम ट्यूटर" },
    online: { en: "Online Tutor", te: "ఆన్‌లైన్ ట్యూటర్", hi: "ऑनलाइन ट्यूटर" },
    tutor_location: { en: "Tuition Teacher", te: "ట్యూషన్ టీచర్", hi: "ट्यूशन शिक्षक" },
    hybrid: { en: "Tutor", te: "ట్యూటర్", hi: "ट्यूटर" },
    flexible: { en: "Tutor", te: "ట్యూటర్", hi: "ट्यूटर" },
  }[draft.teachingMode][lang];

  const suffix =
    draft.subcategoryId === "computer-it-courses" || draft.subcategoryId === "vocational-skills"
      ? {
          home_visit: { en: "Home Trainer", te: "హోమ్ ట్రైనర్", hi: "होम ट्रेनर" },
          online: { en: "Online Trainer", te: "ఆన్‌లైన్ ట్రైనర్", hi: "ऑनलाइन ट्रेनर" },
          tutor_location: { en: "Trainer", te: "ట్రైనర్", hi: "ट्रेनर" },
          hybrid: { en: "Trainer", te: "ట్రైనర్", hi: "ट्रेनर" },
          flexible: { en: "Trainer", te: "ట్రైనర్", hi: "ट्रेनर" },
        }[draft.teachingMode][lang]
      : modeShort;

  const core = subjectPhrase || subName;
  const full =
    draft.subcategoryId === "other-role" && subjectPhrase
      ? core
      : `${core} ${suffix}`.replace(/\s+/g, " ").trim();
  return full.length <= 100 ? full : `${full.slice(0, 97).trim()}...`;
}

export function generateJobTextBundle(
  draft: JobDraftV2,
  lang: SupportedLanguage = draft.language,
): GeneratedJobTextBundle {
  const title = generateDeterministicJobTitle(draft, lang);
  const compensationLabel = formatCompensationLabel(draft.compensation, lang);
  const scheduleLabel = formatScheduleSummary(draft, lang);
  const demoLabel = formatDemoSummary(draft.demo, lang);
  const modeLabel = formatTeachingModeLabel(draft.teachingMode, lang);

  const lines: string[] = [];
  const sub = getSubcategoryDefinition(draft.subcategoryId);
  const catLabel = sub ? getLocalizedText(sub.name, lang) : draft.subcategoryId;

  const headings = {
    requirement: { en: "Requirement", te: "అవసరం", hi: "आवश्यकता" }[lang],
    learners: { en: "Learners", te: "విద్యార్థులు", hi: "सीखने वाले" }[lang],
    tutors: { en: "Tutors needed", te: "అవసరమైన టీచర్లు", hi: "आवश्यक शिक्षक" }[lang],
    mode: { en: "Mode & Area", te: "విధానం & ప్రాంతం", hi: "मोड और क्षेत्र" }[lang],
    schedule: { en: "Schedule", te: "సమయం", hi: "समय सारिणी" }[lang],
    budget: { en: "Budget", te: "బడ్జెట్", hi: "बजट" }[lang],
    demo: { en: "Demo Class", te: "డెమో క్లాస్", hi: "डेमो क्लास" }[lang],
    preferences: { en: "Preferences", te: "ప్రాధాన్యాలు", hi: "प्राथमिकताएं" }[lang],
    notes: { en: "Notes", te: "గమనికలు", hi: "अतिरिक्त नोट्स" }[lang],
  };

  lines.push(`${headings.requirement}: ${catLabel}`);

  draft.requirementGroups.forEach((g, idx) => {
    const parts: string[] = [];
    if (g.studentCount > 1) {
      parts.push(`${g.studentCount} ${lang === "en" ? "students" : lang === "te" ? "మంది విద్యార్థులు" : "छात्र"}`);
    }
    if (g.classId) parts.push(getOptionLabel("schoolClasses", g.classId, lang));
    if (g.boardId) {
      const b = getOptionLabel("schoolBoards", g.boardId, lang);
      parts.push(g.boardState ? `${b} (${g.boardState})` : b);
    }
    if (g.streamId) parts.push(getOptionLabel("schoolStreams", g.streamId, lang));
    if (g.courseId) parts.push(getOptionLabel("collegeCourses", g.courseId, lang));
    if (g.branchId) parts.push(getOptionLabel("collegeBranches", g.branchId, lang));
    if (g.yearSemesterId) parts.push(getOptionLabel("collegeYears", g.yearSemesterId, lang));
    if (g.examId) parts.push(getOptionLabel("competitiveExams", g.examId, lang));

    const topicLabels = [
      ...g.subjectIds.map((s) =>
        getOptionLabel(
          draft.subcategoryId === "school-tuition"
            ? "schoolSubjects"
            : draft.subcategoryId === "college-tuition"
              ? "collegeSubjects"
              : "competitiveExamSubjects",
          s,
          lang,
        ),
      ),
      ...g.topicIds.map((t) =>
        getOptionLabel(
          draft.subcategoryId === "computer-it-courses"
            ? "computerTopics"
            : draft.subcategoryId === "vocational-skills"
              ? "vocationalSkills"
              : "languagesCreativeTopics",
          t,
          lang,
        ),
      ),
    ];
    if (topicLabels.length > 0) parts.push(topicLabels.join(", "));
    const prefix = draft.requirementGroups.length > 1 ? `#${idx + 1}: ` : "";
    lines.push(`${headings.learners}: ${prefix}${parts.join(" • ")}`);
  });

  if (draft.tutorArrangement.totalTutorsNeeded > 1 || draft.tutorArrangement.assignments.length > 1) {
    const assignStr = draft.tutorArrangement.assignments
      .map((a) => `${a.title} (${a.requiredTutors})`)
      .join(", ");
    lines.push(`${headings.tutors}: ${draft.tutorArrangement.totalTutorsNeeded} — ${assignStr}`);
  }

  const areaStr = [draft.location.area, draft.location.city].filter(Boolean).join(", ");
  lines.push(`${headings.mode}: ${modeLabel}${areaStr ? ` — ${areaStr}` : ""}`);
  lines.push(`${headings.schedule}: ${scheduleLabel}`);
  lines.push(`${headings.budget}: ${compensationLabel}`);
  lines.push(`${headings.demo}: ${demoLabel}`);

  const prefParts: string[] = [];
  if (draft.preferences.tutorGenderPreference !== "any") {
    prefParts.push(getOptionLabel("tutorGenders", draft.preferences.tutorGenderPreference, lang));
  }
  if (draft.preferences.experienceLevel !== "any") {
    prefParts.push(getOptionLabel("tutorExperienceLevels", draft.preferences.experienceLevel, lang));
  }
  if (draft.preferences.preferredLanguages.length > 0) {
    prefParts.push(
      draft.preferences.preferredLanguages
        .map((l) => getOptionLabel("preferredLanguages", l, lang))
        .join(", "),
    );
  }
  if (prefParts.length > 0) {
    lines.push(`${headings.preferences}: ${prefParts.join(" • ")}`);
  }

  if (draft.additionalNotes?.trim()) {
    lines.push(`${headings.notes}: ${draft.additionalNotes.trim()}`);
  }

  const shortSummary = `${modeLabel} • ${compensationLabel} • ${demoLabel}`;
  return {
    title,
    shortSummary,
    description: lines.join("\n"),
    compensationLabel,
    scheduleLabel,
    demoLabel,
    modeLabel,
  };
}
