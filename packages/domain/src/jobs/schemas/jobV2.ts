import { z } from "zod";

export const supportedLanguageSchema = z.enum(["en", "te", "hi"]);
export const mainCategoryIdSchema = z.enum(["tuition", "education-training", "other"]);
export const subcategoryIdSchema = z.enum([
  "school-tuition",
  "college-tuition",
  "competitive-exams",
  "computer-it-courses",
  "vocational-skills",
  "languages-creative",
  "other-role",
]);

export const teachingModeSchema = z.enum([
  "home_visit",
  "online",
  "tutor_location",
  "hybrid",
  "flexible",
]);

export const compensationUnitSchema = z.enum([
  "per_hour",
  "per_session",
  "per_week",
  "per_month",
  "per_course",
  "per_job",
]);

export const compensationAllocationSchema = z.enum([
  "total",
  "per_student",
  "per_tutor",
  "per_subject",
]);

export const payoutFrequencySchema = z.enum([
  "per_class",
  "weekly",
  "monthly",
  "in_advance",
  "milestone",
  "after_completion",
  "discuss",
]);

export const fixedCompensationSchema = z.object({
  type: z.literal("fixed"),
  amountPaise: z.number().int().min(1000).max(100000000),
  unit: compensationUnitSchema,
  allocation: compensationAllocationSchema.default("total"),
  payoutFrequency: payoutFrequencySchema.default("monthly"),
});

export const rangeCompensationSchema = z
  .object({
    type: z.literal("range"),
    minPaise: z.number().int().min(1000).max(100000000),
    maxPaise: z.number().int().min(1000).max(100000000),
    unit: compensationUnitSchema,
    allocation: compensationAllocationSchema.default("total"),
    payoutFrequency: payoutFrequencySchema.default("monthly"),
  })
  .refine((v) => v.minPaise <= v.maxPaise, {
    message: "COMPENSATION_RANGE_INVALID",
    path: ["maxPaise"],
  });

export const negotiableCompensationSchema = z.object({
  type: z.literal("negotiable"),
  guidelineMinPaise: z.number().int().min(1000).max(100000000).optional(),
  guidelineMaxPaise: z.number().int().min(1000).max(100000000).optional(),
  unit: compensationUnitSchema.default("per_month"),
  allocation: compensationAllocationSchema.default("total"),
  payoutFrequency: payoutFrequencySchema.default("monthly"),
});

export const afterDemoCompensationSchema = z.object({
  type: z.literal("after_demo"),
  guidelineMinPaise: z.number().int().min(1000).max(100000000).optional(),
  guidelineMaxPaise: z.number().int().min(1000).max(100000000).optional(),
  unit: compensationUnitSchema.default("per_month"),
  allocation: compensationAllocationSchema.default("total"),
  payoutFrequency: payoutFrequencySchema.default("monthly"),
});

export const compensationSchema = z.discriminatedUnion("type", [
  fixedCompensationSchema,
  rangeCompensationSchema,
  negotiableCompensationSchema,
  afterDemoCompensationSchema,
]);

export const requirementGroupSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().max(60).optional(),
  studentCount: z.number().int().min(1).max(20).default(1),
  classId: z.string().trim().max(50).optional(),
  classIds: z.array(z.string().trim().min(1).max(50)).max(15).optional(),
  boardId: z.string().trim().max(50).optional(),
  boardState: z.string().trim().max(60).optional(),
  customBoardName: z.string().trim().max(60).optional(),
  streamId: z.string().trim().max(50).optional(),
  courseId: z.string().trim().max(50).optional(),
  branchId: z.string().trim().max(50).optional(),
  yearSemesterId: z.string().trim().max(50).optional(),
  purposeId: z.string().trim().max(50).optional(),
  examId: z.string().trim().max(60).optional(),
  examScopeId: z.string().trim().max(60).optional(),
  allSubjects: z.boolean().optional(),
  topicIds: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  subjectIds: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  customSubjects: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  levelId: z.string().trim().max(50).optional(),
  mediumId: z.string().trim().max(50).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const tutorArrangementTypeSchema = z.enum([
  "single_tutor",
  "multiple_tutors",
  "tutor_per_subject",
  "batch_trainer",
  "either",
]);

export const jobAssignmentSchema = z.object({
  id: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(100),
  subjectIds: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  groupIds: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  requiredTutors: z.number().int().min(1).max(20).default(1),
  compensationOverride: compensationSchema.optional(),
});

export const tutorArrangementSchema = z.object({
  arrangementType: tutorArrangementTypeSchema.default("single_tutor"),
  totalTutorsNeeded: z.number().int().min(1).max(20).default(1),
  assignments: z.array(jobAssignmentSchema).min(1).max(20),
});

export const dayOfWeekSchema = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
export const timeSlotSchema = z.enum([
  "early_morning",
  "morning",
  "afternoon",
  "evening",
  "night",
  "flexible",
]);

export const classScheduleSchema = z.object({
  timezone: z.string().trim().min(3).max(60).default("Asia/Kolkata"),
  startPolicy: z
    .enum(["immediately", "this_week", "specific_date", "after_demo", "flexible"])
    .default("immediately"),
  startDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startsAt: z.number().int().positive(),
  endsAt: z.number().int().positive().nullable().default(null),
  durationType: z.enum(["one_time", "short_term", "monthly", "ongoing"]).default("monthly"),
  periodMonths: z.number().int().min(1).max(24).optional(),
  endDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  daysMode: z.enum(["fixed", "flexible", "single_session"]).optional(),
  sessionsPerWeek: z.number().int().min(1).max(7).default(5),
  daysOfWeek: z.array(dayOfWeekSchema).max(7).default(["mon", "tue", "wed", "thu", "fri"]),
  timingMode: z.enum(["exact", "time_slot", "flexible"]).optional(),
  timeSlots: z.array(timeSlotSchema).max(6).default(["evening"]),
  durationMinutes: z.number().int().min(15).max(360).nullable().optional(),
  hoursPerSession: z.number().min(0.5).max(12).default(1.5),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("17:00"),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("18:30"),
});

export const demoArrangementSchema = z.object({
  offered: z.boolean().default(true),
  requirement: z.enum(["none", "required", "optional"]).optional(),
  feeMode: z.enum(["free", "paid", "adjustable_if_hired", "discuss"]).default("free"),
  feePaise: z.number().int().min(0).max(500000).default(0),
  count: z.number().int().min(1).max(5).default(1),
  durationMinutes: z.number().int().min(15).max(180).default(45),
  durationFlexible: z.boolean().optional(),
  datePolicy: z.enum(["asap", "specific_date", "discuss"]).optional(),
  preferredDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timingMode: z.enum(["exact", "time_slot", "flexible"]).optional(),
  preferredTimeSlot: timeSlotSchema.optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  mode: z
    .enum(["same_as_job", "online", "in_person", "home_visit", "tutor_location"])
    .default("same_as_job"),
  conditions: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
});

export const tutorPreferencesSchema = z.object({
  preferredLanguages: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  languageMatchMode: z.enum(["any", "all"]).default("any").optional(),
  tutorGenderPreference: z.enum(["any", "female", "male"]).default("any"),
  experienceLevel: z
    .enum([
      "any",
      "fresher_ok",
      "1_plus_years",
      "3_plus_years",
      "5_plus_years",
      "10_plus_years",
      "custom",
    ])
    .default("any"),
  customExperienceYears: z.number().int().min(1).max(40).optional(),
  qualificationPreference: z
    .enum([
      "any",
      "college_student",
      "graduate",
      "postgraduate",
      "bed_trained",
      "ded_deled",
      "med",
      "subject_specialist",
      "working_professional",
      "other_qualification",
    ])
    .default("any"),
  qualificationIds: z.array(z.string().trim().min(1).max(50)).max(8).optional(),
  responsibilityIds: z.array(z.string().trim().min(1).max(50)).max(12).optional(),
  customInstructions: z.string().trim().max(200).optional(),
});

export const jobLocationV2Schema = z.object({
  countryCode: z.string().trim().length(2).default("IN"),
  city: z.string().trim().max(80).default(""),
  area: z.string().trim().max(100).default(""),
  address: z.string().trim().max(300).default(""),
  landmark: z.string().trim().max(150).default(""),
  postalCode: z.string().trim().max(12).default(""),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  hideExactAddressPublicly: z.boolean().default(true),
});

export const answerValueSchema = z.union([
  z.string().trim().max(120),
  z.array(z.string().trim().max(80)).max(25),
  z.boolean(),
  z.number(),
]);

export const jobDraftV2Schema = z.object({
  schemaVersion: z.literal(2),
  catalogueVersion: z.number().int().positive(),
  language: supportedLanguageSchema.default("en"),
  categoryId: mainCategoryIdSchema,
  subcategoryId: subcategoryIdSchema,
  customRoleLabel: z.string().trim().max(60).optional(),
  teachingMode: teachingModeSchema.default("home_visit"),
  teachingModeSelected: z.boolean().optional(),
  hybridOfflineMode: z.enum(["home_visit", "tutor_location"]).optional(),
  travelRadiusKm: z.number().int().min(1).max(50).nullable().optional(),
  assignmentTeachingOverrides: z
    .record(
      z.string().trim().min(1).max(40),
      z.object({
        teachingMode: teachingModeSchema,
        hybridOfflineMode: z.enum(["home_visit", "tutor_location"]).optional(),
        travelRadiusKm: z.number().int().min(1).max(50).nullable().optional(),
        area: z.string().trim().max(100).optional(),
        city: z.string().trim().max(80).optional(),
        latitude: z.number().min(-90).max(90).optional(),
        longitude: z.number().min(-180).max(180).optional(),
      }),
    )
    .optional(),
  assignmentScheduleOverrides: z
    .record(
      z.string().trim().min(1).max(40),
      z.object({
        daysOfWeek: z.array(dayOfWeekSchema).max(7).optional(),
        daysMode: z.enum(["fixed", "flexible", "single_session"]).optional(),
        timingMode: z.enum(["exact", "time_slot", "flexible"]).optional(),
        timeSlots: z.array(timeSlotSchema).max(6).optional(),
        startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
        durationMinutes: z.number().int().min(15).max(360).nullable().optional(),
      }),
    )
    .optional(),
  requirementGroups: z.array(requirementGroupSchema).min(1).max(10),
  answers: z.record(z.string().trim().min(1).max(60), answerValueSchema).default({}),
  tutorArrangement: tutorArrangementSchema,
  location: jobLocationV2Schema,
  schedule: classScheduleSchema,
  compensation: compensationSchema,
  compensationSelected: z.boolean().optional(),
  compensationBenefits: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  demo: demoArrangementSchema,
  demoSelected: z.boolean().optional(),
  assignmentDemoOverrides: z
    .record(
      z.string().trim().min(1).max(40),
      z.object({
        requirement: z.enum(["none", "required", "optional"]),
        feeMode: z.enum(["free", "paid", "discuss"]).optional(),
        feePaise: z.number().int().min(0).max(500000).optional(),
        durationMinutes: z.number().int().min(15).max(180).nullable().optional(),
        mode: z
          .enum(["same_as_job", "online", "home_visit", "tutor_location"])
          .optional(),
      }),
    )
    .optional(),
  preferences: tutorPreferencesSchema,
  extras: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  customTitle: z.string().trim().max(100).optional(),
  additionalNotes: z.string().trim().max(500).optional(),
  submissionKey: z.string().trim().min(8).max(80).optional(),
  repostedFromJobId: z.string().trim().min(1).max(100).optional(),
  isLegacyV1: z.boolean().optional(),
});

export const applyJobV2Schema = z.object({
  message: z.string().trim().max(500).optional(),
  assignmentIds: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  acknowledgedDemoTerms: z.boolean().optional(),
  proposedStartDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const demoActionSchema = z.object({
  interactionId: z.string().trim().min(1).max(100),
  action: z.enum(["schedule", "complete", "cancel", "no_show", "dispute_fee"]),
  scheduledAt: z.number().int().positive().optional(),
  notes: z.string().trim().max(300).optional(),
});

export const reportJobV2Schema = z.object({
  reason: z.enum([
    "spam_or_fake",
    "inappropriate_content",
    "wrong_category",
    "unpaid_demo_abuse",
    "unsafe_home_visit",
    "contact_harassment",
    "other",
  ]),
  details: z.string().trim().max(400).optional(),
});

export const closeJobV2Schema = z.object({
  reason: z.enum(["filled", "no_longer_needed", "paused", "other"]).default("no_longer_needed"),
});

export type SupportedLanguageInput = z.infer<typeof supportedLanguageSchema>;
export type TeachingMode = z.infer<typeof teachingModeSchema>;
export type CompensationUnit = z.infer<typeof compensationUnitSchema>;
export type CompensationAllocation = z.infer<typeof compensationAllocationSchema>;
export type PayoutFrequency = z.infer<typeof payoutFrequencySchema>;
export type CompensationSpec = z.infer<typeof compensationSchema>;
export type RequirementGroup = z.infer<typeof requirementGroupSchema>;
export type TutorArrangementType = z.infer<typeof tutorArrangementTypeSchema>;
export type JobAssignmentInput = z.infer<typeof jobAssignmentSchema>;
export type TutorArrangement = z.infer<typeof tutorArrangementSchema>;
export type DayOfWeek = z.infer<typeof dayOfWeekSchema>;
export type TimeSlot = z.infer<typeof timeSlotSchema>;
export type ClassSchedule = z.infer<typeof classScheduleSchema>;
export type DemoArrangement = z.infer<typeof demoArrangementSchema>;
export type TutorPreferences = z.infer<typeof tutorPreferencesSchema>;
export type JobLocationV2 = z.infer<typeof jobLocationV2Schema>;
export type AnswerValue = z.infer<typeof answerValueSchema>;
export type JobDraftV2 = z.infer<typeof jobDraftV2Schema>;
export type ApplyJobV2Input = z.infer<typeof applyJobV2Schema>;
export type DemoActionInput = z.infer<typeof demoActionSchema>;
export type ReportJobV2Input = z.infer<typeof reportJobV2Schema>;
export type CloseJobV2Input = z.infer<typeof closeJobV2Schema>;
