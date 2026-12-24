import { z } from "zod";

export const MAX_ORGS_PER_USER = 3;

export const ORG_TYPES = [
  "retail",
  "food_hospitality",
  "education_tuition",
  "construction_trade",
  "healthcare",
  "logistics_warehouse",
  "home_services",
  "corporate_office",
  "other",
] as const;

export type OrgType = (typeof ORG_TYPES)[number];

export const ORG_TYPE_LABELS: Record<OrgType, string> = {
  retail: "Retail & Stores",
  food_hospitality: "Food & Hospitality",
  education_tuition: "Education & Tuition",
  construction_trade: "Construction & Trades",
  healthcare: "Healthcare & Clinics",
  logistics_warehouse: "Logistics & Warehouse",
  home_services: "Home & Facility Services",
  corporate_office: "Office & Corporate",
  other: "Other Business",
};

export const ORG_SORT_OPTIONS = [
  "recommended",
  "nearest",
  "farthest",
  "highest_rated",
  "hiring_now",
] as const;

export type OrgSortOption = (typeof ORG_SORT_OPTIONS)[number];

export const ORG_REPORT_REASONS = [
  "fake_impersonation",
  "misleading_info",
  "spam",
  "inappropriate",
] as const;

export type OrgReportReason = (typeof ORG_REPORT_REASONS)[number];

export const orgTypeSchema = z.enum(ORG_TYPES);
export const orgSortSchema = z.enum(ORG_SORT_OPTIONS);
export const orgReportReasonSchema = z.enum(ORG_REPORT_REASONS);

/**
 * Normalize an organization name for prefix search, duplicate detection, and brand-lock checks.
 */
export function normalizeOrgName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Generate a URL-safe handle from organization name and area.
 */
export function buildOrgHandleBase(name: string, area: string): string {
  const clean = `${name} ${area}`
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return clean || "business";
}

/**
 * Round coordinates to 0.1 degree (~11 km) for privacy-safe public discovery.
 */
export function coarseCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

const cleanOrgName = (value: string) => {
  const normalized = value.trim().replace(/\s+/g, " ");
  return (
    normalized.length >= 2 &&
    /^[\p{L}\p{N}][\p{L}\p{N}_ &'().,+\-/]*$/u.test(normalized) &&
    !/(.)\1{4,}/u.test(normalized) &&
    !/^(test|asdf|qwerty|none|n\/a|na|xxx+)$/i.test(normalized)
  );
};

export const createOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Business name must be at least 2 characters.")
      .max(100, "Business name must be under 100 characters.")
      .refine(cleanOrgName, "Enter a clear business or organization name."),
    orgType: orgTypeSchema.default("other"),
    customOrgType: z.string().trim().max(60).nullable().optional().default(null),
    area: z.string().trim().min(2).max(100),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    about: z.string().trim().max(500).default(""),
    logoUrl: z
      .string()
      .url()
      .max(2000)
      .regex(/^https?:\/\//i, "Logo must be an HTTPS URL")
      .nullable()
      .optional()
      .default(null),
    coverUrl: z
      .string()
      .url()
      .max(2000)
      .regex(/^https?:\/\//i, "Wallpaper must be an HTTPS URL")
      .nullable()
      .optional()
      .default(null),
    usesJobs: z.boolean().default(true),
    usesServices: z.boolean().default(false),
    registrationId: z
      .string()
      .trim()
      .max(40)
      .regex(/^[A-Za-z0-9\-/]*$/, "Registration ID can only contain letters, numbers, and hyphens.")
      .nullable()
      .optional()
      .default(null),
  })
  .refine((v) => v.usesJobs || v.usesServices, {
    message: "Select at least one: Hire workers or Offer services.",
    path: ["usesJobs"],
  })
  .refine(
    (v) => v.orgType !== "other" || (v.customOrgType && v.customOrgType.trim().length >= 2),
    {
      message: "Please specify your business category.",
      path: ["customOrgType"],
    },
  );

export const updateOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .refine(cleanOrgName, "Enter a clear business or organization name.")
      .optional(),
    orgType: orgTypeSchema.optional(),
    customOrgType: z.string().trim().max(60).nullable().optional(),
    area: z.string().trim().min(2).max(100).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    about: z.string().trim().max(500).optional(),
    logoUrl: z
      .string()
      .url()
      .max(2000)
      .regex(/^https?:\/\//i, "Logo must be an HTTPS URL")
      .nullable()
      .optional(),
    coverUrl: z
      .string()
      .url()
      .max(2000)
      .regex(/^https?:\/\//i, "Wallpaper must be an HTTPS URL")
      .nullable()
      .optional(),
    usesJobs: z.boolean().optional(),
    usesServices: z.boolean().optional(),
    registrationId: z
      .string()
      .trim()
      .max(40)
      .regex(/^[A-Za-z0-9\-/]*$/, "Registration ID can only contain letters, numbers, and hyphens.")
      .nullable()
      .optional(),
    status: z.enum(["active", "inactive"]).optional(),
  })
  .refine(
    (v) => v.usesJobs !== false || v.usesServices !== false,
    { message: "Select at least one: Hire workers or Offer services.", path: ["usesJobs"] },
  );

export const organizationSearchSchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(200).optional(),
  sort: orgSortSchema.optional().default("recommended"),
  orgType: orgTypeSchema.optional(),
  hiringNow: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
  verifiedOnly: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  offset: z.coerce.number().int().min(0).max(1000).optional().default(0),
});

export const reportOrganizationSchema = z.object({
  reason: orgReportReasonSchema,
  details: z.string().trim().max(500).optional().default(""),
});

export const deleteOrganizationSchema = z.object({
  activeJobsAction: z.enum(["revert_to_personal", "close_jobs"]).optional().default("revert_to_personal"),
});
