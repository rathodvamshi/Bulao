import type { Context } from "hono";
import {
  boundingBox,
  distanceKm,
  formatDirectPhone,
  hydrateJobDraftV2FromStorage,
  projectJobV2ForViewer,
  searchSchema,
} from "@bulao/domain";
import type { AppEnv } from "../../config/env";
import { identify, now } from "../auth/session";
type Candidate = {
  id: string;
  latitude: number;
  longitude: number;
  radiusKm?: number;
  distanceKm?: number;
  myApplicationId?: string | null;
  myApplicationStatus?: string | null;
  myApplicationAssignmentKey?: string | null;
  canonicalPayload?: string | null;
  teachingMode?: string | null;
  schemaVersion?: number | null;
  [key: string]: unknown;
};
export async function nearby(c: Context<AppEnv>, kind: "job" | "service") {
  const input = searchSchema.parse(c.req.query());
  const radiusLimit = input.all ? 500 : Math.min(Math.max(input.radiusKm, 1), 500);
  const box = boundingBox(input.latitude, input.longitude, radiusLimit);
  const user = await identify(c.env.DB, c.req.header("Authorization"));
  const table = kind === "job" ? "jobs" : "service_profiles";
  const alias = "p";
  const owner = kind === "job" ? "owner_id" : "user_id";
  const baseFields =
    kind === "job"
      ? "p.id,p.owner_id AS ownerId,COALESCE(NULLIF(p.title, ''), r.name, 'Work Opportunity') AS title,p.title AS customTitle,p.role_id AS roleId,COALESCE(r.name, 'Worker') AS roleName,COALESCE(r.icon, '🛠️') AS roleIcon,p.category_id AS categoryId,COALESCE(cat.name, 'General Work') AS categoryName,COALESCE(cat.icon, '📋') AS categoryIcon,p.area,p.latitude,p.longitude,p.pay_paise AS payPaise,p.pay_unit AS payUnit,COALESCE(p.paid_when, 'after') AS paidWhen,p.starts_at AS startsAt,COALESCE(p.duration, 'one') AS duration,p.ends_at AS endsAt,COALESCE(p.hours, 'full') AS hours,COALESCE(p.start_time, '09:00') AS startTime,COALESCE(p.end_time, '17:00') AS endTime,p.workers,(SELECT COUNT(*) FROM interactions i WHERE i.job_id=p.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS acceptedCount,MAX(0,p.workers-(SELECT COUNT(*) FROM interactions i WHERE i.job_id=p.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))) AS remainingWorkers,COALESCE(p.experience, 'any') AS experience,COALESCE(p.details, '') AS details,p.extras,p.status,p.created_at AS createdAt,p.schema_version AS schemaVersion,p.teaching_mode AS teachingMode,p.canonical_payload AS canonicalPayload,(SELECT COUNT(DISTINCT i.worker_id) FROM interactions i WHERE i.job_id=p.id AND i.kind='job') AS applicantCount,COALESCE(NULLIF(p.posted_as_name, ''), o.name, u.name) AS ownerName,COALESCE(o.logo_url, u.photo_url) AS ownerPhotoUrl,p.organization_id AS organizationId,u.phone_verified AS ownerVerified,(SELECT ROUND(AVG(stars),1) FROM reviews WHERE target_id=u.id) AS ownerRating,(SELECT COUNT(*) FROM reviews WHERE target_id=u.id) AS ownerReviewsCount"
      : `p.id,p.user_id AS userId,p.title AS title,u.name AS providerName,u.photo_url AS providerPhoto,
        (SELECT value FROM json_each(CASE WHEN json_valid(p.wizard_state) THEN p.wizard_state ELSE '{}' END, '$.shopPhotos') WHERE type='text' AND (value LIKE 'https://%' OR value LIKE 'http://%') ORDER BY CAST(key AS INTEGER) LIMIT 1) AS shopPhotoUrl,
        c.icon AS categoryIcon,CASE WHEN p.phone_visible=1 THEN u.phone ELSE NULL END AS providerPhone,
        ${user ? "CASE WHEN p.user_id=? THEN u.phone ELSE NULL END" : "NULL"} AS ownerPhone,
        u.phone_verified AS providerVerified,c.name AS category,c.id AS categoryId,p.area,p.latitude,p.longitude,p.radius_km AS radiusKm,p.experience AS experienceYears,p.experience AS experience,p.available,p.service_mode AS serviceMode,p.pricing_model AS pricingModel,p.base_price_paise AS basePricePaise,p.operating_hours AS operatingHours,COALESCE(p.portfolio_urls, '[]') AS portfolioUrls,COALESCE(p.offered_services, '[]') AS offeredServices,COALESCE(p.phone_visible, 0) AS phoneVisible,(SELECT ROUND(AVG(stars),1) FROM service_ratings WHERE service_id=p.id) AS rating,(SELECT COUNT(*) FROM service_ratings WHERE service_id=p.id) AS totalReviews,(SELECT ROUND(AVG(sr.stars),1) FROM service_ratings sr JOIN service_profiles sp ON sp.id=sr.service_id WHERE sp.user_id=u.id) AS ownerRating,(SELECT COUNT(*) FROM service_ratings sr JOIN service_profiles sp ON sp.id=sr.service_id WHERE sp.user_id=u.id) AS ownerReviewsCount`;
  const fields = `${baseFields}${kind === "job" && user ? ", (SELECT i.id FROM interactions i WHERE i.job_id=p.id AND i.worker_id=? AND i.kind='job' ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, i.created_at DESC, i.id DESC LIMIT 1) AS myApplicationId, (SELECT i.status FROM interactions i WHERE i.job_id=p.id AND i.worker_id=? AND i.kind='job' ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, i.created_at DESC, i.id DESC LIMIT 1) AS myApplicationStatus, (SELECT i.assignment_key FROM interactions i WHERE i.job_id=p.id AND i.worker_id=? AND i.kind='job' ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, i.created_at DESC, i.id DESC LIMIT 1) AS myApplicationAssignmentKey" : ""}`;
  const join =
    kind === "job"
      ? "LEFT JOIN roles r ON r.id=p.role_id LEFT JOIN categories cat ON cat.id=p.category_id LEFT JOIN organizations o ON o.id=p.organization_id AND o.deleted_at IS NULL"
      : "JOIN categories c ON c.id=p.category_id";
  
  const nowSec = now();
  const recentStartsCutoff = nowSec - 30 * 86400; // Open published jobs scheduled/started within 30 days
  const recentEndsCutoff = nowSec - 7 * 86400;    // Multi-day jobs open until 7 days past end date
  const conditions = [
    kind === "job"
      ? "p.status='PUBLISHED' AND COALESCE(p.moderation_status, 'approved')='approved' AND (p.duration='ongoing' OR (p.ends_at IS NOT NULL AND p.ends_at>=?) OR p.starts_at>=?)"
      : "p.available=1 AND p.archived_at IS NULL",
    "u.suspended=0",
  ];
  const args: unknown[] =
    kind === "job" ? [recentEndsCutoff, recentStartsCutoff] : [];

  if (kind === "service" && input.serviceMode && input.serviceMode !== "all") {
    conditions.push("(p.service_mode=? OR p.service_mode='both')");
    args.push(input.serviceMode);
  }

  if (kind === "job") {
    const lonCond = box.allLongitudes
      ? "1=1"
      : box.minLon > box.maxLon
        ? "(p.longitude>=? OR p.longitude<=?)"
        : "p.longitude BETWEEN ? AND ?";
    conditions.push(`(p.teaching_mode='online' OR (p.latitude BETWEEN ? AND ? AND ${lonCond}))`);
    args.push(box.minLat, box.maxLat);
    if (!box.allLongitudes) args.push(box.minLon, box.maxLon);
  } else {
    conditions.push("p.latitude BETWEEN ? AND ?");
    args.push(box.minLat, box.maxLat);
    if (!box.allLongitudes) {
      conditions.push(
        box.minLon > box.maxLon
          ? "(p.longitude>=? OR p.longitude<=?)"
          : "p.longitude BETWEEN ? AND ?",
      );
      args.push(box.minLon, box.maxLon);
    }
  }

  if (input.categoryId) {
    conditions.push("p.category_id=?");
    args.push(input.categoryId);
  }
  if (input.q && input.q.trim()) {
    const pattern = `%${input.q.trim()}%`;
    if (kind === "service") {
      conditions.push("(p.title LIKE ? OR u.name LIKE ? OR c.name LIKE ? OR p.area LIKE ? OR p.offered_services LIKE ? OR p.description LIKE ?)");
      args.push(pattern, pattern, pattern, pattern, pattern, pattern);
    } else {
      conditions.push("(p.title LIKE ? OR u.name LIKE ? OR COALESCE(p.posted_as_name, '') LIKE ? OR COALESCE(o.name, '') LIKE ? OR cat.name LIKE ? OR r.name LIKE ? OR p.area LIKE ? OR p.details LIKE ?)");
      args.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }
  }
  if (user) {
    conditions.push(
      `NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=? AND b.target_id=${alias}.${owner}) OR (b.target_id=? AND b.user_id=${alias}.${owner}))`,
    );
    args.push(user.id, user.id);
  }
  // Candidate pages are explicit: clients continue even if exact filtering yields no items.
  args.push(input.cursor);

  const cosLat = Math.cos((input.latitude * Math.PI) / 180);
  const cosLatSq = (cosLat * cosLat).toFixed(8);
  const latNum = Number(input.latitude).toFixed(8);
  const lonNum = Number(input.longitude).toFixed(8);
  const distSqExpr = `((p.latitude - (${latNum})) * (p.latitude - (${latNum})) + (p.longitude - (${lonNum})) * (p.longitude - (${lonNum})) * ${cosLatSq})`;

  const pageSize = kind === "job" ? 10 : 50;
  const orderBy = kind === "job" ? `${distSqExpr} ASC, p.created_at DESC` : `${distSqExpr} ASC, p.id DESC`;
  const result = await c.env.DB.prepare(
    `SELECT ${fields} FROM ${table} p ${join} JOIN users u ON u.id=p.${owner} WHERE ${conditions.join(" AND ")} ORDER BY ${orderBy} LIMIT ${pageSize + 1} OFFSET ?`,
  )
    .bind(...(kind === "service" && user ? [user.id] : kind === "job" && user ? [user.id, user.id, user.id] : []), ...args)
    .all<Candidate>();
  const candidates = result.results.slice(0, pageSize);
  const items = candidates
    .map((row): Candidate & { distanceKm: number } => ({
      ...row,
      ...(kind === "job" && row.myApplicationId ? {
        myApplication: {
          id: String(row.myApplicationId),
          status: String(row.myApplicationStatus || ""),
          assignmentKey: row.myApplicationAssignmentKey ? String(row.myApplicationAssignmentKey) : null,
        },
      } : {}),
      distanceKm: distanceKm(input, row),
    }))
    .filter(
      (row) =>
        (kind === "job" && (row as any).teachingMode === "online") ||
        (row.distanceKm <= radiusLimit &&
          (kind === "job" || row.distanceKm <= (row.radiusKm ?? 0))),
    )
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .map(({ latitude, longitude, myApplicationId: _applicationId, myApplicationStatus: _applicationStatus, myApplicationAssignmentKey: _assignmentKey, canonicalPayload, ...row }) => {
      const base = {
        ...row,
        distanceKm: kind === "job"
          ? row.distanceKm < 1 ? 0.5 : Math.floor(row.distanceKm)
          : Math.round(row.distanceKm * 10) / 10,
      };
      if (kind !== "job") {
        return {
          ...base,
          providerPhone: typeof (base as any).providerPhone === "string" ? formatDirectPhone((base as any).providerPhone) : null,
          ownerPhone: typeof (base as any).ownerPhone === "string" ? formatDirectPhone((base as any).ownerPhone) : null,
        };
      }
      const hydrated = hydrateJobDraftV2FromStorage({
        id: row.id,
        schema_version: row.schemaVersion ?? 1,
        canonical_payload: canonicalPayload ?? null,
        category_id: String(row.categoryId ?? "other"),
        role_id: String(row.roleId ?? "other-role"),
        title: String(row.title ?? ""),
        details: String(row.details ?? ""),
        workers: Number(row.workers ?? 1),
        pay_paise: Number(row.payPaise ?? 0),
        pay_unit: String(row.payUnit ?? "month"),
        paid_when: String(row.paidWhen ?? "monthly"),
        duration: String(row.duration ?? "ongoing"),
        starts_at: Number(row.startsAt ?? 0),
        ends_at: row.endsAt != null ? Number(row.endsAt) : null,
        start_time: String(row.startTime ?? "17:00"),
        end_time: String(row.endTime ?? "18:30"),
        experience: String(row.experience ?? "any"),
        latitude,
        longitude,
        area: String(row.area ?? ""),
        extras: row.extras as string | string[] | null,
        teaching_mode: row.teachingMode ?? null,
      });
      const projectedV2 = projectJobV2ForViewer(hydrated, {
        isOwner: false,
        isAcceptedWorker: false,
      });
      const isOnlineOnly = projectedV2.isOnlineOnly;
      return {
        ...base,
        isOnlineOnly,
        // City-scale map center only. Never expose the exact worksite coordinates
        // through public discovery, including through the map preview.
        mapLatitude: isOnlineOnly ? null : Math.round(latitude * 10) / 10,
        mapLongitude: isOnlineOnly ? null : Math.round(longitude * 10) / 10,
        v2: projectedV2,
      };
    });
  return {
    items,
    nextCursor: result.results.length > pageSize ? input.cursor + pageSize : null,
    order: kind === "job" ? "distance_asc" : "id",
  };
}
