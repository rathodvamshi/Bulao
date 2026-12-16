import type {
  MainCategoryId,
  SubcategoryId,
  SupportedLanguage,
} from "./catalogue/types";
import { resolveParentCategoryId } from "./catalogue/categories";
import { JOB_CATALOGUE_VERSION, JOB_V2_SCHEMA_VERSION } from "./catalogue/version";
import type {
  CompensationSpec,
  JobDraftV2,
  RequirementGroup,
} from "./schemas/jobV2";

export function createDefaultRequirementGroup(
  subcategoryId: SubcategoryId,
  index = 0,
): RequirementGroup {
  const id = `group-${index + 1}`;
  switch (subcategoryId) {
    case "school-tuition":
      return {
        id,
        studentCount: 1,
        classIds: [],
        boardId: undefined,
        allSubjects: false,
        topicIds: [],
        subjectIds: [],
        customSubjects: [],
        levelId: "regular",
        mediumId: "english",
      };
    case "college-tuition":
      return {
        id,
        studentCount: 1,
        courseId: "btech-be",
        yearSemesterId: "year-1",
        purposeId: "regular-semester",
        topicIds: [],
        subjectIds: [],
      };
    case "competitive-exams":
      return {
        id,
        studentCount: 1,
        examScopeId: "full-syllabus",
        topicIds: [],
        subjectIds: [],
      };
    case "computer-it-courses":
    case "vocational-skills":
    case "languages-creative":
    case "other-role":
    default:
      return {
        id,
        studentCount: 1,
        topicIds: [],
        subjectIds: [],
      };
  }
}

export function getDefaultCompensationForSubcategory(
  subcategoryId: SubcategoryId,
): CompensationSpec {
  switch (subcategoryId) {
    case "school-tuition":
    case "college-tuition":
      return {
        type: "range",
        minPaise: 300000, // ₹3,000
        maxPaise: 500000, // ₹5,000
        unit: "per_month",
        allocation: "total",
        payoutFrequency: "monthly",
      };
    case "competitive-exams":
      return {
        type: "range",
        minPaise: 400000,
        maxPaise: 800000,
        unit: "per_month",
        allocation: "total",
        payoutFrequency: "monthly",
      };
    case "computer-it-courses":
    case "vocational-skills":
      return {
        type: "fixed",
        amountPaise: 500000,
        unit: "per_course",
        allocation: "total",
        payoutFrequency: "milestone",
      };
    case "languages-creative":
      return {
        type: "range",
        minPaise: 250000,
        maxPaise: 450000,
        unit: "per_month",
        allocation: "total",
        payoutFrequency: "monthly",
      };
    case "other-role":
    default:
      return {
        type: "negotiable",
        unit: "per_month",
        allocation: "total",
        payoutFrequency: "monthly",
      };
  }
}

export function getDefaultStartsAtTimestamp(nowMs = Date.now()): number {
  const d = new Date(nowMs + 86400_000);
  d.setHours(17, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

export function createDefaultJobDraftV2(options?: {
  subcategoryId?: SubcategoryId;
  language?: SupportedLanguage;
  location?: Partial<JobDraftV2["location"]>;
  nowMs?: number;
}): JobDraftV2 {
  const subcategoryId: SubcategoryId = options?.subcategoryId ?? "school-tuition";
  const categoryId: MainCategoryId = resolveParentCategoryId(subcategoryId);
  const language: SupportedLanguage = options?.language ?? "en";
  const startsAt = getDefaultStartsAtTimestamp(options?.nowMs);

  const answers: JobDraftV2["answers"] = {};
  if (subcategoryId === "computer-it-courses") {
    answers.learnerType = "college-student";
    answers.learningGoal = "scratch-basics";
    answers.laptopAvailability = "learner-has-system";
  } else if (subcategoryId === "vocational-skills") {
    answers.vocationalGoal = "self-employment";
    answers.toolsAvailability = "discuss-tools";
  } else if (subcategoryId === "languages-creative") {
    answers.learnerAgeGroup = "kids-4-10";
    answers.skillLevel = "beginner";
    answers.creativePurpose = "hobby-interest";
  }

  return {
    schemaVersion: JOB_V2_SCHEMA_VERSION,
    catalogueVersion: JOB_CATALOGUE_VERSION,
    language,
    categoryId,
    subcategoryId,
    teachingMode: "home_visit",
    teachingModeSelected: false,
    travelRadiusKm: null,
    requirementGroups: [createDefaultRequirementGroup(subcategoryId, 0)],
    answers,
    tutorArrangement: {
      arrangementType: "single_tutor",
      totalTutorsNeeded: 1,
      assignments: [
        {
          id: "assign-1",
          title: "Primary Tutor",
          subjectIds: [],
          groupIds: ["group-1"],
          requiredTutors: 1,
        },
      ],
    },
    location: {
      countryCode: "IN",
      city: options?.location?.city ?? "",
      area: options?.location?.area ?? "",
      address: options?.location?.address ?? "",
      landmark: options?.location?.landmark ?? "",
      postalCode: options?.location?.postalCode ?? "",
      latitude: options?.location?.latitude ?? 0,
      longitude: options?.location?.longitude ?? 0,
      hideExactAddressPublicly: true,
    },
    schedule: {
      timezone: "Asia/Kolkata",
      startPolicy: "immediately",
      startsAt,
      endsAt: null,
      durationType: "monthly",
      sessionsPerWeek: 5,
      daysOfWeek: ["mon", "tue", "wed", "thu", "fri"],
      timeSlots: ["evening"],
      hoursPerSession: 1.5,
      startTime: "17:00",
      endTime: "18:30",
    },
    compensation: getDefaultCompensationForSubcategory(subcategoryId),
    demo: {
      offered: true,
      feeMode: "free",
      feePaise: 0,
      count: 1,
      durationMinutes: 45,
      mode: "same_as_job",
      conditions: [],
    },
    preferences: {
      preferredLanguages: [],
      tutorGenderPreference: "any",
      experienceLevel: "any",
      qualificationPreference: "any",
    },
    extras: [],
  };
}
