import type { JobDraftV2 } from "@bulao/domain";

export type RevisionDiffResult = {
  changedSections: string[];
  isMaterial: boolean;
};

function stableJson(value: unknown): string {
  return JSON.stringify(value ?? null);
}

const MATERIAL_SECTIONS = new Set([
  "category",
  "requirements",
  "assignments",
  "teachingMode",
  "location",
  "schedule",
  "compensation",
  "demo",
]);

export function diffJobRevisions(prev: JobDraftV2, next: JobDraftV2): RevisionDiffResult {
  const changedSections: string[] = [];

  if (prev.subcategoryId !== next.subcategoryId || prev.categoryId !== next.categoryId) {
    changedSections.push("category");
  }
  if (
    stableJson(prev.requirementGroups) !== stableJson(next.requirementGroups) ||
    stableJson(prev.answers) !== stableJson(next.answers)
  ) {
    changedSections.push("requirements");
  }
  if (stableJson(prev.tutorArrangement) !== stableJson(next.tutorArrangement)) {
    changedSections.push("assignments");
  }
  if (prev.teachingMode !== next.teachingMode) {
    changedSections.push("teachingMode");
  }
  if (
    prev.location.area !== next.location.area ||
    prev.location.city !== next.location.city ||
    prev.location.latitude !== next.location.latitude ||
    prev.location.longitude !== next.location.longitude
  ) {
    changedSections.push("location");
  }
  if (stableJson(prev.schedule) !== stableJson(next.schedule)) {
    changedSections.push("schedule");
  }
  if (stableJson(prev.compensation) !== stableJson(next.compensation)) {
    changedSections.push("compensation");
  }
  if (stableJson(prev.demo) !== stableJson(next.demo)) {
    changedSections.push("demo");
  }
  if (
    stableJson(prev.preferences) !== stableJson(next.preferences) ||
    stableJson(prev.extras) !== stableJson(next.extras) ||
    (prev.additionalNotes ?? "") !== (next.additionalNotes ?? "") ||
    (prev.customTitle ?? "") !== (next.customTitle ?? "")
  ) {
    changedSections.push("preferences");
  }

  const isMaterial = changedSections.some((section) => MATERIAL_SECTIONS.has(section));
  return { changedSections, isMaterial };
}
