import type {
  AuthoritativeCatalogue,
  CatalogueOption,
  OptionListKey,
  QuestionDefinition,
  SubcategoryDefinition,
  SubcategoryId,
  SubcategorySearchMatch,
  SupportedLanguage,
} from "./types";
import { JOB_CATALOGUE_UPDATED_AT, JOB_CATALOGUE_VERSION, JOB_V2_SCHEMA_VERSION } from "./version";
import { MAIN_CATEGORIES, SUBCATEGORIES, SUBCATEGORY_BY_ID } from "./categories";
import {
  INSTRUCTION_MEDIUMS,
  LEARNER_LEVELS,
  SCHOOL_BOARD_STATES,
  SCHOOL_BOARDS,
  SCHOOL_CLASSES,
  SCHOOL_STREAMS,
  SCHOOL_SUBJECTS,
} from "./subjects";
import {
  COLLEGE_BRANCHES,
  COLLEGE_COURSES,
  COLLEGE_PURPOSES,
  COLLEGE_SUBJECTS,
  COLLEGE_YEARS,
} from "./courses";
import {
  COMPETITIVE_EXAM_SCOPES,
  COMPETITIVE_EXAM_SUBJECTS,
  COMPETITIVE_EXAMS,
} from "./exams";
import {
  COMPUTER_GOALS,
  COMPUTER_LAPTOP_OPTIONS,
  COMPUTER_LEARNER_TYPES,
  COMPUTER_TOPICS,
  CREATIVE_AGE_GROUPS,
  CREATIVE_LEVELS,
  CREATIVE_PURPOSES,
  DEMO_CONDITIONS,
  LANGUAGES_CREATIVE_TOPICS,
  OTHER_WORK_NATURES,
  PREFERRED_LANGUAGES,
  REQUIREMENT_EXTRAS,
  TEACHING_MODES,
  TRAVEL_DISTANCES,
  TUTOR_EXPERIENCE_LEVELS,
  TUTOR_GENDERS,
  TUTOR_QUALIFICATIONS,
  TUTOR_RESPONSIBILITIES,
  VOCATIONAL_GOALS,
  VOCATIONAL_SKILLS,
  VOCATIONAL_TOOL_OPTIONS,
} from "./skills";

export const OPTION_LISTS: Record<OptionListKey, CatalogueOption[]> = {
  schoolClasses: SCHOOL_CLASSES,
  schoolBoards: SCHOOL_BOARDS,
  schoolBoardStates: SCHOOL_BOARD_STATES,
  schoolStreams: SCHOOL_STREAMS,
  schoolSubjects: SCHOOL_SUBJECTS,
  learnerLevels: LEARNER_LEVELS,
  instructionMediums: INSTRUCTION_MEDIUMS,
  collegeCourses: COLLEGE_COURSES,
  collegeBranches: COLLEGE_BRANCHES,
  collegeYears: COLLEGE_YEARS,
  collegePurposes: COLLEGE_PURPOSES,
  collegeSubjects: COLLEGE_SUBJECTS,
  competitiveExams: COMPETITIVE_EXAMS,
  competitiveExamScopes: COMPETITIVE_EXAM_SCOPES,
  competitiveExamSubjects: COMPETITIVE_EXAM_SUBJECTS,
  computerTopics: COMPUTER_TOPICS,
  computerLearnerTypes: COMPUTER_LEARNER_TYPES,
  computerGoals: COMPUTER_GOALS,
  computerLaptopOptions: COMPUTER_LAPTOP_OPTIONS,
  vocationalSkills: VOCATIONAL_SKILLS,
  vocationalGoals: VOCATIONAL_GOALS,
  vocationalToolOptions: VOCATIONAL_TOOL_OPTIONS,
  languagesCreativeTopics: LANGUAGES_CREATIVE_TOPICS,
  languagesCreativeAgeGroups: CREATIVE_AGE_GROUPS,
  languagesCreativeLevels: CREATIVE_LEVELS,
  languagesCreativePurposes: CREATIVE_PURPOSES,
  otherWorkNatures: OTHER_WORK_NATURES,
  preferredLanguages: PREFERRED_LANGUAGES,
  tutorGenders: TUTOR_GENDERS,
  tutorExperienceLevels: TUTOR_EXPERIENCE_LEVELS,
  tutorQualifications: TUTOR_QUALIFICATIONS,
  tutorResponsibilities: TUTOR_RESPONSIBILITIES,
  teachingModes: TEACHING_MODES,
  travelDistances: TRAVEL_DISTANCES,
  requirementExtras: REQUIREMENT_EXTRAS,
  demoConditions: DEMO_CONDITIONS,
};

export const SHARED_TUTOR_AND_MODE_QUESTIONS: QuestionDefinition[] = [
  {
    id: "teachingMode",
    section: "mode",
    type: "single_select",
    label: {
      en: "Where should classes happen?",
      te: "క్లాసులు ఎక్కడ జరగాలి?",
      hi: "क्लास कहां होनी चाहिए?",
    },
    required: true,
    optionSource: "teachingModes",
    defaultValue: "home_visit",
  },
  {
    id: "preferredLanguages",
    section: "tutors",
    type: "multi_select",
    label: {
      en: "Tutor should speak / explain in",
      te: "టీచర్ ఏ భాషల్లో చెప్పాలి?",
      hi: "शिक्षक किस भाषा में पढ़ाएं?",
    },
    helperText: {
      en: "Communication languages you are comfortable with",
      te: "మీకు సులభంగా అర్థమయ్యే భాషలను ఎంచుకోండి",
      hi: "वे भाषाएं चुनें जिनमें समझना आसान हो",
    },
    required: false,
    optionSource: "preferredLanguages",
  },
  {
    id: "tutorGenderPreference",
    section: "tutors",
    type: "single_select",
    label: {
      en: "Tutor gender preference",
      te: "టీచర్ ప్రాధాన్యం",
      hi: "शिक्षक प्राथमिकता",
    },
    required: false,
    optionSource: "tutorGenders",
    defaultValue: "any",
  },
  {
    id: "experienceLevel",
    section: "tutors",
    type: "single_select",
    label: {
      en: "Minimum experience preferred",
      te: "కనీస అనుభవం",
      hi: "न्यूनतम अनुभव प्राथमिकता",
    },
    required: false,
    optionSource: "tutorExperienceLevels",
    defaultValue: "any",
  },
  {
    id: "qualificationPreference",
    section: "tutors",
    type: "single_select",
    label: {
      en: "Qualification preference",
      te: "విద్యార్హత ప్రాధాన్యం",
      hi: "शैक्षणिक योग्यता प्राथमिकता",
    },
    required: false,
    optionSource: "tutorQualifications",
    defaultValue: "any",
  },
  {
    id: "extras",
    section: "extras",
    type: "multi_select",
    label: {
      en: "Helpful expectations & safety notes",
      te: "అదనపు అవసరాలు & భద్రత",
      hi: "अतिरिक्त अपेक्षाएं और सुरक्षा",
    },
    required: false,
    optionSource: "requirementExtras",
  },
];

export const QUESTIONS_BY_SUBCATEGORY: Record<SubcategoryId, QuestionDefinition[]> = {
  "school-tuition": [...SHARED_TUTOR_AND_MODE_QUESTIONS],
  "college-tuition": [...SHARED_TUTOR_AND_MODE_QUESTIONS],
  "competitive-exams": [...SHARED_TUTOR_AND_MODE_QUESTIONS],
  "computer-it-courses": [
    {
      id: "learnerType",
      section: "context",
      type: "single_select",
      label: {
        en: "Who is learning?",
        te: "ఎవరు నేర్చుకుంటున్నారు?",
        hi: "कौन सीख रहा है?",
      },
      required: true,
      optionSource: "computerLearnerTypes",
      defaultValue: "college-student",
    },
    {
      id: "learningGoal",
      section: "context",
      type: "single_select",
      label: {
        en: "Main learning goal",
        te: "నేర్చుకునే ముఖ్య ఉద్దేశ్యం",
        hi: "सीखने का मुख्य उद्देश्य",
      },
      required: true,
      optionSource: "computerGoals",
      defaultValue: "scratch-basics",
    },
    {
      id: "laptopAvailability",
      section: "context",
      type: "single_select",
      label: {
        en: "Laptop / Computer availability",
        te: "ల్యాప్‌టాప్ / కంప్యూటర్ సౌకర్యం",
        hi: "लैपटॉप / कंप्यूटर की उपलब्धता",
      },
      required: false,
      optionSource: "computerLaptopOptions",
      defaultValue: "learner-has-system",
    },
    ...SHARED_TUTOR_AND_MODE_QUESTIONS,
  ],
  "vocational-skills": [
    {
      id: "vocationalGoal",
      section: "context",
      type: "single_select",
      label: {
        en: "Learning goal",
        te: "నేర్చుకునే ఉద్దేశ్యం",
        hi: "सीखने का उद्देश्य",
      },
      required: true,
      optionSource: "vocationalGoals",
      defaultValue: "self-employment",
    },
    {
      id: "toolsAvailability",
      section: "context",
      type: "single_select",
      label: {
        en: "Practice tools / machine / vehicle",
        te: "ప్రాక్టీస్ పరికరాలు / వాహనం",
        hi: "अभ्यास के उपकरण / वाहन",
      },
      required: false,
      optionSource: "vocationalToolOptions",
      defaultValue: "discuss-tools",
    },
    ...SHARED_TUTOR_AND_MODE_QUESTIONS,
  ],
  "languages-creative": [
    {
      id: "learnerAgeGroup",
      section: "context",
      type: "single_select",
      label: {
        en: "Learner age group",
        te: "అభ్యర్థి వయస్సు గ్రూప్",
        hi: "सीखने वाले की आयु वर्ग",
      },
      required: true,
      optionSource: "languagesCreativeAgeGroups",
      defaultValue: "kids-4-10",
    },
    {
      id: "skillLevel",
      section: "context",
      type: "single_select",
      label: {
        en: "Current level",
        te: "ప్రస్తుత స్థాయి",
        hi: "वर्तमान स्तर",
      },
      required: true,
      optionSource: "languagesCreativeLevels",
      defaultValue: "beginner",
    },
    {
      id: "creativePurpose",
      section: "context",
      type: "single_select",
      label: {
        en: "Purpose",
        te: "ఉద్దేశ్యం",
        hi: "उद्देश्य",
      },
      required: false,
      optionSource: "languagesCreativePurposes",
      defaultValue: "hobby-interest",
    },
    ...SHARED_TUTOR_AND_MODE_QUESTIONS,
  ],
  "other-role": [
    {
      id: "otherWorkNatures",
      section: "context",
      type: "multi_select",
      label: {
        en: "What kind of support do you need?",
        te: "మీకు ఎలాంటి సహాయం కావాలి?",
        hi: "आपको किस प्रकार की सहायता चाहिए?",
      },
      required: true,
      optionSource: "otherWorkNatures",
    },
    ...SHARED_TUTOR_AND_MODE_QUESTIONS,
  ],
};

export const AUTHORITATIVE_CATALOGUE: AuthoritativeCatalogue = {
  catalogueVersion: JOB_CATALOGUE_VERSION,
  schemaVersion: JOB_V2_SCHEMA_VERSION,
  updatedAtIso: JOB_CATALOGUE_UPDATED_AT,
  categories: MAIN_CATEGORIES,
  subcategories: SUBCATEGORIES,
  optionLists: OPTION_LISTS,
  questionsBySubcategory: QUESTIONS_BY_SUBCATEGORY,
};

const OPTION_INDEX_BY_LIST = new Map<OptionListKey, Map<string, CatalogueOption>>();
for (const [key, list] of Object.entries(OPTION_LISTS) as [OptionListKey, CatalogueOption[]][]) {
  const m = new Map<string, CatalogueOption>();
  for (const item of list) {
    m.set(item.id, item);
  }
  OPTION_INDEX_BY_LIST.set(key, m);
}

const ALL_OPTIONS_BY_ID = new Map<string, CatalogueOption>();
for (const list of Object.values(OPTION_LISTS)) {
  for (const item of list) {
    if (!ALL_OPTIONS_BY_ID.has(item.id)) {
      ALL_OPTIONS_BY_ID.set(item.id, item);
    }
  }
}

export function getLocalizedText(
  text: { en: string; te: string; hi: string },
  lang: SupportedLanguage,
): string {
  return text[lang] || text.en;
}

export function getOptionLabel(
  listKey: OptionListKey,
  optionId: string,
  lang: SupportedLanguage,
  preferShort = false,
): string {
  const opt = OPTION_INDEX_BY_LIST.get(listKey)?.get(optionId) ?? ALL_OPTIONS_BY_ID.get(optionId);
  if (!opt) return optionId;
  if (preferShort && opt.shortLabel) {
    return getLocalizedText(opt.shortLabel, lang);
  }
  return getLocalizedText(opt.label, lang);
}

export function getOptionById(optionId: string, listKey?: OptionListKey): CatalogueOption | undefined {
  if (listKey) {
    return OPTION_INDEX_BY_LIST.get(listKey)?.get(optionId);
  }
  return ALL_OPTIONS_BY_ID.get(optionId);
}

function normalizeSearchQuery(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[_\-/.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenMatchScore(haystack: string, query: string): number {
  if (!haystack) return 0;
  if (haystack === query) return 100;
  if (haystack.startsWith(query)) return 85;
  if (haystack.includes(query)) return 65;
  const queryTokens = query.split(" ").filter(Boolean);
  if (queryTokens.length > 1 && queryTokens.every((t) => haystack.includes(t))) {
    return 55;
  }
  return 0;
}

// Local keyword search across categories, subcategories, English/Telugu/Hindi names, aliases, and nested subjects/skills/exams
const SEARCHABLE_SUBJECT_HINTS: Record<SubcategoryId, CatalogueOption[]> = {
  "school-tuition": [...SCHOOL_CLASSES, ...SCHOOL_BOARDS, ...SCHOOL_STREAMS, ...SCHOOL_SUBJECTS],
  "college-tuition": [...COLLEGE_COURSES, ...COLLEGE_BRANCHES, ...COLLEGE_SUBJECTS],
  "competitive-exams": [...COMPETITIVE_EXAMS, ...COMPETITIVE_EXAM_SUBJECTS],
  "computer-it-courses": [...COMPUTER_TOPICS],
  "vocational-skills": [...VOCATIONAL_SKILLS],
  "languages-creative": [...LANGUAGES_CREATIVE_TOPICS],
  "other-role": [...OTHER_WORK_NATURES],
};

export function searchCatalogueSubcategories(
  rawQuery: string,
  lang: SupportedLanguage = "en",
): SubcategorySearchMatch[] {
  const activeSubcategories = SUBCATEGORIES.filter((sub) => sub.isActive);
  const query = normalizeSearchQuery(rawQuery);
  if (!query) {
    return activeSubcategories.map((sub, idx) => ({
      subcategory: sub,
      score: 100 - idx,
    }));
  }

  const results: SubcategorySearchMatch[] = [];
  for (const sub of activeSubcategories) {
    let bestScore = 0;
    let matchedTerm: string | undefined;

    const directFields = [
      sub.name[lang],
      sub.name.en,
      sub.name.te,
      sub.name.hi,
      sub.subtitle[lang],
      sub.subtitle.en,
      ...sub.aliases,
      ...sub.tags,
      ...sub.searchableKeywords,
    ];

    for (const candidate of directFields) {
      const normalized = normalizeSearchQuery(candidate);
      const score = tokenMatchScore(normalized, query);
      if (score > bestScore) {
        bestScore = score;
        matchedTerm = candidate;
      }
    }

    const deepOptions = SEARCHABLE_SUBJECT_HINTS[sub.id];
    for (const opt of deepOptions) {
      const optTerms = [opt.label[lang], opt.label.en, opt.label.te, opt.label.hi, ...opt.aliases];
      for (const term of optTerms) {
        const normalized = normalizeSearchQuery(term);
        const rawScore = tokenMatchScore(normalized, query);
        // Slightly weight direct subcategory match above deep topic match, but keep high precision
        const score = rawScore > 0 ? Math.max(40, rawScore - 10) : 0;
        if (score > bestScore) {
          bestScore = score;
          matchedTerm = getLocalizedText(opt.label, lang);
        }
      }
    }

    if (bestScore > 0) {
      results.push({ subcategory: sub, score: bestScore, matchedTerm });
    }
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.subcategory.sortOrder - b.subcategory.sortOrder;
  });
}

export function getSubcategoryDefinition(id: string): SubcategoryDefinition | undefined {
  return SUBCATEGORY_BY_ID.get(id as SubcategoryId);
}
