import type { LocalizedText, SupportedLanguage } from "./catalogue/types";
import { SUBCATEGORY_BY_ID } from "./catalogue/categories";
import { SENIOR_SECONDARY_CLASS_IDS } from "./catalogue/subjects";
import { moderateJobFields, type ModerationReport } from "./moderation";
import { jobDraftV2Schema, type JobDraftV2 } from "./schemas/jobV2";

export type ValidationIssue = {
  code: string;
  path: string;
  stage: 1 | 2 | 3;
  message: string;
};

export type JobValidationResult = {
  valid: boolean;
  issues: ValidationIssue[];
  moderation: ModerationReport;
};

const VALIDATION_MESSAGES: Record<string, LocalizedText> = {
  INVALID_CATEGORY: {
    en: "Please choose a category first.",
    te: "దయచేసి ముందుగా ఒక వర్గాన్ని ఎంచుకోండి.",
    hi: "कृपया पहले एक श्रेणी चुनें।",
  },
  SCHOOL_CLASS_REQUIRED: {
    en: "Select at least one class for each student group.",
    te: "ప్రతి విద్యార్థి గ్రూప్‌కు కనీసం ఒక తరగతిని ఎంచుకోండి.",
    hi: "प्रत्येक छात्र समूह के लिए कम से कम एक कक्षा चुनें।",
  },
  SCHOOL_BOARD_REQUIRED: {
    en: "Select a school syllabus/board or choose 'Not sure'.",
    te: "స్కూల్ సిలబస్ / బోర్డును ఎంచుకోండి లేదా 'తెలియదు' ఎంచుకోండి.",
    hi: "स्कूल बोर्ड चुनें या 'पता नहीं' चुनें।",
  },
  SCHOOL_CUSTOM_BOARD_REQUIRED: {
    en: "Enter the board or syllabus name.",
    te: "దయచేసి బోర్డు పేరు నమోదు చేయండి.",
    hi: "कृपया बोर्ड का नाम दर्ज करें।",
  },
  SCHOOL_STREAM_REQUIRED: {
    en: "Select the stream for Class 11 or Class 12.",
    te: "11వ లేదా 12వ తరగతికి స్ట్రీమ్‌ను ఎంచుకోండి.",
    hi: "कक्षा 11 या 12 के लिए स्ट्रीम चुनें।",
  },
  SCHOOL_SUBJECT_REQUIRED: {
    en: "Choose 'All subjects' or at least one subject.",
    te: "'అన్ని సబ్జెక్టులు' లేదా కనీసం ఒక సబ్జెక్ట్ ఎంచుకోండి.",
    hi: "'सभी विषय' या कम से कम एक विषय चुनें।",
  },
  SCHOOL_CUSTOM_SUBJECT_REQUIRED: {
    en: "Enter the custom subject name.",
    te: "దయచేసి ఇతర సబ్జెక్ట్ పేరును నమోదు చేయండి.",
    hi: "कृपया अन्य विषय का नाम दर्ज करें।",
  },
  COLLEGE_COURSE_REQUIRED: {
    en: "Select the degree or diploma course.",
    te: "డిగ్రీ లేదా డిప్లొమా కోర్సును ఎంచుకోండి.",
    hi: "डिग्री या डिप्लोमा कोर्स चुनें।",
  },
  COLLEGE_SUBJECT_REQUIRED: {
    en: "Choose at least one college subject or study purpose.",
    te: "కనీసం ఒక కాలేజీ సబ్జెక్ట్ ఎంచుకోండి.",
    hi: "कम से कम एक कॉलेज विषय चुनें।",
  },
  EXAM_REQUIRED: {
    en: "Select the competitive exam you are preparing for.",
    te: "మీరు సిద్ధమవుతున్న పోటీ పరీక్షను ఎంచుకోండి.",
    hi: "उस प्रतियोगी परीक्षा को चुनें जिसकी आप तैयारी कर रहे हैं।",
  },
  TOPIC_REQUIRED: {
    en: "Select at least one skill, language or topic.",
    te: "కనీసం ఒక అంశం లేదా నైపుణ్యాన్ని ఎంచుకోండి.",
    hi: "कम से कम एक कौशल, भाषा या विषय चुनें।",
  },
  OTHER_WORK_NATURE_REQUIRED: {
    en: "Choose what type of help you are looking for.",
    te: "మీకు ఎలాంటి సహాయం కావాలో ఎంచుకోండి.",
    hi: "आपको किस प्रकार की सहायता चाहिए, चुनें।",
  },
  CUSTOM_ROLE_NOTES_REQUIRED: {
    en: "Add a short label or note for your custom requirement.",
    te: "మీ ప్రత్యేక అవసరం గురించి చిన్న వివరం రాయండి.",
    hi: "अपनी विशेष आवश्यकता का संक्षिप्त विवरण जोड़ें।",
  },
  INVALID_ASSIGNMENTS: {
    en: "Check tutor slots — every tutor slot must need at least 1 tutor.",
    te: "టీచర్ స్లాట్‌లను తనిఖీ చేయండి — కనీసం 1 టీచర్ అవసరం.",
    hi: "शिक्षक स्लॉट जांचें — प्रत्येक स्लॉट में कम से कम 1 शिक्षक होना चाहिए।",
  },
  LOCATION_AREA_REQUIRED: {
    en: "Choose your locality or city area.",
    te: "దయచేసి మీ ప్రాంతం లేదా నగరాన్ని ఎంచుకోండి.",
    hi: "कृपया अपना क्षेत्र या शहर चुनें।",
  },
  LOCATION_COORDS_REQUIRED: {
    en: "Pin or select a valid location on the map for home visits.",
    te: "ఇంటి వద్ద క్లాసుల కోసం మ్యాప్‌లో సరైన లొకేషన్ ఎంచుకోండి.",
    hi: "घर पर क्लास के लिए मानचित्र पर सही स्थान चुनें।",
  },
  SCHEDULE_DAYS_REQUIRED: {
    en: "Pick at least one preferred day or flexible schedule.",
    te: "కనీసం ఒక రోజు లేదా ఫ్లెక్సిబుల్ సమయం ఎంచుకోండి.",
    hi: "कम से कम एक दिन चुनें।",
  },
  COMPENSATION_INVALID: {
    en: "Enter a valid budget amount (minimum cannot exceed maximum).",
    te: "సరైన బడ్జెట్ మొత్తం నమోదు చేయండి.",
    hi: "सही बजट राशि दर्ज करें (न्यूनतम राशि अधिकतम से अधिक नहीं हो सकती)।",
  },
  DEMO_FEE_REQUIRED: {
    en: "Enter a demo class fee of at least ₹10 or switch to Free Demo.",
    te: "డెమో క్లాస్ ఫీజు కనీసం ₹10 నమోదు చేయండి లేదా ఫ్రీ డెమో ఎంచుకోండి.",
    hi: "डेमो क्लास शुल्क कम से कम ₹10 दर्ज करें या मुफ्त डेमो चुनें।",
  },
  MODERATION_REJECTED: {
    en: "Some text appears unsafe, abusive, or contains restricted scam phrases. Please edit and remove it.",
    te: "కొంత సమాచారం నిబంధనలకు విరుద్ధంగా లేదా అనుచితంగా ఉంది. దయచేసి మార్చండి.",
    hi: "कुछ टेक्स्ट अनुचित या नियमों के विरुद्ध है। कृपया उसे बदलें।",
  },
};

function msg(code: string, lang: SupportedLanguage): string {
  const entry = VALIDATION_MESSAGES[code];
  if (!entry) return code;
  return entry[lang] || entry.en;
}

export function validateJobStage(
  draft: JobDraftV2,
  stage: 1 | 2 | 3,
  lang: SupportedLanguage = draft.language,
  options?: { isEdit?: boolean },
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (stage === 1) {
    if (!SUBCATEGORY_BY_ID.has(draft.subcategoryId)) {
      issues.push({
        code: "INVALID_CATEGORY",
        path: "subcategoryId",
        stage: 1,
        message: msg("INVALID_CATEGORY", lang),
      });
    }
    return issues;
  }

  if (stage === 2) {
    if (draft.subcategoryId === "school-tuition") {
      draft.requirementGroups.forEach((g, idx) => {
        const classIds =
          g.classIds && g.classIds.length > 0
            ? g.classIds
            : g.classId
              ? [g.classId]
              : [];
        if (classIds.length === 0) {
          issues.push({
            code: "SCHOOL_CLASS_REQUIRED",
            path: `requirementGroups.${idx}.classIds`,
            stage: 2,
            message: msg("SCHOOL_CLASS_REQUIRED", lang),
          });
        }
        if (classIds.some((id) => SENIOR_SECONDARY_CLASS_IDS.has(id)) && !g.streamId) {
          issues.push({
            code: "SCHOOL_STREAM_REQUIRED",
            path: `requirementGroups.${idx}.streamId`,
            stage: 2,
            message: msg("SCHOOL_STREAM_REQUIRED", lang),
          });
        }
        if (!g.boardId) {
          issues.push({
            code: "SCHOOL_BOARD_REQUIRED",
            path: `requirementGroups.${idx}.boardId`,
            stage: 2,
            message: msg("SCHOOL_BOARD_REQUIRED", lang),
          });
        } else if (g.boardId === "other" && (!g.customBoardName || g.customBoardName.trim().length < 2)) {
          issues.push({
            code: "SCHOOL_CUSTOM_BOARD_REQUIRED",
            path: `requirementGroups.${idx}.customBoardName`,
            stage: 2,
            message: msg("SCHOOL_CUSTOM_BOARD_REQUIRED", lang),
          });
        }
        const hasAll = Boolean(g.allSubjects) || g.subjectIds.includes("all-subjects");
        if (!hasAll && g.subjectIds.length === 0) {
          issues.push({
            code: "SCHOOL_SUBJECT_REQUIRED",
            path: `requirementGroups.${idx}.subjectIds`,
            stage: 2,
            message: msg("SCHOOL_SUBJECT_REQUIRED", lang),
          });
        } else if (
          !hasAll &&
          g.subjectIds.includes("other-subject") &&
          (!g.customSubjects || g.customSubjects.length === 0)
        ) {
          issues.push({
            code: "SCHOOL_CUSTOM_SUBJECT_REQUIRED",
            path: `requirementGroups.${idx}.customSubjects`,
            stage: 2,
            message: msg("SCHOOL_CUSTOM_SUBJECT_REQUIRED", lang),
          });
        }
      });
    } else if (draft.subcategoryId === "college-tuition") {
      draft.requirementGroups.forEach((g, idx) => {
        if (!g.courseId) {
          issues.push({
            code: "COLLEGE_COURSE_REQUIRED",
            path: `requirementGroups.${idx}.courseId`,
            stage: 2,
            message: msg("COLLEGE_COURSE_REQUIRED", lang),
          });
        }
        if (g.subjectIds.length === 0 && !g.purposeId) {
          issues.push({
            code: "COLLEGE_SUBJECT_REQUIRED",
            path: `requirementGroups.${idx}.subjectIds`,
            stage: 2,
            message: msg("COLLEGE_SUBJECT_REQUIRED", lang),
          });
        }
      });
    } else if (draft.subcategoryId === "competitive-exams") {
      draft.requirementGroups.forEach((g, idx) => {
        if (!g.examId) {
          issues.push({
            code: "EXAM_REQUIRED",
            path: `requirementGroups.${idx}.examId`,
            stage: 2,
            message: msg("EXAM_REQUIRED", lang),
          });
        }
      });
    } else if (
      draft.subcategoryId === "computer-it-courses" ||
      draft.subcategoryId === "vocational-skills" ||
      draft.subcategoryId === "languages-creative"
    ) {
      const hasTopics = draft.requirementGroups.some((g) => g.topicIds.length > 0);
      if (!hasTopics) {
        issues.push({
          code: "TOPIC_REQUIRED",
          path: "requirementGroups.0.topicIds",
          stage: 2,
          message: msg("TOPIC_REQUIRED", lang),
        });
      }
    } else if (draft.subcategoryId === "other-role") {
      const natures = draft.answers.otherWorkNatures;
      const hasNature = Array.isArray(natures) && natures.length > 0;
      if (!hasNature) {
        issues.push({
          code: "OTHER_WORK_NATURE_REQUIRED",
          path: "answers.otherWorkNatures",
          stage: 2,
          message: msg("OTHER_WORK_NATURE_REQUIRED", lang),
        });
      } else if (
        natures.includes("custom-requirement") &&
        !draft.customRoleLabel?.trim() &&
        !draft.additionalNotes?.trim()
      ) {
        issues.push({
          code: "CUSTOM_ROLE_NOTES_REQUIRED",
          path: "customRoleLabel",
          stage: 2,
          message: msg("CUSTOM_ROLE_NOTES_REQUIRED", lang),
        });
      }
    }

    if (
      draft.tutorArrangement.assignments.length === 0 ||
      draft.tutorArrangement.totalTutorsNeeded < 1 ||
      draft.tutorArrangement.totalTutorsNeeded > 100
    ) {
      issues.push({
        code: "INVALID_ASSIGNMENTS",
        path: "tutorArrangement",
        stage: 2,
        message: msg("INVALID_ASSIGNMENTS", lang),
      });
    }

    // Group notes moderation on stage 2
    const groupNotesFields: Record<string, string | undefined> = {
      customRoleLabel: draft.customRoleLabel,
    };
    draft.requirementGroups.forEach((g, idx) => {
      groupNotesFields[`group_${idx}_notes`] = g.notes;
      groupNotesFields[`group_${idx}_boardState`] = g.boardState;
      groupNotesFields[`group_${idx}_customBoardName`] = g.customBoardName;
      if (g.customSubjects && g.customSubjects.length > 0) {
        groupNotesFields[`group_${idx}_customSubjects`] = g.customSubjects.join(", ");
      }
    });
    const mod2 = moderateJobFields(groupNotesFields);
    if (mod2.status === "rejected") {
      issues.push({
        code: "MODERATION_REJECTED",
        path: mod2.flaggedFields[0] ?? "requirementGroups",
        stage: 2,
        message: msg("MODERATION_REJECTED", lang),
      });
    }
    return issues;
  }

  // Stage 3 checks
  const isOnlineOnly = draft.teachingMode === "online";
  if (!isOnlineOnly && draft.location.area.trim().length < 2 && draft.location.city.trim().length < 2) {
    issues.push({
      code: "LOCATION_AREA_REQUIRED",
      path: "location.area",
      stage: 3,
      message: msg("LOCATION_AREA_REQUIRED", lang),
    });
  }
  if (!isOnlineOnly && draft.location.latitude === 0 && draft.location.longitude === 0) {
    issues.push({
      code: "LOCATION_COORDS_REQUIRED",
      path: "location.latitude",
      stage: 3,
      message: msg("LOCATION_COORDS_REQUIRED", lang),
    });
  }

  if (
    draft.schedule.durationType !== "one_time" &&
    draft.schedule.daysMode !== "flexible" &&
    draft.schedule.daysOfWeek.length === 0 &&
    draft.schedule.timeSlots.length === 0
  ) {
    issues.push({
      code: "SCHEDULE_DAYS_REQUIRED",
      path: "schedule.daysOfWeek",
      stage: 3,
      message: msg("SCHEDULE_DAYS_REQUIRED", lang),
    });
  }
  if (
    (draft.schedule.startPolicy === "after_demo" || draft.compensation.type === "after_demo") &&
    draft.demo.offered === false
  ) {
    issues.push({
      code: "DEMO_FEE_REQUIRED",
      path: draft.compensation.type === "after_demo" ? "compensation.type" : "schedule.startPolicy",
      stage: 3,
      message: msg("DEMO_FEE_REQUIRED", lang),
    });
  }

  const comp = draft.compensation;
  if (comp.type === "fixed" && (!Number.isFinite(comp.amountPaise) || comp.amountPaise < 1000)) {
    issues.push({
      code: "COMPENSATION_INVALID",
      path: "compensation.amountPaise",
      stage: 3,
      message: msg("COMPENSATION_INVALID", lang),
    });
  } else if (
    comp.type === "range" &&
    (!Number.isFinite(comp.minPaise) ||
      !Number.isFinite(comp.maxPaise) ||
      comp.minPaise < 1000 ||
      comp.minPaise > comp.maxPaise)
  ) {
    issues.push({
      code: "COMPENSATION_INVALID",
      path: "compensation.maxPaise",
      stage: 3,
      message: msg("COMPENSATION_INVALID", lang),
    });
  } else if (
    (comp.type === "negotiable" || comp.type === "after_demo") &&
    comp.guidelineMinPaise !== undefined &&
    comp.guidelineMaxPaise !== undefined &&
    comp.guidelineMinPaise > comp.guidelineMaxPaise
  ) {
    issues.push({
      code: "COMPENSATION_INVALID",
      path: "compensation.guidelineMaxPaise",
      stage: 3,
      message: msg("COMPENSATION_INVALID", lang),
    });
  }

  if (draft.demo.offered && draft.demo.feeMode !== "free" && draft.demo.feePaise < 1000) {
    issues.push({
      code: "DEMO_FEE_REQUIRED",
      path: "demo.feePaise",
      stage: 3,
      message: msg("DEMO_FEE_REQUIRED", lang),
    });
  }

  void options;
  return issues;
}

export function collectModerationFields(draft: JobDraftV2): Record<string, string | undefined> {
  const fields: Record<string, string | undefined> = {
    customTitle: draft.customTitle,
    customRoleLabel: draft.customRoleLabel,
    additionalNotes: draft.additionalNotes,
    customInstructions: draft.preferences.customInstructions,
    locationArea: draft.location.area,
    locationLandmark: draft.location.landmark,
  };
  draft.requirementGroups.forEach((g, idx) => {
    fields[`group_${idx}_label`] = g.label;
    fields[`group_${idx}_notes`] = g.notes;
    fields[`group_${idx}_boardState`] = g.boardState;
  });
  draft.tutorArrangement.assignments.forEach((a, idx) => {
    fields[`assignment_${idx}_title`] = a.title;
  });
  return fields;
}

export function validateJobDraftV2(
  draft: JobDraftV2,
  lang: SupportedLanguage = draft.language,
  options?: { isEdit?: boolean },
): JobValidationResult {
  const schemaRes = jobDraftV2Schema.safeParse(draft);
  const issues: ValidationIssue[] = [];

  if (!schemaRes.success) {
    for (const issue of schemaRes.error.issues) {
      const pathStr = issue.path.join(".");
      const stage: 1 | 2 | 3 = pathStr.startsWith("subcategoryId")
        ? 1
        : pathStr.startsWith("location") ||
            pathStr.startsWith("schedule") ||
            pathStr.startsWith("compensation") ||
            pathStr.startsWith("demo")
          ? 3
          : 2;
      issues.push({
        code: issue.message || "SCHEMA_INVALID",
        path: pathStr || "draft",
        stage,
        message: issue.message,
      });
    }
  }

  issues.push(
    ...validateJobStage(draft, 1, lang, options),
    ...validateJobStage(draft, 2, lang, options),
    ...validateJobStage(draft, 3, lang, options),
  );

  const moderation = moderateJobFields(collectModerationFields(draft));
  if (moderation.status === "rejected" && !issues.some((i) => i.code === "MODERATION_REJECTED")) {
    issues.push({
      code: "MODERATION_REJECTED",
      path: moderation.flaggedFields[0] ?? "additionalNotes",
      stage: 3,
      message: msg("MODERATION_REJECTED", lang),
    });
  }

  return {
    valid: issues.length === 0,
    issues,
    moderation,
  };
}
