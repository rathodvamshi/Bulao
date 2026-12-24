import {
  MAX_ORGS_PER_USER,
  buildOrgHandleBase,
  coarseCoord,
  createOrganizationSchema,
  deleteOrganizationSchema,
  normalizeOrgName,
  organizationSearchSchema,
  reportOrganizationSchema,
  updateOrganizationSchema,
} from "@bulao/domain";
import { ApiError } from "../../middleware/errors";
import { fetchPublicActiveJobsForProvider } from "../jobs/routes";

const NAME_CHANGE_COOLDOWN_SEC = 30 * 86400;
const AUTO_HIDE_REPORT_THRESHOLD = 3;

const nowSec = () => Math.floor(Date.now() / 1000);

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function generateUniqueHandle(db: D1Database, name: string, area: string): Promise<string> {
  const base = buildOrgHandleBase(name, area);
  const existing = await db
    .prepare("SELECT id FROM organizations WHERE handle = ? LIMIT 1")
    .bind(base)
    .first();
  if (!existing) return base;
  for (let i = 0; i < 5; i++) {
    const suffix = crypto.randomUUID().slice(0, 4).toLowerCase();
    const candidate = `${base.slice(0, 43)}-${suffix}`;
    const taken = await db
      .prepare("SELECT id FROM organizations WHERE handle = ? LIMIT 1")
      .bind(candidate)
      .first();
    if (!taken) return candidate;
  }
  return `${base.slice(0, 39)}-${crypto.randomUUID().slice(0, 8).toLowerCase()}`;
}

async function assertBrandNameNotLocked(
  db: D1Database,
  nameNormalized: string,
  excludeOrgId?: string,
): Promise<void> {
  const locked = await db
    .prepare(
      `SELECT id FROM organizations
       WHERE name_normalized = ?
         AND verification_status = 'verified'
         AND deleted_at IS NULL
         AND (? IS NULL OR id != ?)
       LIMIT 1`,
    )
    .bind(nameNormalized, excludeOrgId ?? null, excludeOrgId ?? null)
    .first();
  if (locked) {
    throw new ApiError(
      "BRAND_NAME_LOCKED",
      409,
      "This organization name is already verified by another owner.",
    );
  }
}

function mapOrgRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    ownerUserId: String(row.ownerUserId ?? row.owner_user_id),
    handle: String(row.handle),
    name: String(row.name),
    orgType: String(row.orgType ?? row.org_type),
    customOrgType: row.customOrgType ?? row.custom_org_type ?? null,
    logoUrl: row.logoUrl ?? row.logo_url ?? null,
    coverUrl: row.coverUrl ?? row.cover_url ?? null,
    about: String(row.about ?? ""),
    area: String(row.area ?? ""),
    coarseLat: Number(row.coarseLat ?? row.coarse_lat ?? 0),
    coarseLng: Number(row.coarseLng ?? row.coarse_lng ?? 0),
    usesJobs: Boolean(row.usesJobs ?? row.uses_jobs),
    usesServices: Boolean(row.usesServices ?? row.uses_services),
    verificationStatus: String(row.verificationStatus ?? row.verification_status ?? "unverified"),
    activeJobsCount: Number(row.activeJobsCount ?? row.active_jobs_count ?? 0),
    totalHiresCount: Number(row.totalHiresCount ?? row.total_hires_count ?? 0),
    status: String(row.status ?? "active"),
    createdAt: Number(row.createdAt ?? row.created_at ?? 0),
    updatedAt: Number(row.updatedAt ?? row.updated_at ?? 0),
  };
}

export async function createOrganization(
  db: D1Database,
  userId: string,
  rawBody: unknown,
) {
  const input = createOrganizationSchema.parse(rawBody);

  const countRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM organizations WHERE owner_user_id = ? AND deleted_at IS NULL")
    .bind(userId)
    .first<{ cnt: number }>();
  if (Number(countRow?.cnt ?? 0) >= MAX_ORGS_PER_USER) {
    throw new ApiError(
      "ORG_LIMIT_REACHED",
      409,
      `You can create up to ${MAX_ORGS_PER_USER} organizations.`,
    );
  }

  const nameNormalized = normalizeOrgName(input.name);
  await assertBrandNameNotLocked(db, nameNormalized);

  const regId = input.registrationId?.trim() || null;
  if (regId) {
    const regTaken = await db
      .prepare(
        "SELECT id FROM organizations WHERE registration_id = ? AND deleted_at IS NULL LIMIT 1",
      )
      .bind(regId)
      .first();
    if (regTaken) {
      throw new ApiError(
        "REGISTRATION_ID_TAKEN",
        409,
        "This registration ID is already linked to another organization.",
      );
    }
  }

  const id = `org_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const handle = await generateUniqueHandle(db, input.name, input.area);
  const ts = nowSec();
  const cLat = coarseCoord(input.latitude);
  const cLng = coarseCoord(input.longitude);

  const insertRes = await db
    .prepare(
      `INSERT INTO organizations (
        id, owner_user_id, handle, name, name_normalized, org_type, custom_org_type,
        logo_url, cover_url, about, area, coarse_lat, coarse_lng,
        uses_jobs, uses_services, verification_status, registration_id,
        active_jobs_count, total_hires_count, report_count, status,
        created_at, updated_at
      )
      SELECT
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', ?, 0, 0, 0, 'active', ?, ?
      WHERE (
        SELECT COUNT(*) FROM organizations WHERE owner_user_id = ? AND deleted_at IS NULL
      ) < ?`,
    )
    .bind(
      id,
      userId,
      handle,
      input.name,
      nameNormalized,
      input.orgType,
      input.orgType === "other" ? (input.customOrgType?.trim() || null) : null,
      input.logoUrl,
      input.coverUrl,
      input.about,
      input.area,
      cLat,
      cLng,
      input.usesJobs ? 1 : 0,
      input.usesServices ? 1 : 0,
      regId,
      ts,
      ts,
      userId,
      MAX_ORGS_PER_USER,
    )
    .run();

  if (Number(insertRes.meta?.changes ?? 0) === 0) {
    throw new ApiError(
      "ORG_LIMIT_REACHED",
      409,
      `You can create up to ${MAX_ORGS_PER_USER} organizations.`,
    );
  }

  await db
    .prepare(
      "UPDATE organizations SET status = 'inactive', updated_at = ? WHERE owner_user_id = ? AND id != ? AND deleted_at IS NULL AND status = 'active'",
    )
    .bind(ts, userId, id)
    .run();

  return getOrganizationByIdForOwner(db, userId, id);
}

async function getOrganizationByIdForOwner(db: D1Database, userId: string, orgId: string) {
  const row = await db
    .prepare(
      `SELECT o.*,
        (SELECT COUNT(*) FROM organization_followers f WHERE f.organization_id = o.id) AS followersCount
       FROM organizations o
       WHERE o.id = ? AND o.owner_user_id = ? AND o.deleted_at IS NULL
       LIMIT 1`,
    )
    .bind(orgId, userId)
    .first<Record<string, any>>();
  if (!row) return null;
  return {
    ...mapOrgRow(row),
    registrationId: row.registration_id ?? null,
    followersCount: Number(row.followersCount ?? 0),
    nameChangedAt: row.name_changed_at ? Number(row.name_changed_at) : null,
  };
}

export async function listMyOrganizations(db: D1Database, userId: string) {
  const res = await db
    .prepare(
      `SELECT o.*,
        (SELECT COUNT(*) FROM organization_followers f WHERE f.organization_id = o.id) AS followersCount
       FROM organizations o
       WHERE o.owner_user_id = ? AND o.deleted_at IS NULL
       ORDER BY CASE WHEN o.status = 'active' THEN 0 ELSE 1 END, o.created_at ASC`,
    )
    .bind(userId)
    .all<Record<string, any>>();
  const items = (res.results || []).map((row) => ({
    ...mapOrgRow(row),
    registrationId: row.registration_id ?? null,
    followersCount: Number(row.followersCount ?? 0),
    nameChangedAt: row.name_changed_at ? Number(row.name_changed_at) : null,
  }));
  const active = items.find((o) => o.status === "active") ?? null;
  return {
    active,
    items,
    maxOrgs: MAX_ORGS_PER_USER,
  };
}

export async function activateOrganization(db: D1Database, userId: string, orgId: string) {
  const target = await db
    .prepare("SELECT id FROM organizations WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL LIMIT 1")
    .bind(orgId, userId)
    .first();
  if (!target) throw new ApiError("NOT_FOUND", 404);
  const ts = nowSec();
  await db.batch([
    db
      .prepare(
        "UPDATE organizations SET status = 'inactive', updated_at = ? WHERE owner_user_id = ? AND id != ? AND deleted_at IS NULL AND status = 'active'",
      )
      .bind(ts, userId, orgId),
    db
      .prepare(
        "UPDATE organizations SET status = 'active', updated_at = ? WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL",
      )
      .bind(ts, orgId, userId),
  ]);
  return getOrganizationByIdForOwner(db, userId, orgId);
}

export async function getMyOrganization(db: D1Database, userId: string) {
  const list = await listMyOrganizations(db, userId);
  return list.active ?? list.items[0] ?? null;
}

export async function updateOrganization(
  db: D1Database,
  userId: string,
  orgId: string,
  rawBody: unknown,
) {
  const input = updateOrganizationSchema.parse(rawBody);
  const current = await db
    .prepare("SELECT * FROM organizations WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL LIMIT 1")
    .bind(orgId, userId)
    .first<Record<string, any>>();
  if (!current) throw new ApiError("NOT_FOUND", 404);

  const ts = nowSec();
  let nextName = String(current.name);
  let nextNameNorm = String(current.name_normalized);
  let nextNameChangedAt = current.name_changed_at ? Number(current.name_changed_at) : null;

  if (input.name && input.name !== current.name) {
    nextName = input.name;
    nextNameNorm = normalizeOrgName(input.name);
    await assertBrandNameNotLocked(db, nextNameNorm, orgId);
    nextNameChangedAt = ts;
  }

  const nextUsesJobs = input.usesJobs !== undefined ? input.usesJobs : Boolean(current.uses_jobs);
  const nextUsesServices =
    input.usesServices !== undefined ? input.usesServices : Boolean(current.uses_services);
  if (!nextUsesJobs && !nextUsesServices) {
    throw new ApiError("VALIDATION_ERROR", 400, "Select at least one: Hire workers or Offer services.");
  }

  const regId =
    input.registrationId !== undefined
      ? input.registrationId?.trim() || null
      : (current.registration_id ?? null);
  if (regId && regId !== current.registration_id) {
    const regTaken = await db
      .prepare(
        "SELECT id FROM organizations WHERE registration_id = ? AND id != ? AND deleted_at IS NULL LIMIT 1",
      )
      .bind(regId, orgId)
      .first();
    if (regTaken) {
      throw new ApiError("REGISTRATION_ID_TAKEN", 409, "This registration ID is already linked to another organization.");
    }
  }

  const nextLat = input.latitude !== undefined ? coarseCoord(input.latitude) : Number(current.coarse_lat);
  const nextLng = input.longitude !== undefined ? coarseCoord(input.longitude) : Number(current.coarse_lng);

  const nextStatus = input.status ?? current.status;
  const stmts = [];
  if (nextStatus === "active") {
    stmts.push(
      db
        .prepare(
          "UPDATE organizations SET status = 'inactive', updated_at = ? WHERE owner_user_id = ? AND id != ? AND deleted_at IS NULL AND status = 'active'",
        )
        .bind(ts, userId, orgId),
    );
  }
  const nextOrgType = input.orgType ?? current.org_type;
  const nextCustomOrgType =
    nextOrgType === "other"
      ? input.customOrgType !== undefined
        ? input.customOrgType?.trim() || null
        : (current.custom_org_type ?? null)
      : null;

  stmts.push(
    db
      .prepare(
        `UPDATE organizations
         SET name = ?, name_normalized = ?, name_changed_at = ?,
             org_type = ?, custom_org_type = ?, area = ?, coarse_lat = ?, coarse_lng = ?,
             about = ?, logo_url = ?, cover_url = ?, uses_jobs = ?, uses_services = ?,
             registration_id = ?, status = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
      )
      .bind(
        nextName,
        nextNameNorm,
        nextNameChangedAt,
        nextOrgType,
        nextCustomOrgType,
        input.area ?? current.area,
        nextLat,
        nextLng,
        input.about ?? current.about,
        input.logoUrl !== undefined ? input.logoUrl : current.logo_url,
        input.coverUrl !== undefined ? input.coverUrl : current.cover_url,
        nextUsesJobs ? 1 : 0,
        nextUsesServices ? 1 : 0,
        regId,
        nextStatus,
        ts,
        orgId,
        userId,
      ),
  );
  await db.batch(stmts);

  return getOrganizationByIdForOwner(db, userId, orgId);
}

export async function deleteOrganization(
  db: D1Database,
  userId: string,
  orgId: string,
  rawBody: unknown,
) {
  const { activeJobsAction } = deleteOrganizationSchema.parse(rawBody ?? {});
  const current = await db
    .prepare("SELECT id FROM organizations WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL LIMIT 1")
    .bind(orgId, userId)
    .first();
  if (!current) throw new ApiError("NOT_FOUND", 404);

  const ts = nowSec();
  await db
    .prepare(
      `UPDATE organizations
       SET status = 'archived', deleted_at = ?, updated_at = ?, active_jobs_count = 0
       WHERE id = ? AND owner_user_id = ?`,
    )
    .bind(ts, ts, orgId, userId)
    .run();

  if (activeJobsAction === "close_jobs") {
    await db
      .prepare(
        `UPDATE jobs
         SET status = 'CLOSED', close_reason = 'organization_archived', updated_at = ?
         WHERE owner_id = ? AND organization_id = ? AND UPPER(status) = 'PUBLISHED'`,
      )
      .bind(ts, userId, orgId)
      .run();
  } else {
    // Revert active jobs back to personal user name; completed/archived history keeps posted_as_name snapshot
    await db
      .prepare(
        `UPDATE jobs
         SET organization_id = NULL, posted_as_name = NULL, updated_at = ?
         WHERE owner_id = ? AND organization_id = ? AND UPPER(status) = 'PUBLISHED'`,
      )
      .bind(ts, userId, orgId)
      .run();
  }

  return { deleted: true, activeJobsAction };
}

export async function searchOrganizations(
  db: D1Database,
  rawQuery: Record<string, string | undefined>,
) {
  const params = organizationSearchSchema.parse(rawQuery);
  const qNorm = normalizeOrgName(params.q || "");

  const conditions: string[] = [
    "o.deleted_at IS NULL",
    "o.status = 'active'",
    `o.report_count < ${AUTO_HIDE_REPORT_THRESHOLD}`,
    "u.suspended = 0",
  ];
  const binds: unknown[] = [];

  if (qNorm) {
    conditions.push("(o.name_normalized LIKE ? OR LOWER(o.area) LIKE ?)");
    binds.push(`%${qNorm}%`, `%${qNorm}%`);
  }
  if (params.orgType) {
    conditions.push("o.org_type = ?");
    binds.push(params.orgType);
  }
  if (params.hiringNow) {
    conditions.push("o.active_jobs_count > 0");
  }
  if (params.verifiedOnly) {
    conditions.push("o.verification_status = 'verified'");
  }

  const hasLocation = params.lat !== undefined && params.lng !== undefined;
  if (hasLocation && params.radiusKm !== undefined) {
    const latDelta = params.radiusKm / 111 + 0.15;
    const lngDelta = params.radiusKm / (111 * Math.max(0.2, Math.cos((params.lat! * Math.PI) / 180))) + 0.15;
    conditions.push("o.coarse_lat BETWEEN ? AND ?");
    conditions.push("o.coarse_lng BETWEEN ? AND ?");
    binds.push(
      params.lat! - latDelta,
      params.lat! + latDelta,
      params.lng! - lngDelta,
      params.lng! + lngDelta,
    );
  }

  const sql = `
    SELECT
      o.*,
      (SELECT ROUND(AVG(r.stars), 1)
       FROM reviews r
       JOIN interactions i ON i.id = r.interaction_id
       JOIN jobs j ON j.id = i.job_id
       WHERE r.target_id = o.owner_user_id AND i.kind = 'job' AND i.status = 'COMPLETED'
         AND j.organization_id = o.id
      ) AS rating,
      (SELECT COUNT(r.id)
       FROM reviews r
       JOIN interactions i ON i.id = r.interaction_id
       JOIN jobs j ON j.id = i.job_id
       WHERE r.target_id = o.owner_user_id AND i.kind = 'job' AND i.status = 'COMPLETED'
         AND j.organization_id = o.id
      ) AS totalReviews
    FROM organizations o
    JOIN users u ON u.id = o.owner_user_id
    WHERE ${conditions.join(" AND ")}
    LIMIT 250
  `;

  const result = await db.prepare(sql).bind(...binds).all<Record<string, any>>();
  const rows = result.results || [];

  let mapped = rows.map((row) => {
    const org = mapOrgRow(row);
    const rating = row.rating !== null && row.rating !== undefined ? Number(row.rating) : null;
    const totalReviews = Number(row.totalReviews ?? 0);
    const distanceKm = hasLocation
      ? Math.round(haversineKm(params.lat!, params.lng!, org.coarseLat, org.coarseLng) * 10) / 10
      : null;

    return {
      ...org,
      rating,
      totalReviews,
      isNew: totalReviews === 0,
      distanceKm,
    };
  });

  if (hasLocation && params.radiusKm !== undefined) {
    mapped = mapped.filter((o) => o.distanceKm === null || o.distanceKm <= params.radiusKm! + 12);
  }

  mapped.sort((a, b) => {
    if (params.sort === "nearest") {
      return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999) || b.activeJobsCount - a.activeJobsCount;
    }
    if (params.sort === "farthest") {
      return (b.distanceKm ?? -1) - (a.distanceKm ?? -1) || b.activeJobsCount - a.activeJobsCount;
    }
    if (params.sort === "highest_rated") {
      // Rated orgs come first (sorted by rating DESC, reviews DESC),
      // followed immediately by unrated ("New") orgs sorted by nearest distance — never hiding them!
      const aRated = a.totalReviews > 0 ? 1 : 0;
      const bRated = b.totalReviews > 0 ? 1 : 0;
      if (aRated !== bRated) return bRated - aRated;
      if (aRated === 1 && bRated === 1) {
        const diff = (b.rating ?? 0) - (a.rating ?? 0);
        if (diff !== 0) return diff;
        if (b.totalReviews !== a.totalReviews) return b.totalReviews - a.totalReviews;
      }
      return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
    }
    if (params.sort === "hiring_now") {
      if ((b.activeJobsCount > 0 ? 1 : 0) !== (a.activeJobsCount > 0 ? 1 : 0)) {
        return (b.activeJobsCount > 0 ? 1 : 0) - (a.activeJobsCount > 0 ? 1 : 0);
      }
      if (b.activeJobsCount !== a.activeJobsCount) return b.activeJobsCount - a.activeJobsCount;
      return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
    }

    // "recommended" (default): balanced score fair to new/unrated orgs
    const score = (o: typeof a) => {
      let s = 0;
      if (qNorm && normalizeOrgName(o.name).startsWith(qNorm)) s += 40;
      if (o.activeJobsCount > 0) s += 25;
      if (o.verificationStatus === "verified") s += 15;
      if (o.rating !== null && o.rating >= 4.0) s += 10;
      if (o.distanceKm !== null) s += Math.max(0, 20 - o.distanceKm);
      return s;
    };
    return score(b) - score(a);
  });

  const total = mapped.length;
  const items = mapped.slice(params.offset, params.offset + params.limit);

  return {
    items,
    total,
    limit: params.limit,
    offset: params.offset,
    hasMore: params.offset + items.length < total,
  };
}

export async function getOrganizationPublicProfile(
  db: D1Database,
  orgIdOrHandle: string,
  viewerUserId?: string,
) {
  const row = await db
    .prepare(
      `SELECT o.*,
        (SELECT COUNT(*) FROM organization_followers f WHERE f.organization_id = o.id) AS followersCount,
        (SELECT ROUND(AVG(r.stars), 1)
         FROM reviews r
         JOIN interactions i ON i.id = r.interaction_id
         JOIN jobs j ON j.id = i.job_id
         WHERE r.target_id = o.owner_user_id AND i.kind = 'job' AND i.status = 'COMPLETED'
           AND j.organization_id = o.id
        ) AS rating,
        (SELECT COUNT(r.id)
         FROM reviews r
         JOIN interactions i ON i.id = r.interaction_id
         JOIN jobs j ON j.id = i.job_id
         WHERE r.target_id = o.owner_user_id AND i.kind = 'job' AND i.status = 'COMPLETED'
           AND j.organization_id = o.id
        ) AS totalReviews
       FROM organizations o
       JOIN users u ON u.id = o.owner_user_id
       WHERE (o.id = ? OR o.handle = ?)
         AND o.deleted_at IS NULL
         AND o.status != 'archived'
         AND u.suspended = 0
       LIMIT 1`,
    )
    .bind(orgIdOrHandle, orgIdOrHandle)
    .first<Record<string, any>>();

  if (!row) throw new ApiError("NOT_FOUND", 404);

  const org = mapOrgRow(row);
  const isOwner = Boolean(viewerUserId && viewerUserId === org.ownerUserId);
  if (row.status !== "active" && !isOwner) {
    throw new ApiError("NOT_FOUND", 404);
  }

  let isFollowing = false;
  if (viewerUserId && !isOwner) {
    const followRow = await db
      .prepare("SELECT 1 FROM organization_followers WHERE organization_id = ? AND user_id = ? LIMIT 1")
      .bind(org.id, viewerUserId)
      .first();
    isFollowing = Boolean(followRow);
  }

  const allOwnerJobs = await fetchPublicActiveJobsForProvider(db, org.ownerUserId, viewerUserId);
  const orgJobs = allOwnerJobs.filter(
    (j: any) => j.organizationId === org.id,
  );

  let services: any[] = [];
  if (org.usesServices) {
    const svcRes = await db
      .prepare(
        `SELECT sp.id, sp.category_id AS categoryId, sp.title, sp.description, sp.area,
                sp.service_mode AS serviceMode, sp.pricing_model AS pricingModel,
                sp.base_price_paise AS basePricePaise, sp.available,
                COALESCE(c.name, 'Service') AS categoryName, COALESCE(c.icon, '🛠️') AS categoryIcon
         FROM service_profiles sp
         LEFT JOIN categories c ON c.id = sp.category_id
         WHERE sp.user_id = ? AND sp.archived_at IS NULL AND sp.available = 1
         ORDER BY sp.created_at DESC
         LIMIT 10`,
      )
      .bind(org.ownerUserId)
      .all();
    services = svcRes.results || [];
  }

  const totalReviews = Number(row.totalReviews ?? 0);
  return {
    ...org,
    followersCount: Number(row.followersCount ?? 0),
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    totalReviews,
    isNew: totalReviews === 0,
    isOwner,
    isFollowing,
    activeJobs: orgJobs,
    services,
  };
}

export async function followOrganization(db: D1Database, userId: string, orgId: string) {
  const org = await db
    .prepare("SELECT id, owner_user_id FROM organizations WHERE id = ? AND deleted_at IS NULL AND status = 'active' LIMIT 1")
    .bind(orgId)
    .first<{ id: string; owner_user_id: string }>();
  if (!org) throw new ApiError("NOT_FOUND", 404);
  if (org.owner_user_id === userId) {
    throw new ApiError("CANNOT_FOLLOW_OWN_ORG", 400, "You cannot follow your own organization.");
  }
  await db
    .prepare(
      `INSERT OR IGNORE INTO organization_followers (organization_id, user_id, created_at)
       VALUES (?, ?, ?)`,
    )
    .bind(orgId, userId, nowSec())
    .run();
  return { following: true };
}

export async function unfollowOrganization(db: D1Database, userId: string, orgId: string) {
  await db
    .prepare("DELETE FROM organization_followers WHERE organization_id = ? AND user_id = ?")
    .bind(orgId, userId)
    .run();
  return { following: false };
}

export async function reportOrganization(
  db: D1Database,
  userId: string,
  orgId: string,
  rawBody: unknown,
) {
  const { reason, details } = reportOrganizationSchema.parse(rawBody);
  const org = await db
    .prepare("SELECT id, owner_user_id FROM organizations WHERE id = ? AND deleted_at IS NULL LIMIT 1")
    .bind(orgId)
    .first<{ id: string; owner_user_id: string }>();
  if (!org) throw new ApiError("NOT_FOUND", 404);
  if (org.owner_user_id === userId) {
    throw new ApiError("CANNOT_REPORT_OWN_ORG", 400, "You cannot report your own organization.");
  }

  const existing = await db
    .prepare("SELECT id FROM organization_reports WHERE organization_id = ? AND reporter_user_id = ? LIMIT 1")
    .bind(orgId, userId)
    .first();
  if (existing) {
    throw new ApiError("ALREADY_REPORTED", 409, "You have already reported this organization.");
  }

  const reportId = `orgrpt_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  await db
    .prepare(
      `INSERT INTO organization_reports (id, organization_id, reporter_user_id, reason, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(reportId, orgId, userId, reason, details, nowSec())
    .run();

  await db
    .prepare(
      `UPDATE organizations
       SET report_count = report_count + 1,
           status = CASE WHEN report_count + 1 >= ? THEN 'inactive' ELSE status END,
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(AUTO_HIDE_REPORT_THRESHOLD, nowSec(), orgId)
    .run();

  return { reported: true };
}
