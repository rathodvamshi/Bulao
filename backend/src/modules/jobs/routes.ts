import { dispatchPendingPushes } from "../notifications/push";
import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import type { D1Database } from "@cloudflare/workers-types";
import {
  formatDirectPhone,
  hydrateJobDraftV2FromStorage,
  projectJobV2ForViewer,
  supportedLanguageSchema,
} from "@bulao/domain";
import type { AppEnv } from "../../config/env";
import { jobs } from "../../db/schema";

import { ApiError, ok } from "../../middleware/errors";
import { now, requireAuth, rateLimit, identify } from "../auth/session";
import { nearby } from "../locations/search";
import { assertUnblocked } from "../trust/permissions";
import { getCataloguePayloadWithEtag } from "./catalogue";
import { fetchJobAssignments } from "./repository";
import {
  applyToJobV2Workflow,
  closeJobWorkflow,
  createJobWorkflow,
  getJobForEditWorkflow,
  manageJobDemoWorkflow,
  reportJobWorkflow,
  repostJobWorkflow,
  updateJobWorkflow,
} from "./service";

export const jobRoutes = new Hono<AppEnv>();

function asCount(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function trendPct(current: number, previous: number): number | null {
  if (current === 0 && previous === 0) return null;
  if (previous === 0) return 100;
  return Math.round(((current - previous) / previous) * 100);
}

// ── GET /jobs/catalogue (Authoritative V2 Catalogue Snapshot with ETag) ──
jobRoutes.get("/catalogue", (c) => {
  const { etag, version, catalogue } = getCataloguePayloadWithEtag();
  if (c.req.header("If-None-Match") === etag) {
    return c.body(null, 304, {
      ETag: etag,
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    });
  }
  c.header("ETag", etag);
  c.header("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
  return ok(c, { version, catalogue });
});

// ── GET /jobs (Discovery) ──
jobRoutes.get("/", async (c) => ok(c, await nearby(c, "job")));

// Archive a listing while retaining its immutable work and reputation history.
export async function archiveJobAndCloseRelations(
  db: D1Database,
  jobId: string,
  userId: string,
) {
  const job = await db
    .prepare("SELECT id, owner_id, title, role_id, pay_paise, pay_unit FROM jobs WHERE id = ?")
    .bind(jobId)
    .first<{
      id: string;
      owner_id: string;
      title: string;
      role_id: string;
      pay_paise: number;
      pay_unit: string;
    }>();

  if (!job) {
    throw new ApiError("JOB_NOT_FOUND", 404, "This job could not be found.");
  }
  if (job.owner_id !== userId) {
    throw new ApiError("UNAUTHORIZED", 403, "Only the job provider can delete this job.");
  }

  const nowTs = now();

  // 1. Preserve immutable snapshot of job title, role, pay on all related interactions (if columns exist)
  try {
    await db
      .prepare(
        `UPDATE interactions
         SET job_title_snapshot = COALESCE(NULLIF(job_title_snapshot, ''), ?),
             role_name_snapshot = COALESCE(NULLIF(role_name_snapshot, ''), (SELECT name FROM roles WHERE id = ?), 'Worker'),
             pay_paise_snapshot = COALESCE(pay_paise_snapshot, ?),
             pay_unit_snapshot = COALESCE(pay_unit_snapshot, ?)
         WHERE job_id = ?`,
      )
      .bind(job.title || "", job.role_id, job.pay_paise, job.pay_unit, jobId)
      .run();
  } catch {
    // Columns from migration 0027 may not be present in all environments yet
  }

  // 2. Close the listing first. The acceptance trigger rejects new hires once
  // status is DELETED, so a concurrent accept cannot slip into the close flow.
  await db
    .prepare(
      "UPDATE jobs SET status = 'DELETED', deleted_at = COALESCE(deleted_at, ?), archived_at = COALESCE(archived_at, ?) WHERE id = ? AND owner_id = ?",
    )
    .bind(nowTs, nowTs, jobId, userId)
    .run();

  // The migration trigger normally closes these rows atomically with the job.
  // This guarded repair also handles databases that have not applied that trigger yet.
  await db.prepare(`
    UPDATE interactions
    SET status = 'CANCELLED', cancelled_by = ?,
        cancellation_reason = 'Job closed by employer', cancelled_at = ?
    WHERE job_id = ? AND kind = 'job'
      AND (status IN ('PENDING', 'ACCEPTED', 'IN_PROGRESS')
        OR (status = 'CANCELLED' AND cancelled_by IS NULL))
  `).bind(userId, nowTs, jobId).run();

  // The job-close trigger cancels open applications, records the provider, and
  // notifies affected seekers. Remove stale provider-side application alerts.
  await db
    .prepare("DELETE FROM notifications WHERE json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.jobId') = ? AND type IN ('APPLICATION_CREATED', 'JOB_APPLICATION_ALERT')")
    .bind(jobId)
    .run();

  try {
    await db
      .prepare("UPDATE job_notification_outbox SET status = 'CANCELLED' WHERE job_id = ? AND status = 'PENDING'")
      .bind(jobId)
      .run();
  } catch {
    // Outbox table may be absent on legacy test schemas
  }

  return { id: jobId, deleted: true, status: "DELETED" };
}

// Kept as an export alias for existing callers while the lifecycle name is updated.
export const deleteJobAndPurgeRelations = archiveJobAndCloseRelations;

// ── DELETE /jobs/:id (Archive listing and retain work history) ──
jobRoutes.delete("/:id", requireAuth, async (c) => {
  const jobId = c.req.param("id");
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-write:${userId}`, 60, 3600);
  const result = await archiveJobAndCloseRelations(c.env.DB, jobId, userId);
  return ok(c, result);
});

// ── POST /jobs/:id/action (Status Change or Delete) ──
jobRoutes.post("/:id/action", requireAuth, async (c) => {
  const { action } = z
    .object({ action: z.enum(["pause", "publish", "cancel", "delete"]) })
    .parse(await c.req.json());

  const jobId = c.req.param("id");
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-write:${userId}`, 60, 3600);

  if (action === "delete") {
    const result = await archiveJobAndCloseRelations(c.env.DB, jobId, userId);
    return ok(c, { ...result, status: "DELETED" });
  }

  const row = await drizzle(c.env.DB)
    .select()
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .get();
  if (!row) throw new ApiError("JOB_NOT_FOUND", 404);
  if (row.ownerId !== userId) throw new ApiError("UNAUTHORIZED", 403);
  let next =
    action === "pause" && row.status === "PUBLISHED"
      ? "PAUSED"
      : action === "publish" && row.status === "PAUSED"
        ? "PUBLISHED"
        : action === "cancel" &&
            ["PUBLISHED", "PAUSED", "FILLED"].includes(row.status)
          ? "CANCELLED"
          : null;
  if (action === "publish" && row.status === "PAUSED") {
    const reserved = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM interactions WHERE job_id=? AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')").bind(row.id).first<{ count: number }>();
    const withinWindow = row.duration === "ongoing" || (row.endsAt != null && row.endsAt >= now() - 7 * 86400) || row.startsAt >= now() - 30 * 86400;
    next = !withinWindow ? "EXPIRED" : asCount(reserved?.count) >= row.workers ? "FILLED" : "PUBLISHED";
  }
  if (!next) throw new ApiError("INVALID_TRANSITION", 409);
  const changed = await c.env.DB.prepare(
    "UPDATE jobs SET status=? WHERE id=? AND owner_id=? AND status=? RETURNING id,status",
  )
    .bind(next, row.id, userId, row.status)
    .first();
  if (!changed) throw new ApiError("STATE_CHANGED", 409);

  if (row.organizationId && row.status !== next) {
    try {
      if (row.status === "PUBLISHED" && next !== "PUBLISHED") {
        await c.env.DB.prepare(
          "UPDATE organizations SET active_jobs_count = MAX(0, active_jobs_count - 1), updated_at = ? WHERE id = ?",
        ).bind(now(), row.organizationId).run();
      } else if (row.status !== "PUBLISHED" && next === "PUBLISHED") {
        await c.env.DB.prepare(
          "UPDATE organizations SET active_jobs_count = active_jobs_count + 1, updated_at = ? WHERE id = ?",
        ).bind(now(), row.organizationId).run();
      }
    } catch {
      // Graceful no-op on pre-0040 schemas
    }
  }

  if (action === "cancel") {
    // The migrated trigger normally records this with the status change; repair
    // legacy databases whose older trigger only changed the status.
    await c.env.DB.prepare(`
      UPDATE interactions
      SET cancelled_by = ?, cancellation_reason = 'Job closed by employer', cancelled_at = ?
      WHERE job_id = ? AND kind = 'job' AND status = 'CANCELLED' AND cancelled_by IS NULL
    `).bind(userId, now(), row.id).run();
    await c.env.DB.prepare(
      "DELETE FROM notifications WHERE json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.jobId') = ? AND type IN ('APPLICATION_CREATED', 'JOB_APPLICATION_ALERT')",
    ).bind(row.id).run();
  }

  return ok(c, changed);
});

// Provider can mark accepted hires complete without a separate start step.
// Accepted work moves to IN_PROGRESS, and each seeker still confirms
// completion individually before their interaction becomes COMPLETED.
jobRoutes.post("/:id/complete-work", requireAuth, async (c) => {
  const jobId = c.req.param("id");
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-write:${userId}`, 60, 3600);
  const job = await c.env.DB.prepare(
    "SELECT id,owner_id,status FROM jobs WHERE id=?",
  ).bind(jobId).first<{ id: string; owner_id: string; status: string }>();
  if (!job) throw new ApiError("JOB_NOT_FOUND", 404, "This job could not be found.");
  if (job.owner_id !== userId) throw new ApiError("UNAUTHORIZED", 403, "Only the job provider can mark this work complete.");
  if (["CANCELLED", "DELETED"].includes(job.status)) throw new ApiError("INVALID_TRANSITION", 409, "Closed jobs cannot be marked complete.");

  const result = await c.env.DB.prepare(
    `UPDATE interactions
       SET owner_confirmed_at=?, completion_rejected_at=NULL, completion_rejected_by=NULL, completion_rejection_reason=NULL, status=CASE WHEN status='IN_PROGRESS' AND worker_confirmed_at IS NOT NULL THEN 'COMPLETED' ELSE 'IN_PROGRESS' END
     WHERE job_id=? AND owner_id=? AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS') AND owner_confirmed_at IS NULL
     RETURNING id,status`,
  ).bind(now(), jobId, userId).all<{ id: string; status: string }>();
  if (!result.success) throw new ApiError("DATABASE_ERROR", 503, "Could not update job completion. Please retry.");

  const rows = (result.results || []) as Array<{ id: string; status: string }>;
  const completedCount = rows.filter((row) => row.status === "COMPLETED").length;
  const awaitingSeekerCount = rows.length - completedCount;
  return ok(c, {
    markedCount: rows.length,
    completedCount,
    awaitingSeekerCount,
  });
});

// ── POST /jobs (Create New Job — V2 Canonical + V1 Adapter) ──
jobRoutes.post("/", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `publish:${userId}`, 30, 86400);
  const rawBody = (await c.req.json()) as Record<string, unknown>;
  const headerKey = c.req.header("Idempotency-Key");
  const result = await createJobWorkflow(c.env, userId, rawBody, headerKey);

  if (result.triggerMatch) {
    const matchTask = result.triggerMatch();
    try {
      c.executionCtx.waitUntil(matchTask);
    } catch {
      void matchTask;
    }
  }
  return ok(c, result.data);
});


// ── GET /jobs/provider/history (Top recent completed jobs and engagements) ──
jobRoutes.get("/provider/history", requireAuth, async (c) => {
  const userId = c.get("userId");
  const limit = Math.min(Math.max(Number(c.req.query("limit") || 15), 1), 50);
  const offset = Math.max(Number(c.req.query("offset") || 0), 0);
  const period = z.enum(["week", "month", "all"]).catch("all").parse((c.req.query("period") || "all").toLowerCase());
  const nowSec = now();
  const periodStart = period === "week" ? nowSec - 7 * 86400 : period === "month" ? nowSec - 30 * 86400 : 0;
  const periodClause = period === "all" ? "" : " AND COALESCE(ia.lastCompletedAt, j.created_at) >= ?";
  const periodBind = period === "all" ? [] : [periodStart];

  const activeOrgSubquery =
    "(SELECT o.id FROM organizations o WHERE o.owner_user_id = ? AND o.status = 'active' AND o.deleted_at IS NULL LIMIT 1)";
  const orgScopedHistorySql = `
    WITH active_org AS (
      SELECT COALESCE(${activeOrgSubquery}, '') AS org_id
    ),
    ia AS (
      SELECT
        i.job_id,
        SUM(CASE WHEN i.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completedCount,
        COUNT(*) AS acceptedCount,
        MAX(CASE WHEN i.status = 'COMPLETED' THEN MAX(COALESCE(i.worker_confirmed_at, i.created_at), COALESCE(i.owner_confirmed_at, i.created_at)) END) AS lastCompletedAt
      FROM interactions i
      WHERE i.owner_id = ?
        AND i.kind = 'job'
        AND i.status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')
      GROUP BY i.job_id
    ),
    filtered_jobs AS (
      SELECT
        j.id,
        j.role_id as roleId,
        j.category_id as categoryId,
        j.title as rawTitle,
        j.area,
        j.latitude,
        j.longitude,
        j.starts_at as startsAt,
        j.workers,
        COALESCE(j.experience, 'any') as experience,
        COALESCE(j.duration, 'one') as duration,
        COALESCE(j.hours, 'full') as hours,
        j.extras,
        j.details,
        j.pay_paise as payPaise,
        j.pay_unit as payUnit,
        j.status,
        j.created_at as createdAt,
        COALESCE(j.archived_at, j.deleted_at, j.created_at) as archivedAt,
        COALESCE(ia.completedCount, 0) AS completedCount,
        COALESCE(ia.acceptedCount, 0) AS acceptedCount,
        ia.lastCompletedAt AS lastCompletedAt,
        COALESCE(ia.lastCompletedAt, j.created_at) AS sortTs,
        COUNT(*) OVER () AS totalCount
      FROM jobs j
      CROSS JOIN active_org ao
      LEFT JOIN ia ON ia.job_id = j.id
      WHERE j.owner_id = ?
        AND COALESCE(j.organization_id, '') = ao.org_id
        AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id)
        AND (UPPER(j.status) IN ('COMPLETED', 'EXPIRED') OR COALESCE(ia.completedCount, 0) > 0)
        ${periodClause}
    ),
    page AS (
      SELECT *
      FROM filtered_jobs
      ORDER BY sortTs DESC, id DESC
      LIMIT ? OFFSET ?
    )
    SELECT
      p.id,
      p.roleId,
      p.categoryId,
      COALESCE(NULLIF(p.rawTitle, ''), r.name, 'Job') as title,
      COALESCE(r.icon, '💼') as roleIcon,
      COALESCE(cat.name, 'General') as categoryName,
      COALESCE(cat.icon, '📋') as categoryIcon,
      p.area,
      p.latitude,
      p.longitude,
      p.startsAt,
      p.workers,
      p.experience,
      p.duration,
      p.hours,
      p.extras,
      p.details,
      p.payPaise,
      p.payUnit,
      p.status,
      p.createdAt,
      p.archivedAt,
      p.completedCount,
      p.acceptedCount,
      p.lastCompletedAt,
      p.totalCount
    FROM page p
    LEFT JOIN roles r ON r.id = p.roleId
    LEFT JOIN categories cat ON cat.id = p.categoryId
    ORDER BY p.sortTs DESC, p.id DESC
  `;
  const orgScopedCountSql = `
    WITH active_org AS (
      SELECT COALESCE(${activeOrgSubquery}, '') AS org_id
    ),
    ia AS (
      SELECT
        i.job_id,
        SUM(CASE WHEN i.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completedCount,
        MAX(CASE WHEN i.status = 'COMPLETED' THEN MAX(COALESCE(i.worker_confirmed_at, i.created_at), COALESCE(i.owner_confirmed_at, i.created_at)) END) AS lastCompletedAt
      FROM interactions i
      WHERE i.owner_id = ?
        AND i.kind = 'job'
        AND i.status = 'COMPLETED'
      GROUP BY i.job_id
    )
    SELECT COUNT(*) as count
    FROM jobs j
    CROSS JOIN active_org ao
    LEFT JOIN ia ON ia.job_id = j.id
    WHERE j.owner_id = ?
      AND COALESCE(j.organization_id, '') = ao.org_id
      AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id)
      AND (UPPER(j.status) IN ('COMPLETED', 'EXPIRED') OR COALESCE(ia.completedCount, 0) > 0)
      ${periodClause}
  `;

  let historyQuery;
  let total = 0;
  let usedLegacyOrgFallback = false;
  try {
    historyQuery = await c.env.DB.prepare(orgScopedHistorySql)
      .bind(userId, userId, userId, userId, ...periodBind, limit, offset)
      .all();
    const firstRow = (historyQuery.results || [])[0] as any;
    if (firstRow && firstRow.totalCount !== undefined) {
      total = asCount(firstRow.totalCount);
    } else if (offset > 0) {
      const totalCountRes = await c.env.DB.prepare(orgScopedCountSql)
        .bind(userId, userId, userId, userId, ...periodBind)
        .first<{ count: number }>();
      total = asCount(totalCountRes?.count);
    }
  } catch (err) {
    if (!/no such column|no such table/i.test(String(err))) throw err;
    usedLegacyOrgFallback = true;
    const legacySelectSql = orgScopedHistorySql
      .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
      .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "");
    const legacyCountSql = orgScopedCountSql
      .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
      .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "");
    historyQuery = await c.env.DB.prepare(legacySelectSql)
      .bind(userId, userId, ...periodBind, limit, offset)
      .all();
    const firstRow = (historyQuery.results || [])[0] as any;
    if (firstRow && firstRow.totalCount !== undefined) {
      total = asCount(firstRow.totalCount);
    } else if (offset > 0) {
      const totalCountRes = await c.env.DB.prepare(legacyCountSql)
        .bind(userId, userId, ...periodBind)
        .first<{ count: number }>();
      total = asCount(totalCountRes?.count);
    }
  }
  void usedLegacyOrgFallback;

  const rows = (historyQuery.results || []).map(({ totalCount: _tc, ...rest }: any) => rest);

  const items = await (async () => {
    if (rows.length === 0) return [];
    const jobIds = rows.map((j: any) => j.id);
    const marks = jobIds.map(() => "?").join(",");
    const workersRes = await c.env.DB.prepare(`
      SELECT 
        i.job_id as jobId,
        u.id,
        u.name,
        u.photo_url as photoUrl,
        i.id as interactionId,
        i.status,
        MAX(COALESCE(i.worker_confirmed_at, i.created_at), COALESCE(i.owner_confirmed_at, i.created_at)) as completedAt,
        my_r.stars as myRating,
        my_r.body as myFeedback,
        recv_r.stars as receivedRating,
        recv_r.body as receivedFeedback
      FROM interactions i
      JOIN users u ON u.id = i.worker_id
      LEFT JOIN reviews my_r ON my_r.interaction_id = i.id AND my_r.author_id = ?
      LEFT JOIN reviews recv_r ON recv_r.interaction_id = i.id AND recv_r.target_id = ?
      WHERE i.job_id IN (${marks}) AND i.kind = 'job' AND i.status = 'COMPLETED'
      ORDER BY MAX(COALESCE(i.worker_confirmed_at, i.created_at), COALESCE(i.owner_confirmed_at, i.created_at)) DESC
    `).bind(userId, userId, ...jobIds).all();

    const workersByJob = new Map<string, any[]>();
    for (const w of workersRes.results || []) {
      const list = workersByJob.get((w as any).jobId) || [];
      if (list.length < 10) list.push(w);
      workersByJob.set((w as any).jobId, list);
    }

    return rows.map((job: any) => {
      const completedWorkers = workersByJob.get(job.id) || [];
      return {
        ...job,
        completedWorkers,
        applicantCount: asCount(job.acceptedCount),
        completedCount: asCount(job.completedCount),
        remainingWorkers: Math.max(0, Number(job.workers || 0) - asCount(job.acceptedCount)),
        hasReviews: completedWorkers.some((w: any) => w.myRating || w.receivedRating),
      };
    });
  })();

  return ok(c, {
    items,
    total,
    hasMore: offset + items.length < total,
    limit,
    offset,
  });
});

// Hide a completed job posting from this provider's history only.
jobRoutes.delete("/provider/history/:id", requireAuth, async (c) => {
  const userId = c.get("userId");
  const jobId = c.req.param("id");
  const owned = await c.env.DB.prepare("SELECT id, status FROM jobs WHERE id=? AND owner_id=?")
    .bind(jobId, userId).first<{ id: string; status: string }>();
  if (!owned) throw new ApiError("JOB_NOT_FOUND", 404, "Job history entry not found.");
  const eligible = await c.env.DB.prepare(`
    SELECT 1 FROM jobs j
    WHERE j.id = ? AND (
      UPPER(j.status) IN ('COMPLETED', 'EXPIRED')
      OR EXISTS (SELECT 1 FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status = 'COMPLETED')
    )
  `).bind(jobId).first();
  if (!eligible) throw new ApiError("INVALID_STATE", 409, "Only completed or historical jobs can be removed.");
  await c.env.DB.prepare("INSERT INTO user_hidden_job_history(user_id, job_id) VALUES(?, ?) ON CONFLICT(user_id, job_id) DO NOTHING")
    .bind(userId, jobId).run();
  return ok(c, { id: jobId, deleted: true });
});

export async function fetchPublicActiveJobsForProvider(
  db: D1Database,
  ownerId: string,
  viewerId?: string | null,
) {
  const hasUser = Boolean(viewerId);
  const viewerBinds = hasUser ? [viewerId!, viewerId!, viewerId!] : [];
  const selectWithV2Sql = `
    SELECT
      j.id,
      j.owner_id AS ownerId,
      j.role_id AS roleId,
      j.category_id AS categoryId,
      COALESCE(NULLIF(j.title, ''), r.name, 'Job') AS title,
      COALESCE(r.name, 'Worker') AS roleName,
      COALESCE(r.icon, '💼') AS roleIcon,
      COALESCE(cat.name, 'General') AS categoryName,
      COALESCE(cat.icon, '📋') AS categoryIcon,
      j.area,
      j.latitude,
      j.longitude,
      j.starts_at AS startsAt,
      j.ends_at AS endsAt,
      COALESCE(j.duration, 'one') AS duration,
      COALESCE(j.hours, 'full') AS hours,
      NULLIF(TRIM(j.start_time), '') AS startTime,
      NULLIF(TRIM(j.end_time), '') AS endTime,
      j.workers,
      j.pay_paise AS payPaise,
      j.pay_unit AS payUnit,
      COALESCE(j.details, '') AS details,
      j.status,
      j.created_at AS createdAt,
      j.organization_id AS organizationId,
      j.schema_version AS schemaVersion,
      j.canonical_payload AS canonicalPayload,
      j.teaching_mode AS teachingMode,
      (SELECT COUNT(DISTINCT i.worker_id) FROM interactions i WHERE i.job_id=j.id AND i.kind='job') AS applicantCount,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS acceptedCount,
      MAX(0, j.workers - (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))) AS remainingWorkers
      ${hasUser ? `,
      (SELECT id FROM interactions i WHERE i.job_id=j.id AND i.worker_id=? AND i.kind='job' ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, i.created_at DESC, i.id DESC LIMIT 1) AS myApplicationId,
      (SELECT status FROM interactions i WHERE i.job_id=j.id AND i.worker_id=? AND i.kind='job' ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, i.created_at DESC, i.id DESC LIMIT 1) AS myApplicationStatus,
      (SELECT assignment_key FROM interactions i WHERE i.job_id=j.id AND i.worker_id=? AND i.kind='job' ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, i.created_at DESC, i.id DESC LIMIT 1) AS myApplicationAssignmentKey` : ""}
    FROM jobs j
    LEFT JOIN roles r ON r.id = j.role_id
    LEFT JOIN categories cat ON cat.id = j.category_id
    WHERE j.owner_id = ?
      AND UPPER(j.status) = 'PUBLISHED'
      AND j.deleted_at IS NULL
      AND j.archived_at IS NULL
      AND (j.duration = 'ongoing' OR (j.ends_at IS NOT NULL AND j.ends_at >= unixepoch() - 86400) OR (j.ends_at IS NULL AND j.starts_at >= unixepoch() - 86400 * 3))
      AND (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) < j.workers
    ORDER BY j.starts_at ASC, j.created_at DESC
    LIMIT 20
  `;
  const binds = [...viewerBinds, ownerId];
  let activeJobs;
  try {
    activeJobs = await db.prepare(selectWithV2Sql).bind(...binds).all();
  } catch (err) {
    if (!String(err).includes("no such column")) throw err;
    const legacySql = selectWithV2Sql
      .replace("j.organization_id AS organizationId,", "NULL AS organizationId,")
      .replace("j.schema_version AS schemaVersion,", "1 AS schemaVersion,")
      .replace("j.canonical_payload AS canonicalPayload,", "NULL AS canonicalPayload,")
      .replace("j.teaching_mode AS teachingMode,", "NULL AS teachingMode,");
    activeJobs = await db.prepare(legacySql).bind(...binds).all();
  }
  const isOwner = Boolean(viewerId && viewerId === ownerId);
  return (activeJobs?.results ?? []).map((job: any) => {
    const isOnline = String(job.area || "").trim().toLowerCase() === "online" || /work mode\s*:\s*online/i.test(String(job.details || ""));
    const mapLatitude = !isOnline && job.latitude != null && Number.isFinite(Number(job.latitude)) ? Math.round(Number(job.latitude) * 10) / 10 : null;
    const mapLongitude = !isOnline && job.longitude != null && Number.isFinite(Number(job.longitude)) ? Math.round(Number(job.longitude) * 10) / 10 : null;
    const { canonicalPayload, schemaVersion, teachingMode, ...rest } = job;
    const hydratedDraft = hydrateJobDraftV2FromStorage(
      {
        id: job.id,
        schema_version: schemaVersion ?? 1,
        canonical_payload: canonicalPayload ?? null,
        category_id: String(job.categoryId ?? "other"),
        role_id: String(job.roleId ?? "other-role"),
        title: String(job.title ?? ""),
        details: String(job.details ?? ""),
        workers: Number(job.workers ?? 1),
        pay_paise: Number(job.payPaise ?? 0),
        pay_unit: String(job.payUnit ?? "month"),
        duration: String(job.duration ?? "ongoing"),
        starts_at: Number(job.startsAt ?? 0),
        ends_at: job.endsAt != null ? Number(job.endsAt) : null,
        start_time: job.startTime ?? undefined,
        end_time: job.endTime ?? undefined,
        latitude: isOwner && !isOnline ? Number(job.latitude ?? 0) : 0,
        longitude: isOwner && !isOnline ? Number(job.longitude ?? 0) : 0,
        area: String(job.area ?? ""),
        teaching_mode: teachingMode ?? null,
      },
      "en",
    );
    const isAcceptedWorker = Boolean(
      job.myApplicationStatus &&
      ["ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(String(job.myApplicationStatus)),
    );
    const v2 = projectJobV2ForViewer(hydratedDraft, {
      isOwner,
      isAcceptedWorker,
    });
    return {
      ...rest,
      latitude: isOwner && !isOnline ? job.latitude : null,
      longitude: isOwner && !isOnline ? job.longitude : null,
      mapLatitude,
      mapLongitude,
      v2,
    };
  });
}

// ── GET /jobs/provider/:ownerId/active (Active jobs posted by an employer) ──
jobRoutes.get("/provider/:ownerId/active", async (c) => {
  const ownerId = c.req.param("ownerId");
  const user = await identify(c.env.DB, c.req.header("Authorization"));
  return ok(c, await fetchPublicActiveJobsForProvider(c.env.DB, ownerId, user?.id));
});

// ── GET /jobs/provider/stats ──
jobRoutes.get("/provider/stats", requireAuth, async (c) => {
  const userId = c.get("userId");
  const period = z.enum(["week", "month", "all"]).catch("month").parse((c.req.query("period") || "month").toLowerCase());
  const nowSec = now();
  const windowSec = period === "week" ? 7 * 86400 : period === "all" ? nowSec : 30 * 86400;
  const currentStart = period === "all" ? 0 : nowSec - windowSec;
  const previousStart = period === "all" ? 0 : nowSec - windowSec * 2;

  // Consolidate all stats (including active Business vs Personal mode isolation)
  // into strictly 2 single-pass D1 aggregation queries using index-backed CTEs (O(N), zero O(N^2) correlation).
  const activeOrgSubquery =
    "(SELECT o.id FROM organizations o WHERE o.owner_user_id = ? AND o.status = 'active' AND o.deleted_at IS NULL LIMIT 1)";

  const jobAggSql = `
    WITH active_org AS (
      SELECT COALESCE(${activeOrgSubquery}, '') AS org_id
    )
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN UPPER(j.status) = 'PUBLISHED' AND (j.duration='ongoing' OR (j.ends_at IS NOT NULL AND j.ends_at>=unixepoch()-86400*7) OR j.starts_at>=unixepoch()-86400*30) THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN j.created_at >= ? THEN 1 ELSE 0 END) AS currentJobsCount,
      SUM(CASE WHEN j.created_at >= ? AND j.created_at < ? THEN 1 ELSE 0 END) AS previousJobsCount
    FROM jobs j
    CROSS JOIN active_org ao
    WHERE j.owner_id = ?
      AND COALESCE(j.organization_id, '') = ao.org_id
  `;

  const interactionAggSql = `
    WITH active_org AS (
      SELECT COALESCE(${activeOrgSubquery}, '') AS org_id
    ),
    dedup AS (
      SELECT
        i.status,
        i.created_at,
        i.accepted_at,
        i.worker_confirmed_at,
        i.owner_confirmed_at,
        ROW_NUMBER() OVER (
          PARTITION BY i.job_id, i.worker_id
          ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC,
                   i.created_at DESC, i.id DESC
        ) AS rn
      FROM interactions i
      JOIN jobs j ON j.id = i.job_id
      CROSS JOIN active_org ao
      WHERE i.owner_id = ?
        AND i.kind = 'job'
        AND COALESCE(j.organization_id, '') = ao.org_id
    )
    SELECT
      COUNT(*) AS allResponses,
      SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pendingResponses,
      SUM(CASE WHEN status = 'PENDING' AND created_at >= ? THEN 1 ELSE 0 END) AS pendingResponsesInPeriod,
      SUM(CASE WHEN accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED') THEN 1 ELSE 0 END) AS allAccepted,
      SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS allCompleted,
      SUM(CASE WHEN status IN ('ACCEPTED', 'IN_PROGRESS') THEN 1 ELSE 0 END) AS currentHires,
      SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS currentResponses,
      SUM(CASE WHEN created_at >= ? AND created_at < ? THEN 1 ELSE 0 END) AS previousResponses,
      SUM(CASE WHEN COALESCE(accepted_at, created_at) >= ? AND (accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')) THEN 1 ELSE 0 END) AS currentAccepted,
      SUM(CASE WHEN COALESCE(accepted_at, created_at) >= ? AND COALESCE(accepted_at, created_at) < ? AND (accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')) THEN 1 ELSE 0 END) AS previousAccepted,
      SUM(CASE WHEN MAX(COALESCE(worker_confirmed_at, created_at), COALESCE(owner_confirmed_at, created_at)) >= ? AND status = 'COMPLETED' THEN 1 ELSE 0 END) AS currentCompleted
    FROM dedup
    WHERE rn = 1
  `;

  let jobAgg: Record<string, unknown> | null = null;
  let interactionAgg: Record<string, unknown> | null = null;
  try {
    [jobAgg, interactionAgg] = await Promise.all([
      c.env.DB.prepare(jobAggSql).bind(userId, currentStart, previousStart, currentStart, userId).first<Record<string, unknown>>(),
      c.env.DB.prepare(interactionAggSql).bind(
        userId,
        userId,
        currentStart,
        currentStart,
        previousStart,
        currentStart,
        currentStart,
        previousStart,
        currentStart,
        currentStart,
      ).first<Record<string, unknown>>(),
    ]);
  } catch (err) {
    if (!/no such column|no such table/i.test(String(err))) throw err;
    const legacyJobAggSql = jobAggSql
      .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
      .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "");
    const legacyIntAggSql = interactionAggSql
      .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
      .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "");
    [jobAgg, interactionAgg] = await Promise.all([
      c.env.DB.prepare(legacyJobAggSql).bind(currentStart, previousStart, currentStart, userId).first<Record<string, unknown>>(),
      c.env.DB.prepare(legacyIntAggSql).bind(
        userId,
        currentStart,
        currentStart,
        previousStart,
        currentStart,
        currentStart,
        previousStart,
        currentStart,
        currentStart,
      ).first<Record<string, unknown>>(),
    ]);
  }

  // Headline counts are lifetime totals. Period-specific counts remain available
  // separately for period views and trends; deleting a listing must never rewrite history.
  const jobsPosted = asCount(jobAgg?.total);
  const hired = asCount(interactionAgg?.allAccepted);
  const completed = asCount(interactionAgg?.allCompleted);
  const jobsPostedInPeriod = asCount(jobAgg?.currentJobsCount);
  const hiredInPeriod = asCount(interactionAgg?.currentAccepted);
  const completedInPeriod = asCount(interactionAgg?.currentCompleted);
  const interested = period === "all" ? asCount(interactionAgg?.allResponses) : asCount(interactionAgg?.currentResponses);
  const active = asCount(jobAgg?.active);
  const pendingResponses = asCount(interactionAgg?.pendingResponses);
  const pendingResponsesInPeriod = period === "all" ? pendingResponses : asCount(interactionAgg?.pendingResponsesInPeriod);

  return ok(c, {
    jobsPosted,
    active,
    interested,
    hired,
    currentHires: asCount(interactionAgg?.currentHires),
    completed,
    jobsPostedInPeriod,
    hiredInPeriod,
    completedInPeriod,
    acceptedJobs: hired,
    activeJobsPosted: active,
    pendingResponses,
    pendingResponsesInPeriod,
    period,
    trends: {
      jobsPosted: period === "all" ? null : trendPct(jobsPostedInPeriod, asCount(jobAgg?.previousJobsCount)),
      interested: period === "all" ? null : trendPct(interested, asCount(interactionAgg?.previousResponses)),
      hired: period === "all" ? null : trendPct(hiredInPeriod, asCount(interactionAgg?.previousAccepted)),
      active: null,
    },
  });
});

// ── GET /jobs/provider/recent ──
// Default (no paginated=1): bounded 20-item preview array for ProviderDashboard.
// With paginated=1: bounded server-side pagination + tab counts across ALL active jobs for Activity.
jobRoutes.get("/provider/recent", requireAuth, async (c) => {
  const userId = c.get("userId");
  const isPaginated = c.req.query("paginated") === "1" || c.req.query("paginated") === "true";
  const activeOrgSubquery =
    "(SELECT o.id FROM organizations o WHERE o.owner_user_id = ? AND o.status = 'active' AND o.deleted_at IS NULL LIMIT 1)";

  const loadApplicantPreviews = async (jobIds: string[]) => {
    const applicantsByJob = new Map<string, any[]>();
    if (jobIds.length === 0) return applicantsByJob;
    const marks = jobIds.map(() => "?").join(",");
    const applicantsRes = await c.env.DB.prepare(`
      WITH dedup AS (
        SELECT
          i.job_id AS jobId,
          i.worker_id AS workerId,
          i.created_at AS createdAt,
          i.id AS id,
          ROW_NUMBER() OVER (
            PARTITION BY i.job_id, i.worker_id
            ORDER BY CASE WHEN i.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC,
                     i.created_at DESC, i.id DESC
          ) AS rn
        FROM interactions i
        WHERE i.job_id IN (${marks}) AND i.kind = 'job'
      ),
      ranked AS (
        SELECT
          jobId,
          workerId,
          createdAt,
          ROW_NUMBER() OVER (PARTITION BY jobId ORDER BY createdAt DESC, id DESC) AS jobRank
        FROM dedup
        WHERE rn = 1
      )
      SELECT
        ranked.jobId,
        u.id,
        u.name,
        u.photo_url as photoUrl
      FROM ranked
      JOIN users u ON u.id = ranked.workerId
      WHERE ranked.jobRank <= 4
      ORDER BY ranked.createdAt DESC
    `).bind(...jobIds).all<{ jobId: string; id: string; name: string; photoUrl: string | null }>();
    for (const app of applicantsRes.results || []) {
      const list = applicantsByJob.get(app.jobId) || [];
      if (list.length < 4) list.push({ id: app.id, name: app.name, photoUrl: app.photoUrl });
      applicantsByJob.set(app.jobId, list);
    }
    return applicantsByJob;
  };

  if (isPaginated) {
    const limit = Math.min(Math.max(Number(c.req.query("limit") || 20), 1), 50);
    const offset = Math.max(Number(c.req.query("offset") || 0), 0);
    const filter = z.enum(["active", "interested", "hired"]).catch("active").parse((c.req.query("filter") || "active").toLowerCase());
    const period = z.enum(["week", "month", "all"]).catch("all").parse((c.req.query("period") || "all").toLowerCase());
    const nowSec = now();
    const periodStart = period === "week" ? nowSec - 7 * 86400 : period === "month" ? nowSec - 30 * 86400 : 0;

    const paginatedBaseSql = `
      WITH active_org AS (
        SELECT COALESCE(${activeOrgSubquery}, '') AS org_id
      ),
      ia AS (
        SELECT
          i.job_id,
          COUNT(DISTINCT i.worker_id) AS applicantCount,
          SUM(CASE WHEN i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED') THEN 1 ELSE 0 END) AS acceptedCount,
          SUM(CASE WHEN i.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completedCount,
          SUM(CASE WHEN i.status IN ('ACCEPTED','IN_PROGRESS') AND i.owner_confirmed_at IS NULL THEN 1 ELSE 0 END) AS workAwaitingProviderCount,
          SUM(CASE WHEN i.status = 'IN_PROGRESS' AND i.owner_confirmed_at IS NOT NULL THEN 1 ELSE 0 END) AS workAwaitingSeekerCount,
          MAX(i.created_at) AS latestResponseAt,
          MAX(CASE WHEN i.accepted_at IS NOT NULL OR i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED') THEN COALESCE(i.accepted_at, i.created_at) ELSE 0 END) AS latestAcceptedAt
        FROM interactions i
        WHERE i.owner_id = ? AND i.kind = 'job'
        GROUP BY i.job_id
      ),
      active_owner_jobs AS (
        SELECT
          j.id,
          j.role_id AS roleId,
          j.category_id AS categoryId,
          j.title AS rawTitle,
          j.area,
          j.latitude,
          j.longitude,
          j.starts_at AS startsAt,
          j.workers,
          COALESCE(j.experience, 'any') AS experience,
          COALESCE(j.duration, 'one') AS duration,
          COALESCE(j.hours, 'full') AS hours,
          j.extras,
          j.details,
          j.pay_paise AS payPaise,
          j.pay_unit AS payUnit,
          j.status,
          j.created_at AS createdAt,
          j.organization_id AS organizationId,
          j.posted_as_name AS rawPostedAsName,
          COALESCE(ia.applicantCount, 0) AS applicantCount,
          COALESCE(ia.acceptedCount, 0) AS acceptedCount,
          COALESCE(ia.completedCount, 0) AS completedCount,
          COALESCE(ia.workAwaitingProviderCount, 0) AS workAwaitingProviderCount,
          COALESCE(ia.workAwaitingSeekerCount, 0) AS workAwaitingSeekerCount,
          COALESCE(ia.latestResponseAt, j.created_at) AS latestResponseAt,
          COALESCE(ia.latestAcceptedAt, 0) AS latestAcceptedAt,
          MAX(COALESCE(ia.latestResponseAt, 0), j.created_at) AS recentActivityAt
        FROM jobs j
        CROSS JOIN active_org ao
        LEFT JOIN ia ON ia.job_id = j.id
        WHERE j.owner_id = ?
          AND COALESCE(j.organization_id, '') = ao.org_id
          AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id)
          AND UPPER(j.status) IN ('PUBLISHED', 'PAUSED', 'FILLED')
          AND NOT (COALESCE(ia.completedCount, 0) > 0 AND COALESCE(ia.completedCount, 0) >= j.workers)
      )
    `;

    const filterWhere =
      filter === "interested"
        ? `WHERE applicantCount > 0${periodStart > 0 ? " AND COALESCE(latestResponseAt, createdAt) >= ?" : ""}`
        : filter === "hired"
          ? `WHERE (UPPER(status) = 'FILLED' OR acceptedCount > 0)${periodStart > 0 ? " AND COALESCE(NULLIF(latestAcceptedAt, 0), createdAt) >= ?" : ""}`
          : "";
    const orderExpr =
      filter === "interested"
        ? "latestResponseAt DESC, createdAt DESC, id DESC"
        : filter === "hired"
          ? "COALESCE(NULLIF(latestAcceptedAt, 0), createdAt) DESC, createdAt DESC, id DESC"
          : "recentActivityAt DESC, id DESC";

    const pageSql = `
      ${paginatedBaseSql},
      filtered AS (
        SELECT *, COUNT(*) OVER () AS totalCount
        FROM active_owner_jobs
        ${filterWhere}
      ),
      page AS (
        SELECT *
        FROM filtered
        ORDER BY ${orderExpr}
        LIMIT ? OFFSET ?
      )
      SELECT
        p.*,
        COALESCE(NULLIF(p.rawTitle, ''), r.name, 'Job') as title,
        COALESCE(r.icon, '💼') as roleIcon,
        COALESCE(cat.name, 'General') as categoryName,
        COALESCE(cat.icon, '📋') as categoryIcon,
        COALESCE(NULLIF(p.rawPostedAsName, ''), o.name) as postedAsName
      FROM page p
      LEFT JOIN roles r ON r.id = p.roleId
      LEFT JOIN categories cat ON cat.id = p.categoryId
      LEFT JOIN organizations o ON o.id = p.organizationId AND o.deleted_at IS NULL
      ORDER BY ${orderExpr.replace(/\b(latestResponseAt|latestAcceptedAt|recentActivityAt|createdAt|id)\b/g, "p.$1")}
    `;
    const countsSql = `
      ${paginatedBaseSql}
      SELECT
        COUNT(*) AS active,
        SUM(CASE WHEN UPPER(status) = 'PUBLISHED' THEN 1 ELSE 0 END) AS live,
        SUM(CASE WHEN UPPER(status) = 'PAUSED' THEN 1 ELSE 0 END) AS paused,
        SUM(CASE WHEN applicantCount > 0${periodStart > 0 ? " AND COALESCE(latestResponseAt, createdAt) >= ?" : ""} THEN 1 ELSE 0 END) AS interested,
        SUM(CASE WHEN (UPPER(status) = 'FILLED' OR acceptedCount > 0)${periodStart > 0 ? " AND COALESCE(NULLIF(latestAcceptedAt, 0), createdAt) >= ?" : ""} THEN 1 ELSE 0 END) AS hired
      FROM active_owner_jobs
    `;

    const periodBinds = periodStart > 0 ? [periodStart] : [];
    const filterBinds = filter === "active" ? [] : periodBinds;
    const countPeriodBinds = periodStart > 0 ? [periodStart, periodStart] : [];

    let pageRes: D1Result<Record<string, unknown>>;
    let countsRow: Record<string, unknown> | null = null;
    try {
      [pageRes, countsRow] = await Promise.all([
        c.env.DB.prepare(pageSql).bind(userId, userId, userId, userId, ...filterBinds, limit, offset).all(),
        c.env.DB.prepare(countsSql).bind(userId, userId, userId, userId, ...countPeriodBinds).first<Record<string, unknown>>(),
      ]);
    } catch (err) {
      if (!/no such column|no such table/i.test(String(err))) throw err;
      const legacyPageSql = pageSql
        .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
        .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "")
        .replace("j.organization_id AS organizationId,", "NULL AS organizationId,")
        .replace("j.posted_as_name AS rawPostedAsName,", "NULL AS rawPostedAsName,")
        .replace("COALESCE(NULLIF(p.rawPostedAsName, ''), o.name) as postedAsName", "NULL as postedAsName")
        .replace("LEFT JOIN organizations o ON o.id = p.organizationId AND o.deleted_at IS NULL", "");
      const legacyCountsSql = countsSql
        .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
        .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "")
        .replace("j.organization_id AS organizationId,", "NULL AS organizationId,")
        .replace("j.posted_as_name AS rawPostedAsName,", "NULL AS rawPostedAsName,");
      [pageRes, countsRow] = await Promise.all([
        c.env.DB.prepare(legacyPageSql).bind(userId, userId, userId, ...filterBinds, limit, offset).all(),
        c.env.DB.prepare(legacyCountsSql).bind(userId, userId, userId, ...countPeriodBinds).first<Record<string, unknown>>(),
      ]);
    }

    const pageRows = pageRes.results || [];
    const total = pageRows.length > 0
      ? asCount((pageRows[0] as any).totalCount)
      : offset === 0
        ? 0
        : filter === "active"
          ? asCount(countsRow?.active)
          : filter === "interested"
            ? asCount(countsRow?.interested)
            : asCount(countsRow?.hired);

    const jobIds = pageRows.map((r: any) => String(r.id));
    let applicantsByJob = new Map<string, any[]>();
    try {
      applicantsByJob = await loadApplicantPreviews(jobIds);
    } catch (err) {
      console.error("Error loading paginated applicant previews:", err);
    }

    const items = pageRows.map((row: any) => {
      const { rawTitle: _rt, rawPostedAsName: _rpn, totalCount: _tc, recentActivityAt: _ra, ...rest } = row;
      const acceptedCount = asCount(row.acceptedCount);
      const completedCount = asCount(row.completedCount);
      const workers = Number(row.workers || 0);
      return {
        ...rest,
        applicantCount: asCount(row.applicantCount),
        latestResponseAt: asCount(row.latestResponseAt),
        latestAcceptedAt: asCount(row.latestAcceptedAt),
        acceptedCount,
        completedCount,
        remainingWorkers: Math.max(0, workers - acceptedCount),
        workAwaitingProviderCount: asCount(row.workAwaitingProviderCount),
        workAwaitingSeekerCount: asCount(row.workAwaitingSeekerCount),
        applicants: applicantsByJob.get(String(row.id)) || [],
      };
    });

    return ok(c, {
      items,
      total,
      hasMore: offset + items.length < total,
      limit,
      offset,
      counts: {
        active: asCount(countsRow?.active),
        live: asCount(countsRow?.live),
        paused: asCount(countsRow?.paused),
        interested: asCount(countsRow?.interested),
        hired: asCount(countsRow?.hired),
      },
    });
  }

  const recentSql = `
    WITH active_org AS (
      SELECT COALESCE(${activeOrgSubquery}, '') AS org_id
    ),
    top_jobs AS (
      SELECT
        j.id,
        j.role_id as roleId,
        j.category_id as categoryId,
        j.title as rawTitle,
        j.area,
        j.latitude,
        j.longitude,
        j.starts_at as startsAt,
        j.workers,
        COALESCE(j.experience, 'any') as experience,
        COALESCE(j.duration, 'one') as duration,
        COALESCE(j.hours, 'full') as hours,
        j.extras,
        j.details,
        j.pay_paise as payPaise,
        j.pay_unit as payUnit,
        CASE
          WHEN j.status IN ('PUBLISHED','PAUSED') AND NOT (j.duration='ongoing' OR (j.ends_at IS NOT NULL AND j.ends_at>=unixepoch()-86400*7) OR j.starts_at>=unixepoch()-86400*30) THEN 'EXPIRED'
          ELSE j.status
        END AS baseStatus,
        j.created_at as createdAt,
        j.organization_id as organizationId,
        j.posted_as_name as rawPostedAsName
      FROM jobs j
      CROSS JOIN active_org ao
      WHERE j.owner_id = ?
        AND COALESCE(j.organization_id, '') = ao.org_id
        AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id)
        AND (
          UPPER(j.status) IN ('PUBLISHED', 'PENDING_REVIEW', 'PAUSED', 'FILLED', 'COMPLETED', 'EXPIRED')
          OR (j.status = 'DELETED' AND EXISTS (
            SELECT 1 FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status = 'COMPLETED'
          ))
        )
      ORDER BY j.created_at DESC
      LIMIT 20
    )
    SELECT
      tj.id,
      tj.roleId,
      tj.categoryId,
      COALESCE(NULLIF(tj.rawTitle, ''), r.name, 'Job') as title,
      COALESCE(r.icon, '💼') as roleIcon,
      COALESCE(cat.name, 'General') as categoryName,
      COALESCE(cat.icon, '📋') as categoryIcon,
      tj.area,
      tj.latitude,
      tj.longitude,
      tj.startsAt,
      tj.workers,
      tj.experience,
      tj.duration,
      tj.hours,
      tj.extras,
      tj.details,
      tj.payPaise,
      tj.payUnit,
      tj.baseStatus,
      tj.createdAt,
      tj.organizationId,
      COALESCE(NULLIF(tj.rawPostedAsName, ''), o.name) as postedAsName
    FROM top_jobs tj
    LEFT JOIN roles r ON r.id = tj.roleId
    LEFT JOIN categories cat ON cat.id = tj.categoryId
    LEFT JOIN organizations o ON o.id = tj.organizationId AND o.deleted_at IS NULL
    ORDER BY tj.createdAt DESC
  `;
  let recentJobs;
  try {
    recentJobs = await c.env.DB.prepare(recentSql).bind(userId, userId, userId).all();
  } catch (err) {
    if (!/no such column|no such table/i.test(String(err))) throw err;
    const legacyRecentSql = recentSql
      .replace(`COALESCE(${activeOrgSubquery}, '')`, "''")
      .replace("AND COALESCE(j.organization_id, '') = ao.org_id", "")
      .replace("j.organization_id as organizationId,", "NULL as organizationId,")
      .replace("j.posted_as_name as rawPostedAsName", "NULL as rawPostedAsName")
      .replace("tj.organizationId,", "NULL as organizationId,")
      .replace("COALESCE(NULLIF(tj.rawPostedAsName, ''), o.name) as postedAsName", "NULL as postedAsName")
      .replace("LEFT JOIN organizations o ON o.id = tj.organizationId AND o.deleted_at IS NULL", "");
    recentJobs = await c.env.DB.prepare(legacyRecentSql).bind(userId, userId).all();
  }

  if (!recentJobs.success) {
    console.error('DB query failed:', recentJobs.error);
    throw new ApiError("DATABASE_ERROR", 503, "Database query failed");
  }

  const jobsList = recentJobs.results || [];
  if (jobsList.length === 0) {
    return ok(c, []);
  }

  const jobIds = jobsList.map((j: any) => j.id);
  const marks = jobIds.map(() => "?").join(",");
  const countsByJob = new Map<
    string,
    {
      applicantCount: number;
      acceptedCount: number;
      completedCount: number;
      workAwaitingProviderCount: number;
      workAwaitingSeekerCount: number;
      latestResponseAt: number;
      latestAcceptedAt: number;
    }
  >();
  const applicantsByJob = new Map<string, any[]>();

  try {
    const [countsRes, loadedPreviews] = await Promise.all([
      c.env.DB.prepare(`
        SELECT
          job_id as jobId,
          COUNT(DISTINCT worker_id) as count,
          SUM(CASE WHEN status IN ('ACCEPTED','IN_PROGRESS','COMPLETED') THEN 1 ELSE 0 END) as acceptedCount,
          SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completedCount,
          SUM(CASE WHEN status IN ('ACCEPTED','IN_PROGRESS') AND owner_confirmed_at IS NULL THEN 1 ELSE 0 END) as workAwaitingProviderCount,
          SUM(CASE WHEN status = 'IN_PROGRESS' AND owner_confirmed_at IS NOT NULL THEN 1 ELSE 0 END) as workAwaitingSeekerCount,
          MAX(created_at) as latestResponseAt,
          MAX(CASE WHEN accepted_at IS NOT NULL OR status IN ('ACCEPTED','IN_PROGRESS','COMPLETED') THEN COALESCE(accepted_at, created_at) ELSE 0 END) as latestAcceptedAt
        FROM interactions
        WHERE job_id IN (${marks}) AND kind = 'job'
        GROUP BY job_id
      `).bind(...jobIds).all<{
        jobId: string;
        count: number;
        acceptedCount?: number | null;
        completedCount?: number | null;
        workAwaitingProviderCount?: number | null;
        workAwaitingSeekerCount?: number | null;
        latestResponseAt?: number | null;
        latestAcceptedAt?: number | null;
      }>(),
      loadApplicantPreviews(jobIds),
    ]);

    for (const row of countsRes.results || []) {
      countsByJob.set(row.jobId, {
        applicantCount: asCount(row.count),
        acceptedCount: asCount(row.acceptedCount),
        completedCount: asCount(row.completedCount),
        workAwaitingProviderCount: asCount(row.workAwaitingProviderCount),
        workAwaitingSeekerCount: asCount(row.workAwaitingSeekerCount),
        latestResponseAt: asCount(row.latestResponseAt),
        latestAcceptedAt: asCount(row.latestAcceptedAt),
      });
    }
    for (const [jid, list] of loadedPreviews.entries()) {
      applicantsByJob.set(jid, list);
    }
  } catch (err) {
    console.error("Error loading batched applicant previews:", err);
  }

  const jobsWithApplicants = jobsList.map((job: any) => {
    const { baseStatus, ...jobRest } = job;
    const stats = countsByJob.get(job.id);
    const completedCount = stats?.completedCount ?? 0;
    const acceptedCount = stats?.acceptedCount ?? 0;
    const workers = Number(job.workers || 0);
    return {
      ...jobRest,
      status: completedCount >= workers ? "COMPLETED" : baseStatus,
      applicantCount: stats?.applicantCount ?? 0,
      latestResponseAt: stats?.latestResponseAt ?? asCount(job.createdAt),
      latestAcceptedAt: stats?.latestAcceptedAt ?? 0,
      acceptedCount,
      completedCount,
      remainingWorkers: Math.max(0, workers - acceptedCount),
      workAwaitingProviderCount: stats?.workAwaitingProviderCount ?? 0,
      workAwaitingSeekerCount: stats?.workAwaitingSeekerCount ?? 0,
      applicants: applicantsByJob.get(job.id) || [],
    };
  });

  return ok(c, jobsWithApplicants);
});

// ── GET /jobs/:id/edit (Owner-only canonical V2 draft hydration) ──
jobRoutes.get("/:id/edit", requireAuth, async (c) => {
  const langParam = supportedLanguageSchema.catch("en").parse(c.req.query("lang") || "en");
  const data = await getJobForEditWorkflow(c.env.DB, c.req.param("id"), c.get("userId"), langParam);
  return ok(c, data);
});

// ── POST /jobs/:id/repost (Create new listing from historical job) ──
jobRoutes.post("/:id/repost", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `publish:${userId}`, 30, 86400);
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = z
    .object({
      startsAt: z.number().int().positive().optional(),
      submissionKey: z.string().min(8).max(100).optional(),
    })
    .parse(rawBody);
  const result = await repostJobWorkflow(c.env, c.req.param("id"), userId, parsed);
  if (result.triggerMatch) {
    const matchTask = result.triggerMatch();
    try {
      c.executionCtx.waitUntil(matchTask);
    } catch {
      void matchTask;
    }
  }
  return ok(c, result.data);
});

// ── POST /jobs/:id/close (Explicit owner closure) ──
jobRoutes.post("/:id/close", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-write:${userId}`, 60, 3600);
  const body = await c.req.json().catch(() => ({}));
  return ok(c, await closeJobWorkflow(c.env.DB, c.req.param("id"), userId, body));
});

// ── POST /jobs/:id/demo (Independent demo lifecycle tracking) ──
jobRoutes.post("/:id/demo", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-demo:${userId}`, 60, 3600);
  const body = await c.req.json().catch(() => ({}));
  return ok(c, await manageJobDemoWorkflow(c.env.DB, c.req.param("id"), userId, body));
});

// ── POST /jobs/:id/report (Listing / demo-abuse safety reporting) ──
jobRoutes.post("/:id/report", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-report:${userId}`, 20, 86400);
  const body = await c.req.json().catch(() => ({}));
  return ok(c, await reportJobWorkflow(c.env.DB, c.req.param("id"), userId, body));
});

// ── GET /jobs/:id (Job Details) ──
jobRoutes.get("/:id", async (c) => {
  const jobId = c.req.param("id");
  console.log(`[API] GET /jobs/${jobId} requested`);

  const job = await c.env.DB.prepare(`
    SELECT 
      j.id,
      j.owner_id AS ownerId,
      j.category_id AS categoryId,
      j.role_id AS roleId,
      COALESCE(NULLIF(j.title, ''), r.name, 'Work Opportunity') AS title,
      j.title AS customTitle,
      COALESCE(cat.name, 'General Work') AS categoryName,
      COALESCE(cat.icon, '📋') AS categoryIcon,
      COALESCE(r.name, j.title, 'Worker') AS roleName,
      COALESCE(r.icon, '🛠️') AS roleIcon,
      j.area,
      COALESCE(j.address, '') AS address,
      j.latitude,
      j.longitude,
      j.starts_at AS startsAt,
      COALESCE(j.duration, 'one') AS duration,
      j.ends_at AS endsAt,
      COALESCE(j.hours, 'full') AS hours,
      NULLIF(TRIM(j.start_time), '') AS startTime,
      NULLIF(TRIM(j.end_time), '') AS endTime,
      j.workers,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS acceptedCount,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') AS completedCount,
      COALESCE(j.experience, 'any') AS experience,
      j.pay_paise AS payPaise,
      j.pay_unit AS payUnit,
      COALESCE(j.paid_when, 'after') AS paidWhen,
      j.extras,
      COALESCE(j.details, '') AS details,
      j.form_data AS formData,
      j.reposted_from_job_id AS repostedFromJobId,
      CASE WHEN j.status IN ('PUBLISHED','PAUSED') AND NOT (j.duration='ongoing' OR (j.ends_at IS NOT NULL AND j.ends_at>=unixepoch()-86400*7) OR j.starts_at>=unixepoch()-86400*30) THEN 'EXPIRED' ELSE j.status END AS status,
      j.created_at AS createdAt,
      COALESCE(NULLIF(j.posted_as_name, ''), o.name, u.name, 'Employer') AS ownerName,
      u.phone AS ownerPhone,
      COALESCE(o.logo_url, u.photo_url) AS ownerPhotoUrl,
      j.organization_id AS organizationId,
      u.phone_verified AS ownerVerified,
      (SELECT ROUND(AVG(stars),1) FROM reviews WHERE target_id=u.id) AS ownerRating,
      (SELECT COUNT(*) FROM reviews WHERE target_id=u.id) AS ownerReviewsCount
    FROM jobs j
    LEFT JOIN roles r ON r.id = j.role_id
    LEFT JOIN categories cat ON cat.id = j.category_id
    LEFT JOIN users u ON u.id = j.owner_id
    LEFT JOIN organizations o ON o.id = j.organization_id AND o.deleted_at IS NULL
    WHERE j.id = ?
  `)
    .bind(jobId)
    .first<any>();

  if (!job) {
    console.warn(`[API] Job ${jobId} not found in database`);
    throw new ApiError(
      "JOB_NOT_FOUND",
      404,
      "This job was deleted or is no longer available.",
    );
  }

  const currentUser = await identify(c.env.DB, c.req.header("Authorization"));
  const currentUserId = currentUser?.id;
  const isOwner = Boolean(currentUserId && currentUserId === job.ownerId);
  const isOnlineJob =
    String(job.area || "").trim().toLowerCase() === "online" ||
    /work mode\s*:\s*online/i.test(String(job.details || ""));

  let myApplication: {
    id: string;
    status: string;
    acceptedAt: number | null;
    assignmentKey: string | null;
  } | null = null;
  if (currentUserId && !isOwner) {
    const appRow = await c.env.DB.prepare(
      "SELECT id, status, accepted_at AS acceptedAt, assignment_key AS assignmentKey FROM interactions WHERE job_id = ? AND worker_id = ? AND kind = 'job' ORDER BY CASE WHEN status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, created_at DESC, id DESC LIMIT 1"
    )
      .bind(job.id, currentUserId)
      .first<{ id: string; status: string; acceptedAt: number | null; assignmentKey?: string | null }>();
    if (appRow) {
      myApplication = {
        id: appRow.id,
        status: appRow.status,
        acceptedAt: appRow.acceptedAt,
        assignmentKey: appRow.assignmentKey ?? null,
      };
    }
  }

  const hasWorkHistory = Boolean(myApplication && (
    myApplication.status === "COMPLETED" || myApplication.acceptedAt != null
  ));
  if (job.status === "DELETED" && !isOwner && !hasWorkHistory) {
    throw new ApiError("JOB_NOT_FOUND", 404, "This job was deleted and is no longer available.");
  }

  // Privacy barrier: hide provider phone unless viewer is the owner or an accepted applicant
  const isAccepted = myApplication && ["ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(myApplication.status);
  job.mapLatitude = job.latitude != null && Number.isFinite(Number(job.latitude)) ? Math.round(Number(job.latitude) * 10) / 10 : null;
  job.mapLongitude = job.longitude != null && Number.isFinite(Number(job.longitude)) ? Math.round(Number(job.longitude) * 10) / 10 : null;
  if (!isOwner && !isAccepted) {
    job.ownerPhone = null;
  } else if (job.ownerPhone) {
    job.ownerPhone = formatDirectPhone(job.ownerPhone);
  }

  if (isOnlineJob || (!isOwner && !isAccepted)) {
    // Exact worksite details stay private until a provider accepts the seeker.
    // Online jobs have no physical destination to reveal.
    job.address = "";
    job.latitude = null;
    job.longitude = null;
  }
  if (isOnlineJob) {
    job.mapLatitude = null;
    job.mapLongitude = null;
  }

  // Fetch applicant count & details for this job
  let applicantCount = 0;
  let applicants: any[] = [];
  try {
    const countRes = await c.env.DB.prepare(
      "SELECT COUNT(DISTINCT worker_id) as count FROM interactions WHERE job_id = ? AND kind = 'job'"
    )
      .bind(job.id)
      .first<any>();
    applicantCount = Number(countRes?.count || 0);

    if (applicantCount > 0 && isOwner) {
      const applicantsRes = await c.env.DB.prepare(`
        SELECT 
          i.id as applicationId,
          u.id,
          u.name,
          CASE WHEN i.status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED') AND u.suspended=0 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=i.owner_id AND b.target_id=i.worker_id) OR (b.user_id=i.worker_id AND b.target_id=i.owner_id)) THEN u.phone ELSE NULL END as phone,
          u.area,
          u.photo_url as photoUrl,
          i.created_at as appliedAt,
          (SELECT ROUND(AVG(r.stars), 1) FROM reviews r WHERE r.target_id = u.id) as rating,
          (SELECT COUNT(*) FROM reviews r WHERE r.target_id = u.id) as totalReviews,
          EXISTS(SELECT 1 FROM reviews rr WHERE rr.interaction_id=i.id AND rr.author_id=i.owner_id) as reviewedByProvider,
          i.owner_confirmed_at AS ownerConfirmedAt,
          i.worker_confirmed_at AS workerConfirmedAt,
          i.completion_rejected_at AS completionRejectedAt,
          i.completion_rejected_by AS completionRejectedBy,
          i.completion_rejection_reason AS completionRejectionReason,
          i.cancellation_reason as cancellationReason,
          i.status
        FROM interactions i
        JOIN users u ON u.id = i.worker_id
        WHERE i.job_id = ? AND i.kind = 'job'
          AND i.id=(SELECT latest.id FROM interactions latest WHERE latest.job_id=i.job_id AND latest.worker_id=i.worker_id AND latest.kind='job' ORDER BY CASE WHEN latest.status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED') THEN 0 ELSE 1 END ASC, latest.created_at DESC, latest.id DESC LIMIT 1)
        ORDER BY i.created_at DESC
      `).bind(job.id).all();
      applicants = (applicantsRes.results || []).map((app: any) => ({
        ...app,
        phone: app.phone ? formatDirectPhone(app.phone) : null,
      }));
    }
  } catch (err) {
    console.error("[API] Error fetching applicant count/details:", err);
  }

  // Safe parse extras
  let extras: string[] = [];
  if (Array.isArray(job.extras)) {
    extras = job.extras;
  } else if (typeof job.extras === "string") {
    try {
      extras = JSON.parse(job.extras);
    } catch {
      extras = [];
    }
  }

  let canonicalPayloadStr: string | null = null;
  let schemaVersion = 1;
  let moderationStatus = "approved";
  let teachingMode: string | null = null;
  try {
    const v2Meta = await c.env.DB
      .prepare(
        `SELECT schema_version AS schemaVersion, canonical_payload AS canonicalPayload,
                moderation_status AS moderationStatus, teaching_mode AS teachingMode
         FROM jobs WHERE id = ?`,
      )
      .bind(job.id)
      .first<{
        schemaVersion?: number | null;
        canonicalPayload?: string | null;
        moderationStatus?: string | null;
        teachingMode?: string | null;
      }>();
    if (v2Meta) {
      schemaVersion = v2Meta.schemaVersion ?? 1;
      canonicalPayloadStr = v2Meta.canonicalPayload ?? null;
      moderationStatus = v2Meta.moderationStatus ?? "approved";
      teachingMode = v2Meta.teachingMode ?? null;
    }
  } catch {
    // Graceful pre-0039 fallback
  }

  const hydratedDraft = hydrateJobDraftV2FromStorage(
    {
      id: job.id,
      schema_version: schemaVersion,
      canonical_payload: canonicalPayloadStr,
      category_id: job.categoryId,
      role_id: job.roleId,
      title: job.customTitle ?? job.title,
      details: job.details,
      workers: job.workers,
      pay_paise: job.payPaise,
      pay_unit: job.payUnit,
      paid_when: job.paidWhen,
      duration: job.duration,
      starts_at: job.startsAt,
      ends_at: job.endsAt,
      start_time: job.startTime,
      end_time: job.endTime,
      experience: job.experience,
      latitude: job.latitude ?? 0,
      longitude: job.longitude ?? 0,
      area: job.area,
      address: job.address,
      extras,
      form_data: job.formData,
      teaching_mode: teachingMode,
    },
    "en",
  );
  const projectedV2 = projectJobV2ForViewer(hydratedDraft, {
    isOwner,
    isAcceptedWorker: Boolean(isAccepted),
  });
  const assignments = await fetchJobAssignments(c.env.DB, job.id);

  return ok(c, {
    ...job,
    applicantCount,
    acceptedCount: asCount(job.acceptedCount),
    remainingWorkers: Math.max(0, Number(job.workers || 0) - asCount(job.acceptedCount)),
    applicants,
    extras,
    myApplication,
    schemaVersion,
    moderationStatus,
    teachingMode: projectedV2.teachingMode,
    isOnlineOnly: projectedV2.isOnlineOnly,
    assignments,
    v2: projectedV2,
  });
});

// ── PUT /jobs/:id (In-Place Update — V2 Canonical + V1 Adapter) ──
jobRoutes.put("/:id", requireAuth, async (c) => {
  const jobId = c.req.param("id");
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-write:${userId}`, 60, 3600);
  const rawBody = (await c.req.json()) as Record<string, unknown>;
  const result = await updateJobWorkflow(c.env, jobId, userId, rawBody);
  return ok(c, result);
});

// ── POST /jobs/:id/apply ──
jobRoutes.post("/:id/apply", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `job-apply:${userId}`, 40, 3600);
  const rawBody = await c.req.json().catch(() => ({}));
  const result = await applyToJobV2Workflow(c.env.DB, c.req.param("id"), userId, rawBody);

  if (c.env.PUSH_DELIVERIES) {
    try {
      c.executionCtx?.waitUntil(dispatchPendingPushes(c.env).catch(() => {}));
    } catch {
      // No ExecutionContext in non-Worker unit test runtime
    }
  }
  return ok(c, result);
});
