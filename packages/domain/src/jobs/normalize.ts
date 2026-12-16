import { resolveParentCategoryId } from "./catalogue/categories";
import {
  SCHOOL_BOARDS,
  SCHOOL_CLASSES,
  SCHOOL_STREAMS,
  SCHOOL_SUBJECTS,
  SENIOR_SECONDARY_CLASS_IDS,
  filterSchoolSubjectsForContext,
} from "./catalogue/subjects";
import {
  filterCollegeBranchesForCourse,
  filterCollegeSubjectsForCourse,
} from "./catalogue/courses";
import { filterExamSubjectsForExam } from "./catalogue/exams";
import type { SubcategoryId, SupportedLanguage } from "./catalogue/types";
import { JOB_CATALOGUE_VERSION, JOB_V2_SCHEMA_VERSION } from "./catalogue/version";
import { createDefaultRequirementGroup, getDefaultStartsAtTimestamp } from "./defaults";
import type {
  CompensationSpec,
  JobAssignmentInput,
  JobDraftV2,
  RequirementGroup,
} from "./schemas/jobV2";

function dedupeStrings(values: readonly string[] | undefined): string[] {
  if (!values) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function computeAsiaKolkataUnixSeconds(dateIso: string, timeHhMm: string): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeHhMm);
  if (!dateMatch || !timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  // Asia/Kolkata is fixed UTC+05:30 with no DST
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0) - 330 * 60_000;
  if (!Number.isFinite(utcMs)) return null;
  return Math.floor(utcMs / 1000);
}

export function pruneIncompatibleGroupFields(
  subcategoryId: SubcategoryId,
  group: RequirementGroup,
  index: number,
): RequirementGroup {
  const id = group.id.trim() || `group-${index + 1}`;
  const studentCount = Math.min(20, Math.max(1, Math.round(group.studentCount || 1)));
  const subjectIds = dedupeStrings(group.subjectIds);
  const topicIds = dedupeStrings(group.topicIds);
  const notes = group.notes?.trim() ? group.notes.trim().slice(0, 300) : undefined;
  const label = group.label?.trim() ? group.label.trim().slice(0, 60) : undefined;

  if (subcategoryId === "school-tuition") {
    const rawClassIds = dedupeStrings(
      group.classIds && group.classIds.length > 0
        ? group.classIds
        : group.classId
          ? [group.classId]
          : [],
    );
    const classId = rawClassIds[0] || undefined;
    const isSenior = rawClassIds.some((cid) => SENIOR_SECONDARY_CLASS_IDS.has(cid));
    const streamId = isSenior ? group.streamId?.trim() || undefined : undefined;
    const boardId = group.boardId?.trim() || undefined;
    const boardState = boardId === "state-board" ? group.boardState?.trim() || undefined : undefined;
    const customBoardName =
      boardId === "other" && group.customBoardName?.trim()
        ? group.customBoardName.trim().slice(0, 60)
        : undefined;

    const wantsAllSubjects = Boolean(group.allSubjects) || subjectIds.includes("all-subjects");
    const validSubjectSet = new Set(
      filterSchoolSubjectsForContext(rawClassIds, streamId).map((s) => s.id),
    );
    const filteredSubjects = wantsAllSubjects
      ? []
      : rawClassIds.length > 0
        ? subjectIds.filter((s) => s !== "all-subjects" && validSubjectSet.has(s))
        : subjectIds.filter((s) => s !== "all-subjects");
    const customSubjects =
      !wantsAllSubjects && filteredSubjects.includes("other-subject")
        ? dedupeStrings(group.customSubjects).map((s) => s.slice(0, 60)).slice(0, 10)
        : [];

    return {
      id,
      label,
      studentCount,
      classId,
      classIds: rawClassIds,
      boardId,
      boardState,
      customBoardName,
      streamId,
      allSubjects: wantsAllSubjects,
      topicIds: [],
      subjectIds: filteredSubjects,
      customSubjects,
      levelId: group.levelId?.trim() || "regular",
      mediumId: group.mediumId?.trim() || "english",
      notes,
    };
  }

  if (subcategoryId === "college-tuition") {
    const courseId = group.courseId?.trim() || undefined;
    const validBranches = new Set(filterCollegeBranchesForCourse(courseId).map((b) => b.id));
    const validSubjects = new Set(filterCollegeSubjectsForCourse(courseId).map((s) => s.id));
    const branchId = group.branchId && validBranches.has(group.branchId) ? group.branchId : undefined;
    return {
      id,
      label,
      studentCount,
      courseId,
      branchId,
      yearSemesterId: group.yearSemesterId?.trim() || undefined,
      purposeId: group.purposeId?.trim() || "regular-semester",
      topicIds: [],
      subjectIds: courseId ? subjectIds.filter((s) => validSubjects.has(s)) : subjectIds,
      mediumId: group.mediumId?.trim() || undefined,
      notes,
    };
  }

  if (subcategoryId === "competitive-exams") {
    const examId = group.examId?.trim() || undefined;
    const validExamSubjects = new Set(filterExamSubjectsForExam(examId).map((s) => s.id));
    return {
      id,
      label,
      studentCount,
      examId,
      examScopeId: group.examScopeId?.trim() || "full-syllabus",
      topicIds: [],
      subjectIds: examId ? subjectIds.filter((s) => validExamSubjects.has(s)) : subjectIds,
      notes,
    };
  }

  return {
    id,
    label,
    studentCount,
    topicIds,
    subjectIds: [],
    notes,
  };
}

function normalizeCompensation(comp: CompensationSpec): CompensationSpec {
  switch (comp.type) {
    case "fixed":
      return {
        ...comp,
        amountPaise: Math.min(100000000, Math.max(1000, Math.round(comp.amountPaise))),
      };
    case "range": {
      const a = Math.min(100000000, Math.max(1000, Math.round(comp.minPaise)));
      const b = Math.min(100000000, Math.max(1000, Math.round(comp.maxPaise)));
      return {
        ...comp,
        minPaise: Math.min(a, b),
        maxPaise: Math.max(a, b),
      };
    }
    case "negotiable":
    case "after_demo": {
      const gMin =
        typeof comp.guidelineMinPaise === "number"
          ? Math.min(100000000, Math.max(1000, Math.round(comp.guidelineMinPaise)))
          : undefined;
      const gMax =
        typeof comp.guidelineMaxPaise === "number"
          ? Math.min(100000000, Math.max(1000, Math.round(comp.guidelineMaxPaise)))
          : undefined;
      return {
        ...comp,
        guidelineMinPaise: gMin !== undefined && gMax !== undefined ? Math.min(gMin, gMax) : gMin,
        guidelineMaxPaise: gMin !== undefined && gMax !== undefined ? Math.max(gMin, gMax) : gMax,
      };
    }
  }
}

export function pruneSchoolGroupWithNotices(
  prevGroup: RequirementGroup,
  patch: Partial<RequirementGroup>,
  index: number,
  lang: SupportedLanguage = "en",
): { group: RequirementGroup; notices: string[] } {
  const merged: RequirementGroup = { ...prevGroup, ...patch };
  const nextGroup = pruneIncompatibleGroupFields("school-tuition", merged, index);
  const notices: string[] = [];

  if (prevGroup.streamId && !nextGroup.streamId) {
    notices.push(
      lang === "te"
        ? "11/12వ తరగతి లేనందున స్ట్రీమ్ ఎంపిక తొలగించబడింది."
        : lang === "hi"
          ? "कक्षा 11/12 न होने के कारण स्ट्रीम चयन हटा दिया गया।"
          : "Removed stream selection because Class 11 or 12 is not selected.",
    );
  }

  const prevSubjects = prevGroup.subjectIds || [];
  const nextSet = new Set(nextGroup.subjectIds || []);
  const droppedSubjects = prevSubjects.filter((id) => id !== "all-subjects" && !nextSet.has(id));
  if (!nextGroup.allSubjects && droppedSubjects.length > 0 && !patch.subjectIds && !patch.allSubjects) {
    const names = droppedSubjects
      .map((id) => {
        const opt = SCHOOL_SUBJECTS.find((s) => s.id === id);
        return opt ? opt.label[lang] || opt.label.en : id;
      })
      .join(", ");
    notices.push(
      lang === "te"
        ? `ఎంచుకున్న తరగతి/స్ట్రీమ్‌కు వర్తించని సబ్జెక్టులు తొలగించబడ్డాయి: ${names}`
        : lang === "hi"
          ? `चयनित कक्षा/स्ट्रीम के लिए अनुपयुक्त विषय हटा दिए गए: ${names}`
          : `Removed subjects not applicable to the updated class or stream: ${names}`,
    );
  }

  // Also ensure unused lookup imports are referenced or kept clean
  void SCHOOL_CLASSES;
  void SCHOOL_BOARDS;
  void SCHOOL_STREAMS;

  return { group: nextGroup, notices };
}

export function normalizeAssignments(
  draft: Pick<JobDraftV2, "tutorArrangement" | "requirementGroups">,
): JobDraftV2["tutorArrangement"] {
  const allGroupIds = draft.requirementGroups.map((g) => g.id);
  const allSubjectIds = dedupeStrings(
    draft.requirementGroups.flatMap((g) => [...g.subjectIds, ...g.topicIds]),
  );

  if (
    draft.tutorArrangement.arrangementType === "single_tutor" ||
    draft.tutorArrangement.arrangementType === "either"
  ) {
    const existingFirst = draft.tutorArrangement.assignments[0];
    return {
      arrangementType: draft.tutorArrangement.arrangementType,
      totalTutorsNeeded: 1,
      assignments: [
        {
          id: existingFirst?.id || "assign-1",
          title: existingFirst?.title?.trim() || "Primary Tutor",
          subjectIds: allSubjectIds,
          groupIds: allGroupIds,
          requiredTutors: 1,
        },
      ],
    };
  }

  const sanitized: JobAssignmentInput[] = draft.tutorArrangement.assignments
    .filter((a) => Boolean(a.title.trim()))
    .slice(0, 20)
    .map((a, idx) => ({
      id: a.id.trim() || `assign-${idx + 1}`,
      title: a.title.trim().slice(0, 100),
      subjectIds: dedupeStrings(a.subjectIds),
      groupIds:
        dedupeStrings(a.groupIds).length > 0 ? dedupeStrings(a.groupIds) : allGroupIds,
      requiredTutors: Math.min(20, Math.max(1, Math.round(a.requiredTutors || 1))),
      compensationOverride: a.compensationOverride
        ? normalizeCompensation(a.compensationOverride)
        : undefined,
    }));

  if (sanitized.length === 0) {
    sanitized.push({
      id: "assign-1",
      title: "Tutor 1",
      subjectIds: allSubjectIds,
      groupIds: allGroupIds,
      requiredTutors: 1,
    });
  }

  const totalTutorsNeeded = Math.min(
    100,
    sanitized.reduce((sum, a) => sum + a.requiredTutors, 0),
  );

  return {
    arrangementType: draft.tutorArrangement.arrangementType,
    totalTutorsNeeded,
    assignments: sanitized,
  };
}

export function normalizeJobDraftV2(raw: JobDraftV2, nowMs = Date.now()): JobDraftV2 {
  const categoryId = resolveParentCategoryId(raw.subcategoryId);

  const rawGroups =
    raw.requirementGroups.length > 0
      ? raw.requirementGroups
      : [createDefaultRequirementGroup(raw.subcategoryId, 0)];

  const requirementGroups = rawGroups
    .slice(0, 10)
    .map((g, idx) => pruneIncompatibleGroupFields(raw.subcategoryId, g, idx));

  const customRoleLabel =
    raw.subcategoryId === "other-role" && raw.customRoleLabel?.trim()
      ? raw.customRoleLabel.trim().slice(0, 60)
      : undefined;

  const schedule = { ...raw.schedule };
  if (schedule.startPolicy === "specific_date" && schedule.startDateIso) {
    const computed = computeAsiaKolkataUnixSeconds(schedule.startDateIso, schedule.startTime);
    if (computed && computed > 0) {
      schedule.startsAt = computed;
    }
  } else if (!Number.isFinite(schedule.startsAt) || schedule.startsAt <= 0) {
    schedule.startsAt = getDefaultStartsAtTimestamp(nowMs);
  }
  schedule.daysOfWeek = dedupeStrings(schedule.daysOfWeek) as JobDraftV2["schedule"]["daysOfWeek"];
  schedule.timeSlots = dedupeStrings(schedule.timeSlots) as JobDraftV2["schedule"]["timeSlots"];
  schedule.sessionsPerWeek = Math.min(7, Math.max(1, Math.round(schedule.sessionsPerWeek || 1)));
  if (schedule.durationMinutes !== undefined && schedule.durationMinutes !== null) {
    schedule.durationMinutes = Math.min(360, Math.max(15, Math.round(schedule.durationMinutes)));
    schedule.hoursPerSession = Number((schedule.durationMinutes / 60).toFixed(2));
  } else {
    schedule.hoursPerSession = Math.min(12, Math.max(0.5, schedule.hoursPerSession || 1));
  }
  if (schedule.timingMode === "exact" && schedule.startTime && schedule.durationMinutes) {
    const [hh, mm] = schedule.startTime.split(":").map(Number);
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      const totalMins = (hh! * 60 + mm! + schedule.durationMinutes) % 1440;
      const endH = String(Math.floor(totalMins / 60)).padStart(2, "0");
      const endM = String(totalMins % 60).padStart(2, "0");
      schedule.endTime = `${endH}:${endM}`;
    }
  }
  if (schedule.durationType === "one_time") {
    schedule.daysMode = "single_session";
    schedule.daysOfWeek = [];
  }

  if (schedule.durationType === "one_time" && (!schedule.endsAt || schedule.endsAt <= schedule.startsAt)) {
    schedule.endsAt = schedule.startsAt + Math.round(schedule.hoursPerSession * 3600);
  }
  if (schedule.endsAt !== null && schedule.endsAt <= schedule.startsAt) {
    schedule.endsAt = null;
  }

  const demo = { ...raw.demo };
  if (demo.requirement === "none") {
    demo.offered = false;
  } else if (demo.requirement === "required" || demo.requirement === "optional") {
    demo.offered = true;
  }
  if (!demo.offered) {
    demo.requirement = "none";
    demo.feeMode = "free";
    demo.feePaise = 0;
    demo.conditions = [];
    demo.preferredDateIso = undefined;
    demo.startTime = undefined;
  } else if (demo.feeMode === "free" || demo.feeMode === "discuss") {
    demo.feePaise = 0;
  } else {
    demo.feePaise = Math.min(500000, Math.max(0, Math.round(demo.feePaise || 0)));
  }
  demo.count = Math.min(5, Math.max(1, Math.round(demo.count || 1)));
  demo.durationMinutes = Math.min(180, Math.max(15, Math.round(demo.durationMinutes || 45)));
  demo.conditions = dedupeStrings(demo.conditions);

  const location = {
    ...raw.location,
    countryCode: (raw.location.countryCode || "IN").toUpperCase().slice(0, 2),
    city: raw.location.city.trim(),
    area: raw.location.area.trim(),
    address: raw.location.address.trim(),
    landmark: raw.location.landmark.trim(),
    postalCode: raw.location.postalCode.trim(),
    hideExactAddressPublicly: raw.location.hideExactAddressPublicly ?? true,
  };

  const tutorArrangement = normalizeAssignments({
    tutorArrangement: raw.tutorArrangement,
    requirementGroups,
  });

  const hybridOfflineMode =
    raw.teachingMode === "hybrid" ? raw.hybridOfflineMode ?? "home_visit" : undefined;
  const needsTravelRadius =
    raw.teachingMode === "tutor_location" ||
    raw.teachingMode === "flexible" ||
    (raw.teachingMode === "hybrid" && hybridOfflineMode === "tutor_location");
  const travelRadiusKm = needsTravelRadius ? (raw.travelRadiusKm ?? null) : undefined;

  return {
    ...raw,
    schemaVersion: JOB_V2_SCHEMA_VERSION,
    catalogueVersion: JOB_CATALOGUE_VERSION,
    categoryId,
    customRoleLabel,
    hybridOfflineMode,
    travelRadiusKm,
    requirementGroups,
    tutorArrangement,
    location,
    schedule,
    compensation: normalizeCompensation(raw.compensation),
    demo,
    preferences: {
      ...raw.preferences,
      preferredLanguages: dedupeStrings(raw.preferences.preferredLanguages),
      languageMatchMode:
        dedupeStrings(raw.preferences.preferredLanguages).length > 1
          ? raw.preferences.languageMatchMode ?? "any"
          : "any",
      customExperienceYears:
        raw.preferences.experienceLevel === "custom"
          ? raw.preferences.customExperienceYears
          : undefined,
      qualificationIds: dedupeStrings(raw.preferences.qualificationIds),
      responsibilityIds: dedupeStrings(raw.preferences.responsibilityIds),
      customInstructions: raw.preferences.customInstructions?.trim()
        ? raw.preferences.customInstructions.trim().slice(0, 200)
        : undefined,
    },
    extras: dedupeStrings(raw.extras),
    customTitle: raw.customTitle?.trim() ? raw.customTitle.trim().slice(0, 100) : undefined,
    additionalNotes: raw.additionalNotes?.trim() ? raw.additionalNotes.trim().slice(0, 500) : undefined,
  };
}

export function switchJobDraftCategory(
  current: JobDraftV2,
  nextSubcategoryId: SubcategoryId,
  nowMs = Date.now(),
): JobDraftV2 {
  if (current.subcategoryId === nextSubcategoryId) {
    return current;
  }

  // Retain user-compatible choices across categories: teachingMode, location, schedule, preferences, demo, extras
  const nextGroup = createDefaultRequirementGroup(nextSubcategoryId, 0);
  // Preserve studentCount & medium from first group when applicable
  const firstGroup = current.requirementGroups[0];
  if (firstGroup) {
    nextGroup.studentCount = firstGroup.studentCount;
    if (nextSubcategoryId === "school-tuition" || nextSubcategoryId === "college-tuition") {
      nextGroup.mediumId = firstGroup.mediumId ?? nextGroup.mediumId;
    }
  }

  const nextAnswers: JobDraftV2["answers"] = {};
  if (nextSubcategoryId === "computer-it-courses") {
    nextAnswers.learnerType = "college-student";
    nextAnswers.learningGoal = "scratch-basics";
    nextAnswers.laptopAvailability = "learner-has-system";
  } else if (nextSubcategoryId === "vocational-skills") {
    nextAnswers.vocationalGoal = "self-employment";
    nextAnswers.toolsAvailability = "discuss-tools";
  } else if (nextSubcategoryId === "languages-creative") {
    nextAnswers.learnerAgeGroup = "kids-4-10";
    nextAnswers.skillLevel = "beginner";
    nextAnswers.creativePurpose = "hobby-interest";
  }

  return normalizeJobDraftV2(
    {
      ...current,
      categoryId: resolveParentCategoryId(nextSubcategoryId),
      subcategoryId: nextSubcategoryId,
      customRoleLabel: undefined,
      customTitle: undefined,
      requirementGroups: [nextGroup],
      answers: nextAnswers,
      tutorArrangement: {
        arrangementType: "single_tutor",
        totalTutorsNeeded: 1,
        assignments: [
          {
            id: "assign-1",
            title: "Primary Tutor",
            subjectIds: [],
            groupIds: [nextGroup.id],
            requiredTutors: 1,
          },
        ],
      },
    },
    nowMs,
  );
}
