export type SupportedLanguage = "en" | "te" | "hi";

export type LocalizedText = {
  en: string;
  te: string;
  hi: string;
};

export type MainCategoryId = "tuition" | "education-training" | "other";

export type SubcategoryId =
  | "school-tuition"
  | "college-tuition"
  | "competitive-exams"
  | "computer-it-courses"
  | "vocational-skills"
  | "languages-creative"
  | "other-role";

export type IconKey =
  | "school"
  | "college"
  | "exams"
  | "computer"
  | "skills"
  | "creative"
  | "otherWork"
  | "home"
  | "online"
  | "location"
  | "time"
  | "schedule"
  | "budget"
  | "people"
  | "language"
  | "safety"
  | "selected";

export type CategoryDefinition = {
  id: MainCategoryId;
  kind: "job";
  name: LocalizedText;
  description: LocalizedText;
  icon: IconKey;
  sortOrder: number;
  aliases: string[];
};

export type SubcategoryDefinition = {
  id: SubcategoryId;
  parentId: MainCategoryId;
  name: LocalizedText;
  subtitle: LocalizedText;
  icon: IconKey;
  sortOrder: number;
  isActive: boolean;
  requirementSchemaId: string;
  aliases: string[];
  tags: string[];
  legacyRoleIds: string[];
  searchableKeywords: string[];
};

export type CatalogueOption = {
  id: string;
  group?: string;
  label: LocalizedText;
  shortLabel?: LocalizedText;
  subtitle?: LocalizedText;
  aliases: string[];
  applicableTo?: string[];
  sortOrder: number;
  isActive?: boolean;
  meta?: Record<string, string | number | boolean>;
};

export type QuestionSection =
  | "context"
  | "learners"
  | "tutors"
  | "mode"
  | "extras";

export type QuestionType =
  | "single_select"
  | "multi_select"
  | "toggle"
  | "stepper"
  | "searchable_select"
  | "short_text";

export type ConditionPredicate =
  | { kind: "equals"; field: string; value: string | boolean | number }
  | { kind: "not_equals"; field: string; value: string | boolean | number }
  | { kind: "in"; field: string; values: readonly (string | boolean | number)[] }
  | { kind: "includes_any"; field: string; values: readonly string[] }
  | { kind: "not_empty"; field: string }
  | { kind: "all"; conditions: readonly ConditionPredicate[] }
  | { kind: "any"; conditions: readonly ConditionPredicate[] };

export type OptionListKey =
  | "schoolClasses"
  | "schoolBoards"
  | "schoolBoardStates"
  | "schoolStreams"
  | "schoolSubjects"
  | "learnerLevels"
  | "instructionMediums"
  | "collegeCourses"
  | "collegeBranches"
  | "collegeYears"
  | "collegePurposes"
  | "collegeSubjects"
  | "competitiveExams"
  | "competitiveExamScopes"
  | "competitiveExamSubjects"
  | "computerTopics"
  | "computerLearnerTypes"
  | "computerGoals"
  | "computerLaptopOptions"
  | "vocationalSkills"
  | "vocationalGoals"
  | "vocationalToolOptions"
  | "languagesCreativeTopics"
  | "languagesCreativeAgeGroups"
  | "languagesCreativeLevels"
  | "languagesCreativePurposes"
  | "otherWorkNatures"
  | "preferredLanguages"
  | "tutorGenders"
  | "tutorExperienceLevels"
  | "tutorQualifications"
  | "tutorResponsibilities"
  | "teachingModes"
  | "travelDistances"
  | "requirementExtras"
  | "demoConditions";

export type QuestionDefinition = {
  id: string;
  section: QuestionSection;
  type: QuestionType;
  label: LocalizedText;
  helperText?: LocalizedText;
  required: boolean;
  optionSource?: OptionListKey;
  options?: CatalogueOption[];
  filterByField?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  defaultValue?: string | string[] | boolean | number;
  visibleWhen?: ConditionPredicate;
  requiredWhen?: ConditionPredicate;
  allowSearch?: boolean;
};

export type AuthoritativeCatalogue = {
  catalogueVersion: number;
  schemaVersion: number;
  updatedAtIso: string;
  categories: CategoryDefinition[];
  subcategories: SubcategoryDefinition[];
  optionLists: Record<OptionListKey, CatalogueOption[]>;
  questionsBySubcategory: Record<SubcategoryId, QuestionDefinition[]>;
};

export type SubcategorySearchMatch = {
  subcategory: SubcategoryDefinition;
  score: number;
  matchedTerm?: string;
};
