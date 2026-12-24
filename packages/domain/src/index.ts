import { z } from "zod";
export * from "./jobs/index";
export * from "./organizations";
export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  area: z.string().trim().min(2).max(100),
});
export const jobSchema = locationSchema.extend({
  categoryId: z.string().min(1),
  roleId: z.string().min(1),
  startsAt: z.number().int().positive(),
  workers: z.number().int().min(1).max(100),
  payPaise: z.number().int().min(100).max(100000000),
  payUnit: z.enum(["hour", "day", "job", "month"]),
  details: z.string().trim().max(1000).default(""),
  title: z.string().trim().max(100).default(""),
  experience: z.enum(["any", "some", "expert"]).default("any"),
  address: z.string().trim().max(300).default(""),
  duration: z.enum(["one", "few", "ongoing"]).default("one"),
  endsAt: z.number().int().positive().nullable().default(null),
  hours: z.enum(["full", "custom"]).default("full"),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("09:00"),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("17:00"),
  paidWhen: z.enum(["after", "daily", "weekly", "monthly"]).default("after"),
  extras: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  repostedFromJobId: z.string().min(1).max(100).optional(),
  organizationId: z.string().min(1).max(100).nullable().optional(),
  formData: z.record(z.string(), z.unknown()).optional(),
});
export const savedPlaceSchema = locationSchema.extend({
  label: z.string().trim().min(1).max(40),
  icon: z.enum(["home", "storefront", "business", "location"]).default("location"),
  address: z.string().trim().max(300).default(""),
});
const isCleanServiceLabel = (value: string) => {
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length >= 3 &&
    /^[\p{L}\p{N}][\p{L}\p{N}_ &'().,+\-/]*$/u.test(normalized) &&
    !/(.)\1{4,}/u.test(normalized) &&
    !/^(test|asdf|qwerty|none|n\/a|na|xxx+)$/i.test(normalized);
};
export const serviceSchema = locationSchema.extend({
  wizardState: z.record(z.string(), z.unknown()).optional(),
  categoryId: z.string().min(1),
  radiusKm: z.number().min(1).max(50),
  experience: z.number().int().min(0).max(70),
  available: z.boolean().default(true),
  title: z.string().trim().min(3).max(100).refine(isCleanServiceLabel, "Enter a clear service title, not a placeholder."),
  businessName: z.string().trim().max(100).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  offeredServices: z.array(z.string().trim().min(3).max(150).refine(isCleanServiceLabel, "Enter a clear service or task name.")).min(1, "Select at least one service or task.").max(50).default([]),
  serviceMode: z.enum(["doorstep", "at_center", "both"]),
  pricingModel: z.enum(["fixed", "hourly", "visit_quote"]),
  basePricePaise: z.number().int().min(0).optional(),
  operatingHours: z.string().trim().max(100).optional(),
  portfolioUrls: z.array(z.string().url().max(2000).regex(/^https?:\/\//i, "Upload a photo before publishing")).max(20).optional().default([]),
  shopPhotos: z.array(z.string().url().max(2000).regex(/^https?:\/\//i, "Upload a photo before publishing")).max(20).optional().default([]),
  phoneVisible: z.boolean().optional().default(false),
  website: z.string().trim().max(200).optional().default(""),
  instagram: z.string().trim().max(200).optional().default(""),
  facebook: z.string().trim().max(200).optional().default(""),
});
export const searchSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(1).max(50).default(5),
  all: z.coerce.boolean().optional(),
  categoryId: z.string().optional(),
  q: z.string().optional(),
  serviceMode: z.string().optional(),
  cursor: z.coerce.number().int().nonnegative().default(0),
});
export type Location = z.infer<typeof locationSchema>;
export type JobInput = z.infer<typeof jobSchema>;
export type State =
  | "PENDING"
  | "ACCEPTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REJECTED"
  | "WITHDRAWN"
  | "CANCELLED"
  | "CANCELLED_BY_SEEKER"
  | "CANCELLED_BY_PROVIDER";
export type Action =
  | "accept"
  | "reject"
  | "reject_completion"
  | "withdraw"
  | "start"
  | "confirm"
  | "cancel";
export function transition(
  state: State,
  action: Action,
  side: "owner" | "worker",
): State {
  if ((state === "PENDING" || state === "REJECTED") && side === "owner" && action === "accept")
    return "ACCEPTED";
  if (state === "PENDING" && side === "owner" && action === "reject")
    return "REJECTED";
  if (state === "PENDING" && side === "worker" && action === "withdraw")
    return "CANCELLED_BY_SEEKER";
  if (state === "ACCEPTED" && side === "owner" && action === "start")
    return "IN_PROGRESS";
  if ((state === "ACCEPTED" || state === "IN_PROGRESS") && action === "confirm") return "IN_PROGRESS";
  if (
    (state === "PENDING" || state === "ACCEPTED" || state === "IN_PROGRESS") &&
    action === "cancel"
  )
    return side === "worker" ? "CANCELLED_BY_SEEKER" : "CANCELLED_BY_PROVIDER";
  throw new Error("INVALID_TRANSITION");
}
export function distanceKm(
  a: Pick<Location, "latitude" | "longitude">,
  b: Pick<Location, "latitude" | "longitude">,
): number {
  const rad = (v: number) => (v * Math.PI) / 180;
  const dlat = rad(b.latitude - a.latitude),
    dlon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dlon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export function boundingBox(
  latitude: number,
  longitude: number,
  radiusKm: number,
) {
  const latDelta = ((radiusKm / 6371) * 180) / Math.PI;
  const minLat = Math.max(-90, latitude - latDelta),
    maxLat = Math.min(90, latitude + latDelta);
  const lonDelta =
    minLat === -90 || maxLat === 90
      ? 180
      : (Math.asin(
          Math.min(
            1,
            Math.sin(radiusKm / 6371) / Math.cos((latitude * Math.PI) / 180),
          ),
        ) *
          180) /
        Math.PI;
  const wrap = (v: number) => ((v + 540) % 360) - 180;
  return {
    minLat,
    maxLat,
    minLon: wrap(longitude - lonDelta),
    maxLon: wrap(longitude + lonDelta),
    allLongitudes: lonDelta === 180,
  };
}

/**
 * Formats a phone number for direct user-facing display by removing country codes
 * (e.g. 91 or +91 for India) and returning the clean 10-digit direct number.
 */
export function formatDirectPhone(phone?: string | null): string {
  if (!phone) return "";
  const clean = String(phone).replace(/[^0-9]/g, "");
  if (clean.length === 12 && clean.startsWith("91")) {
    return clean.slice(2);
  }
  if (clean.length === 11 && clean.startsWith("0")) {
    return clean.slice(1);
  }
  if (clean.length > 10) {
    return clean.slice(-10);
  }
  return clean;
}

/** Returns a strict 10-digit Indian phone string when valid, or null otherwise. */
export function tenDigitPhone(phone?: string | null): string | null {
  const digits = formatDirectPhone(phone);
  return digits.length === 10 ? digits : null;
}


export * from "./services/types";
export * from "./services/taxonomy";

/** Selected coordinates are independent of the human-readable neighbourhood. */
export const locationMetadataSchema = z.object({
  source: z.enum(["gps", "search", "manual", "legacy"]).default("legacy"),
  accuracyMeters: z.number().finite().nonnegative().max(100000).nullable().default(null),
  capturedAt: z.number().int().nonnegative().nullable().default(null),
  city: z.string().trim().max(100).nullable().default(null),
  placeId: z.string().trim().max(160).nullable().default(null),
});
export type LocationMetadata = z.infer<typeof locationMetadataSchema>;
export const MAX_WORK_RADIUS_KM = 50;
export const workAreaSchema = locationSchema.extend({
  address: z.string().trim().min(2).max(500),
  radiusKm: z.number().finite().min(1).max(MAX_WORK_RADIUS_KM),
  enabled: z.boolean(),
});
export type WorkArea = z.infer<typeof workAreaSchema> & { updatedAt?: number };
export function validCoordinates(latitude: unknown, longitude: unknown): boolean {
  return typeof latitude === "number" && Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    typeof longitude === "number" && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}
