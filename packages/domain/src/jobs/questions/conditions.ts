import type {
  CatalogueOption,
  ConditionPredicate,
  QuestionDefinition,
  SubcategoryId,
} from "../catalogue/types";
import { OPTION_LISTS, QUESTIONS_BY_SUBCATEGORY } from "../catalogue/index";
import { filterSchoolSubjectsForContext, SENIOR_SECONDARY_CLASS_IDS } from "../catalogue/subjects";
import {
  filterCollegeBranchesForCourse,
  filterCollegeSubjectsForCourse,
} from "../catalogue/courses";
import { filterExamSubjectsForExam } from "../catalogue/exams";
import type { AnswerValue, RequirementGroup } from "../schemas/jobV2";

export function evaluateCondition(
  predicate: ConditionPredicate | undefined,
  context: Record<string, unknown>,
): boolean {
  if (!predicate) return true;
  switch (predicate.kind) {
    case "equals":
      return context[predicate.field] === predicate.value;
    case "not_equals":
      return context[predicate.field] !== predicate.value;
    case "in":
      return predicate.values.includes(context[predicate.field] as string | boolean | number);
    case "includes_any": {
      const val = context[predicate.field];
      if (!Array.isArray(val)) return false;
      return predicate.values.some((candidate) => val.includes(candidate));
    }
    case "not_empty": {
      const val = context[predicate.field];
      if (Array.isArray(val)) return val.length > 0;
      if (typeof val === "string") return val.trim().length > 0;
      return val !== undefined && val !== null;
    }
    case "all":
      return predicate.conditions.every((c) => evaluateCondition(c, context));
    case "any":
      return predicate.conditions.some((c) => evaluateCondition(c, context));
  }
}

export function getVisibleQuestionsForSubcategory(
  subcategoryId: SubcategoryId,
  answers: Record<string, AnswerValue>,
): QuestionDefinition[] {
  const list = QUESTIONS_BY_SUBCATEGORY[subcategoryId] ?? [];
  return list.filter((q) => evaluateCondition(q.visibleWhen, answers));
}

export function getQuestionOptions(
  question: QuestionDefinition,
  answers: Record<string, AnswerValue>,
): CatalogueOption[] {
  const baseOptions = question.options
    ? question.options
    : question.optionSource
      ? OPTION_LISTS[question.optionSource]
      : [];

  if (!question.filterByField) return baseOptions;
  const filterValue = answers[question.filterByField];
  if (typeof filterValue !== "string" || !filterValue) return baseOptions;
  const filtered = baseOptions.filter(
    (opt) => !opt.applicableTo || opt.applicableTo.includes(filterValue),
  );
  return filtered.length > 0 ? filtered : baseOptions;
}

export function getFilteredOptionsForGroup(
  subcategoryId: SubcategoryId,
  group: RequirementGroup,
): {
  branches: CatalogueOption[];
  subjects: CatalogueOption[];
  showStream: boolean;
  showBoardState: boolean;
} {
  if (subcategoryId === "school-tuition") {
    const classIds =
      group.classIds && group.classIds.length > 0
        ? group.classIds
        : group.classId
          ? [group.classId]
          : [];
    return {
      branches: [],
      subjects: filterSchoolSubjectsForContext(classIds, group.streamId),
      showStream: classIds.some((id) => SENIOR_SECONDARY_CLASS_IDS.has(id)),
      showBoardState: false,
    };
  }
  if (subcategoryId === "college-tuition") {
    return {
      branches: filterCollegeBranchesForCourse(group.courseId),
      subjects: filterCollegeSubjectsForCourse(group.courseId),
      showStream: false,
      showBoardState: false,
    };
  }
  if (subcategoryId === "competitive-exams") {
    return {
      branches: [],
      subjects: filterExamSubjectsForExam(group.examId),
      showStream: false,
      showBoardState: false,
    };
  }
  return {
    branches: [],
    subjects: [],
    showStream: false,
    showBoardState: false,
  };
}
