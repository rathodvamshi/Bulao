import { SUBCATEGORY_BY_ID, SUBCATEGORIES, resolveParentCategoryId } from "./catalogue/categories";
import type { MainCategoryId, SubcategoryId, SupportedLanguage } from "./catalogue/types";
import { JOB_CATALOGUE_VERSION, JOB_V2_SCHEMA_VERSION } from "./catalogue/version";
import { createDefaultJobDraftV2 } from "./defaults";
import { generateJobTextBundle } from "./generators";
import { normalizeJobDraftV2 } from "./normalize";
import { jobDraftV2Schema, type CompensationSpec, type CompensationUnit, type JobDraftV2 } from "./schemas/jobV2";

export type LegacyJobProjectionColumns = {
  schemaVersion: 2;
  catalogueVersion: number;
  categoryId: string;
  roleId: string;
  title: string;
  details: string;
  workers: number;
  payPaise: number;
  payUnit: "hour" | "day" | "job" | "month";
  paidWhen: "after" | "daily" | "weekly" | "monthly";
  duration: "one" | "few" | "ongoing";
  endsAt: number | null;
  hours: "full" | "custom";
  startTime: string;
  endTime: string;
  startsAt: number;
  experience: "any" | "some" | "expert";
  latitude: number;
  longitude: number;
  area: string;
  address: string;
  extras: string[];
  teachingMode: string;
  canonicalPayloadJson: string;
};

const ROLE_ALIAS_TO_SUBCATEGORY = new Map<string, SubcategoryId>();
for (const sub of SUBCATEGORIES) {
  ROLE_ALIAS_TO_SUBCATEGORY.set(sub.id, sub.id);
  for (const legacy of sub.legacyRoleIds) {
    ROLE_ALIAS_TO_SUBCATEGORY.set(legacy.toLowerCase(), sub.id);
  }
}

export function mapLegacyRoleToSubcategory(
  roleId?: string | null,
  categoryId?: string | null,
): SubcategoryId {
  const roleKey = (roleId || "").trim().toLowerCase();
  if (roleKey && ROLE_ALIAS_TO_SUBCATEGORY.has(roleKey)) {
    return ROLE_ALIAS_TO_SUBCATEGORY.get(roleKey)!;
  }
  const catKey = (categoryId || "").trim().toLowerCase();
  if (catKey === "tuition") return "school-tuition";
  if (catKey === "education-training") return "competitive-exams";
  if (SUBCATEGORY_BY_ID.has(catKey as SubcategoryId)) return catKey as SubcategoryId;
  return "other-role";
}

function mapCompensationUnitToLegacyPayUnit(unit: CompensationUnit): "hour" | "day" | "job" | "month" {
  switch (unit) {
    case "per_hour":
      return "hour";
    case "per_session":
    case "per_week":
      return "day";
    case "per_month":
      return "month";
    case "per_course":
    case "per_job":
    default:
      return "job";
  }
}

function mapLegacyPayUnitToV2Unit(unit?: string | null): CompensationUnit {
  switch (unit) {
    case "hour":
      return "per_hour";
    case "day":
      return "per_session";
    case "month":
      return "per_month";
    case "job":
    default:
      return "per_job";
  }
}

function mapExperienceToLegacy(
  exp: JobDraftV2["preferences"]["experienceLevel"],
): "any" | "some" | "expert" {
  switch (exp) {
    case "1_plus_years":
      return "some";
    case "3_plus_years":
    case "5_plus_years":
      return "expert";
    default:
      return "any";
  }
}

export function projectDraftV2ToLegacyColumns(
  draft: JobDraftV2,
  lang: SupportedLanguage = draft.language,
): LegacyJobProjectionColumns {
  const normalized = normalizeJobDraftV2(draft);
  const textBundle = generateJobTextBundle(normalized, lang);

  let payPaise = 0;
  if (normalized.compensation.type === "fixed") {
    payPaise = normalized.compensation.amountPaise;
  } else if (normalized.compensation.type === "range") {
    payPaise = normalized.compensation.minPaise;
  } else {
    payPaise = normalized.compensation.guidelineMinPaise ?? 0;
  }

  const paidWhen: "after" | "daily" | "weekly" | "monthly" =
    normalized.compensation.payoutFrequency === "per_class"
      ? "daily"
      : normalized.compensation.payoutFrequency === "weekly"
        ? "weekly"
        : normalized.compensation.payoutFrequency === "monthly"
          ? "monthly"
          : "after";

  const duration: "one" | "few" | "ongoing" =
    normalized.schedule.durationType === "one_time"
      ? "one"
      : normalized.schedule.durationType === "short_term"
        ? "few"
        : "ongoing";

  const roleId: string = normalized.subcategoryId;
  const categoryId: MainCategoryId = resolveParentCategoryId(normalized.subcategoryId);

  return {
    schemaVersion: 2,
    catalogueVersion: JOB_CATALOGUE_VERSION,
    categoryId,
    roleId,
    title: textBundle.title.slice(0, 100),
    details: textBundle.description.slice(0, 2000),
    workers: normalized.tutorArrangement.totalTutorsNeeded,
    payPaise,
    payUnit: mapCompensationUnitToLegacyPayUnit(normalized.compensation.unit),
    paidWhen,
    duration,
    endsAt: normalized.schedule.endsAt,
    hours: "custom",
    startTime: normalized.schedule.startTime,
    endTime: normalized.schedule.endTime,
    startsAt: normalized.schedule.startsAt,
    experience: mapExperienceToLegacy(normalized.preferences.experienceLevel),
    latitude: normalized.location.latitude,
    longitude: normalized.location.longitude,
    area: normalized.location.area || normalized.location.city || "Online",
    address: normalized.location.address || "",
    extras: normalized.extras,
    teachingMode: normalized.teachingMode,
    canonicalPayloadJson: JSON.stringify(normalized),
  };
}

export type LegacyJobDbLike = {
  id?: string;
  schema_version?: number | null;
  canonical_payload?: string | null;
  category_id?: string | null;
  role_id?: string | null;
  title?: string | null;
  details?: string | null;
  workers?: number | null;
  pay_paise?: number | null;
  pay_unit?: string | null;
  paid_when?: string | null;
  duration?: string | null;
  starts_at?: number | null;
  ends_at?: number | null;
  start_time?: string | null;
  end_time?: string | null;
  experience?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  area?: string | null;
  address?: string | null;
  extras?: string | string[] | null;
  form_data?: string | Record<string, unknown> | null;
  teaching_mode?: string | null;
};

function safeParseJson<T>(raw: unknown): T | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as T;
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function hydrateJobDraftV2FromStorage(
  row: LegacyJobDbLike,
  lang: SupportedLanguage = "en",
): JobDraftV2 {
  const parsedCanonical = safeParseJson<unknown>(row.canonical_payload);
  if (parsedCanonical) {
    const validated = jobDraftV2Schema.safeParse(parsedCanonical);
    if (validated.success) {
      return normalizeJobDraftV2(validated.data);
    }
  }

  // Legacy V1 hydration — never invent unspecified subjects or classes
  const legacyForm = safeParseJson<Record<string, unknown>>(row.form_data) ?? {};
  const subcategoryId = mapLegacyRoleToSubcategory(row.role_id, row.category_id);
  const base = createDefaultJobDraftV2({
    subcategoryId,
    language: lang,
    location: {
      area: row.area ?? "",
      address: row.address ?? "",
      latitude: typeof row.latitude === "number" ? row.latitude : 0,
      longitude: typeof row.longitude === "number" ? row.longitude : 0,
    },
  });

  const payPaise = typeof row.pay_paise === "number" ? row.pay_paise : 0;
  const legacyPayType = typeof legacyForm.payType === "string" ? legacyForm.payType : "";
  const v2Unit = mapLegacyPayUnitToV2Unit(row.pay_unit);
  let compensation: CompensationSpec;
  if (legacyPayType === "discuss" || payPaise <= 100) {
    compensation = {
      type: "negotiable",
      unit: v2Unit,
      allocation: "total",
      payoutFrequency: "monthly",
    };
  } else {
    compensation = {
      type: "fixed",
      amountPaise: Math.max(1000, payPaise),
      unit: v2Unit,
      allocation: "total",
      payoutFrequency:
        row.paid_when === "daily"
          ? "per_class"
          : row.paid_when === "weekly"
            ? "weekly"
            : row.paid_when === "monthly"
              ? "monthly"
              : "after_completion",
    };
  }

  const parsedExtras = Array.isArray(row.extras)
    ? row.extras.map(String)
    : safeParseJson<string[]>(row.extras) ?? [];

  const modeRaw = (row.teaching_mode || String(legacyForm.teachingMode || "")).toLowerCase();
  const teachingMode: JobDraftV2["teachingMode"] =
    modeRaw.includes("online")
      ? "online"
      : modeRaw.includes("tutor")
        ? "tutor_location"
        : modeRaw.includes("hybrid") || modeRaw.includes("both")
          ? "hybrid"
          : "home_visit";

  const firstGroup = { ...base.requirementGroups[0]! };
  firstGroup.classId =
    typeof legacyForm.studentClass === "string" ? legacyForm.studentClass : undefined;
  firstGroup.boardId =
    typeof legacyForm.board === "string" ? legacyForm.board : undefined;
  firstGroup.subjectIds = Array.isArray(legacyForm.subjects)
    ? legacyForm.subjects.map(String)
    : [];
  if (typeof legacyForm.studentCount === "number" && legacyForm.studentCount >= 1) {
    firstGroup.studentCount = Math.min(20, Math.round(legacyForm.studentCount));
  }

  const workers = typeof row.workers === "number" && row.workers >= 1 ? Math.min(100, row.workers) : 1;
  const durationType =
    row.duration === "one"
      ? "one_time"
      : row.duration === "few"
        ? "short_term"
        : "ongoing";

  return normalizeJobDraftV2({
    ...base,
    schemaVersion: JOB_V2_SCHEMA_VERSION,
    catalogueVersion: JOB_CATALOGUE_VERSION,
    teachingMode,
    requirementGroups: [firstGroup],
    tutorArrangement: {
      arrangementType: workers > 1 ? "multiple_tutors" : "single_tutor",
      totalTutorsNeeded: workers,
      assignments: [
        {
          id: "assign-1",
          title: workers > 1 ? `Tutor (${workers} openings)` : "Primary Tutor",
          subjectIds: firstGroup.subjectIds,
          groupIds: [firstGroup.id],
          requiredTutors: workers,
        },
      ],
    },
    schedule: {
      ...base.schedule,
      startsAt: typeof row.starts_at === "number" && row.starts_at > 0 ? row.starts_at : base.schedule.startsAt,
      endsAt: typeof row.ends_at === "number" && row.ends_at > 0 ? row.ends_at : null,
      durationType,
      startTime: row.start_time || base.schedule.startTime,
      endTime: row.end_time || base.schedule.endTime,
    },
    compensation,
    demo: {
      offered: legacyForm.demoRequired === true || legacyForm.demo === true,
      feeMode: "free",
      feePaise: 0,
      count: 1,
      durationMinutes: 45,
      mode: "same_as_job",
      conditions: [],
    },
    preferences: {
      ...base.preferences,
      experienceLevel:
        row.experience === "expert"
          ? "3_plus_years"
          : row.experience === "some"
            ? "1_plus_years"
            : "any",
    },
    extras: parsedExtras.slice(0, 12),
    customTitle: row.title?.trim() || undefined,
    additionalNotes: row.details?.trim() || undefined,
    isLegacyV1: (row.schema_version ?? 1) < 2,
  });
}
