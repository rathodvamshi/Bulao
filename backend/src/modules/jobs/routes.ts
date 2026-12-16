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
    if (c.executionCtx && typeof c.executionCtx.waitUntil === "function") {
      c.executionCtx.waitUntil(matchTask);
    } else {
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

  const historyQuery = await c.env.DB.prepare(`
    SELECT 
      j.id,
      j.role_id as roleId,
      j.category_id as categoryId,
      COALESCE(NULLIF(j.title, ''), r.name, 'Job') as title,
      COALESCE(r.icon, '💼') as roleIcon,
      COALESCE(cat.name, 'General') as categoryName,
      COALESCE(cat.icon, '📋') as categoryIcon,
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
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') AS completedCount,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS acceptedCount,
      (SELECT MAX(MAX(COALESCE(i.worker_confirmed_at, i.created_at), COALESCE(i.owner_confirmed_at, i.created_at))) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') AS lastCompletedAt
    FROM jobs j
    LEFT JOIN roles r ON r.id = j.role_id
    LEFT JOIN categories cat ON cat.id = j.category_id
    WHERE j.owner_id = ? AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id) AND (
      UPPER(j.status) IN ('COMPLETED', 'EXPIRED')
      OR EXISTS (
        SELECT 1 FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED'
      )
      OR (j.status = 'DELETED' AND EXISTS (
        SELECT 1 FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED'
      ))
    )
    ORDER BY COALESCE(lastCompletedAt, j.created_at) DESC, j.id DESC
    LIMIT ? OFFSET ?
  `).bind(userId, userId, limit, offset).all();

  const totalCountRes = await c.env.DB.prepare(`
    SELECT COUNT(*) as count
    FROM jobs j
    WHERE j.owner_id = ? AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id) AND (
      UPPER(j.status) IN ('COMPLETED', 'EXPIRED')
      OR EXISTS (
        SELECT 1 FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED'
      )
      OR (j.status = 'DELETED' AND EXISTS (
        SELECT 1 FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED'
      ))
    )
  `).bind(userId, userId).first<{ count: number }>();

  const total = asCount(totalCountRes?.count);
  const rows = historyQuery.results || [];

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
        (SELECT stars FROM reviews WHERE interaction_id=i.id AND author_id=?) as myRating,
        (SELECT body FROM reviews WHERE interaction_id=i.id AND author_id=?) as myFeedback,
        (SELECT stars FROM reviews WHERE interaction_id=i.id AND target_id=?) as receivedRating,
        (SELECT body FROM reviews WHERE interaction_id=i.id AND target_id=?) as receivedFeedback
      FROM interactions i
      JOIN users u ON u.id = i.worker_id
      WHERE i.job_id IN (${marks}) AND i.kind = 'job' AND i.status = 'COMPLETED'
      ORDER BY MAX(COALESCE(i.worker_confirmed_at, i.created_at), COALESCE(i.owner_confirmed_at, i.created_at)) DESC
    `).bind(userId, userId, userId, userId, ...jobIds).all();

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
  const activeJobsSql = `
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
      COALESCE(j.start_time, '09:00') AS startTime,
      COALESCE(j.end_time, '17:00') AS endTime,
      j.workers,
      j.pay_paise AS payPaise,
      j.pay_unit AS payUnit,
      COALESCE(j.details, '') AS details,
      j.status,
      j.created_at AS createdAt,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS acceptedCount,
      MAX(0, j.workers - (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))) AS remainingWorkers
      ${hasUser ? ", (SELECT status FROM interactions i WHERE i.job_id=j.id AND i.worker_id=? AND i.kind='job' LIMIT 1) AS myApplicationStatus" : ""}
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
  const binds = hasUser ? [viewerId!, ownerId] : [ownerId];
  const activeJobs = await db.prepare(activeJobsSql).bind(...binds).all();
  const isOwner = Boolean(viewerId && viewerId === ownerId);
  return (activeJobs?.results ?? []).map((job: any) => {
    const isOnline = String(job.area || "").trim().toLowerCase() === "online" || /work mode\s*:\s*online/i.test(String(job.details || ""));
    const mapLatitude = !isOnline && job.latitude != null && Number.isFinite(Number(job.latitude)) ? Math.round(Number(job.latitude) * 10) / 10 : null;
    const mapLongitude = !isOnline && job.longitude != null && Number.isFinite(Number(job.longitude)) ? Math.round(Number(job.longitude) * 10) / 10 : null;
    return {
      ...job,
      latitude: isOwner && !isOnline ? job.latitude : null,
      longitude: isOwner && !isOnline ? job.longitude : null,
      mapLatitude,
      mapLongitude,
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

  // Consolidate 10 separate stats queries into 2 single-pass conditional aggregations
  // (1 on jobs, 1 on interactions) to minimize D1 roundtrips and rows scanned.
  const [jobAgg, interactionAgg] = await Promise.all([
    c.env.DB.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN UPPER(status) = 'PUBLISHED' AND (duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30) THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS currentJobsCount,
        SUM(CASE WHEN created_at >= ? AND created_at < ? THEN 1 ELSE 0 END) AS previousJobsCount
      FROM jobs
      WHERE owner_id = ?
    `).bind(currentStart, previousStart, currentStart, userId).first<Record<string, unknown>>(),
    c.env.DB.prepare(`
      SELECT
        COUNT(*) AS allResponses,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pendingResponses,
        SUM(CASE WHEN accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED') THEN 1 ELSE 0 END) AS allAccepted,
        SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS allCompleted,
        SUM(CASE WHEN status IN ('ACCEPTED', 'IN_PROGRESS') THEN 1 ELSE 0 END) AS currentHires,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS currentResponses,
        SUM(CASE WHEN created_at >= ? AND created_at < ? THEN 1 ELSE 0 END) AS previousResponses,
        SUM(CASE WHEN COALESCE(accepted_at, created_at) >= ? AND (accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')) THEN 1 ELSE 0 END) AS currentAccepted,
        SUM(CASE WHEN COALESCE(accepted_at, created_at) >= ? AND COALESCE(accepted_at, created_at) < ? AND (accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')) THEN 1 ELSE 0 END) AS previousAccepted,
        SUM(CASE WHEN MAX(COALESCE(worker_confirmed_at, created_at), COALESCE(owner_confirmed_at, created_at)) >= ? AND status = 'COMPLETED' THEN 1 ELSE 0 END) AS currentCompleted
      FROM interactions
      WHERE owner_id = ? AND kind = 'job'
    `).bind(
      currentStart,
      previousStart,
      currentStart,
      currentStart,
      previousStart,
      currentStart,
      currentStart,
      userId,
    ).first<Record<string, unknown>>(),
  ]);

  // Headline counts are lifetime totals. Period-specific counts remain available
  // separately for trends; deleting a listing must never rewrite this history.
  const jobsPosted = asCount(jobAgg?.total);
  const hired = asCount(interactionAgg?.allAccepted);
  const completed = asCount(interactionAgg?.allCompleted);
  const jobsPostedInPeriod = asCount(jobAgg?.currentJobsCount);
  const hiredInPeriod = asCount(interactionAgg?.currentAccepted);
  const completedInPeriod = asCount(interactionAgg?.currentCompleted);
  const interested = period === "all" ? asCount(interactionAgg?.allResponses) : asCount(interactionAgg?.currentResponses);
  const active = asCount(jobAgg?.active);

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
    pendingResponses: asCount(interactionAgg?.pendingResponses),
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
jobRoutes.get("/provider/recent", requireAuth, async (c) => {
  const userId = c.get("userId");
  
  const recentJobs = await c.env.DB.prepare(`
    SELECT 
      j.id,
      j.role_id as roleId,
      j.category_id as categoryId,
      COALESCE(NULLIF(j.title, ''), r.name, 'Job') as title,
      COALESCE(r.icon, '💼') as roleIcon,
      COALESCE(cat.name, 'General') as categoryName,
      COALESCE(cat.icon, '📋') as categoryIcon,
      j.area,
      j.latitude,
      j.longitude,
      j.starts_at as startsAt,
      j.workers,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS acceptedCount,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') AS completedCount,
      COALESCE(j.experience, 'any') as experience,
      COALESCE(j.duration, 'one') as duration,
      COALESCE(j.hours, 'full') as hours,
      j.extras,
      j.details,
      j.pay_paise as payPaise,
      j.pay_unit as payUnit,
      CASE 
        WHEN (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') >= j.workers THEN 'COMPLETED'
        WHEN (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') > 0 AND NOT EXISTS (SELECT 1 FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('PENDING','ACCEPTED','IN_PROGRESS')) THEN 'COMPLETED'
        WHEN j.status IN ('PUBLISHED','PAUSED') AND NOT (j.duration='ongoing' OR (j.ends_at IS NOT NULL AND j.ends_at>=unixepoch()-86400*7) OR j.starts_at>=unixepoch()-86400*30) THEN 'EXPIRED' 
        ELSE j.status 
      END AS status,
      j.created_at as createdAt,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status IN ('ACCEPTED','IN_PROGRESS') AND i.owner_confirmed_at IS NULL) AS workAwaitingProviderCount,
      (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='IN_PROGRESS' AND i.owner_confirmed_at IS NOT NULL) AS workAwaitingSeekerCount
    FROM jobs j
    LEFT JOIN roles r ON r.id = j.role_id
    LEFT JOIN categories cat ON cat.id = j.category_id
    WHERE j.owner_id = ? AND NOT EXISTS (SELECT 1 FROM user_hidden_job_history h WHERE h.user_id=? AND h.job_id=j.id) AND (
      UPPER(j.status) IN ('PUBLISHED', 'PENDING_REVIEW', 'PAUSED', 'FILLED', 'COMPLETED', 'EXPIRED')
      OR (j.status = 'DELETED' AND EXISTS (
        SELECT 1 FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status = 'COMPLETED'
      ))
    )
    ORDER BY j.created_at DESC
    LIMIT 20
  `).bind(userId, userId).all();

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
  const countMap = new Map<string, number>();
  const applicantsByJob = new Map<string, any[]>();

  try {
    const [countsRes, applicantsRes] = await Promise.all([
      c.env.DB.prepare(`
        SELECT job_id as jobId, COUNT(DISTINCT worker_id) as count
        FROM interactions
        WHERE job_id IN (${marks}) AND kind = 'job'
        GROUP BY job_id
      `).bind(...jobIds).all<{ jobId: string; count: number }>(),
      c.env.DB.prepare(`
        SELECT 
          i.job_id as jobId,
          u.id,
          u.name,
          u.photo_url as photoUrl
        FROM interactions i
        JOIN users u ON u.id = i.worker_id
        WHERE i.job_id IN (${marks}) AND i.kind = 'job'
          AND i.id=(SELECT latest.id FROM interactions latest WHERE latest.job_id=i.job_id AND latest.worker_id=i.worker_id AND latest.kind='job' ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1)
        ORDER BY i.created_at DESC
      `).bind(...jobIds).all<{ jobId: string; id: string; name: string; photoUrl: string | null }>(),
    ]);

    for (const row of countsRes.results || []) {
      countMap.set(row.jobId, asCount(row.count));
    }
    for (const app of applicantsRes.results || []) {
      const list = applicantsByJob.get(app.jobId) || [];
      if (list.length < 4) list.push({ id: app.id, name: app.name, photoUrl: app.photoUrl });
      applicantsByJob.set(app.jobId, list);
    }
  } catch (err) {
    console.error("Error loading batched applicant previews:", err);
  }

  const jobsWithApplicants = jobsList.map((job: any) => ({
    ...job,
    applicantCount: countMap.get(job.id) ?? 0,
    acceptedCount: asCount(job.acceptedCount),
    completedCount: asCount(job.completedCount),
    remainingWorkers: Math.max(0, Number(job.workers || 0) - asCount(job.acceptedCount)),
    workAwaitingProviderCount: asCount(job.workAwaitingProviderCount),
    workAwaitingSeekerCount: asCount(job.workAwaitingSeekerCount),
    applicants: applicantsByJob.get(job.id) || [],
  }));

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
    if (c.executionCtx && typeof c.executionCtx.waitUntil === "function") {
      c.executionCtx.waitUntil(matchTask);
    } else {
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
      COALESCE(j.start_time, '09:00') AS startTime,
      COALESCE(j.end_time, '17:00') AS endTime,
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
      COALESCE(u.name, 'Employer') AS ownerName,
      u.phone AS ownerPhone,
      u.photo_url AS ownerPhotoUrl,
      u.phone_verified AS ownerVerified,
      (SELECT ROUND(AVG(stars),1) FROM reviews WHERE target_id=u.id) AS ownerRating,
      (SELECT COUNT(*) FROM reviews WHERE target_id=u.id) AS ownerReviewsCount
    FROM jobs j
    LEFT JOIN roles r ON r.id = j.role_id
    LEFT JOIN categories cat ON cat.id = j.category_id
    LEFT JOIN users u ON u.id = j.owner_id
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

  let myApplication: { id: string; status: string; acceptedAt: number | null } | null = null;
  if (currentUserId && !isOwner) {
    const appRow = await c.env.DB.prepare(
      "SELECT id, status, accepted_at AS acceptedAt FROM interactions WHERE job_id = ? AND worker_id = ? ORDER BY created_at DESC, id DESC LIMIT 1"
    )
      .bind(job.id, currentUserId)
      .first<{ id: string; status: string; acceptedAt: number | null }>();
    if (appRow) {
      myApplication = { id: appRow.id, status: appRow.status, acceptedAt: appRow.acceptedAt };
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
          AND i.id=(SELECT latest.id FROM interactions latest WHERE latest.job_id=i.job_id AND latest.worker_id=i.worker_id AND latest.kind='job' ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1)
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

  if (c.executionCtx && c.env.PUSH_DELIVERIES) {
    c.executionCtx.waitUntil(dispatchPendingPushes(c.env).catch(() => {}));
  }
  return ok(c, result);
});
