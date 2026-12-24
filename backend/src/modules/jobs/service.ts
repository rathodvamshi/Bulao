import { drizzle } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "../../config/env";
import { ApiError } from "../../middleware/errors";
import { now } from "../auth/session";
import {
  applyJobV2Schema,
  closeJobV2Schema,
  demoActionSchema,
  hydrateJobDraftV2FromStorage,
  jobDraftV2Schema,
  jobSchema,
  normalizeJobDraftV2,
  projectDraftV2ToLegacyColumns,
  projectJobV2ForViewer,
  reportJobV2Schema,
  validateJobDraftV2,
  type ApplyJobV2Input,
  type CloseJobV2Input,
  type DemoActionInput,
  type JobDraftV2,
  type ReportJobV2Input,
  type SupportedLanguage,
} from "@bulao/domain";
import { categories, jobs, roles } from "../../db/schema";
import { resolveAuthoritativeCategoryAndRole } from "./catalogue";
import { checkJobIdempotency, computePayloadHash, storeJobIdempotency } from "./idempotency";
import { evaluateJobModeration, recordJobModerationEntry } from "./moderation";
import {
  enqueueJobRevisionAndOutbox,
  fetchJobAssignments,
  syncJobRelationalTables,
} from "./repository";
import { diffJobRevisions } from "./revisions";
import { matchAndNotifyNearbyWorkers } from "./matcher";

function asCount(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

async function resolveCategoryAndRoleStrictly(
  db: D1Database,
  rawCategoryId: string,
  rawRoleId: string,
  isV2: boolean,
): Promise<{ categoryId: string; roleId: string }> {
  if (isV2) {
    const resolved = resolveAuthoritativeCategoryAndRole(rawCategoryId, rawRoleId);
    const existingRole = await db
      .prepare(
        `SELECT r.id FROM roles r JOIN categories c ON c.id = r.category_id
         WHERE r.id = ? AND r.category_id = ? AND c.kind = 'job'`,
      )
      .bind(resolved.roleId, resolved.categoryId)
      .first<{ id: string }>();

    if (!existingRole) {
      throw new ApiError(
        "CATALOGUE_NOT_SEEDED",
        503,
        "Authoritative job catalogue role is missing in database.",
      );
    }
    return { categoryId: resolved.categoryId, roleId: resolved.roleId };
  }

  // Legacy V1 request path: verify existing DB category & role WITHOUT auto-inserting arbitrary slugs
  const cleanCat = rawCategoryId.trim();
  const cleanRole = rawRoleId.trim();
  const existingDbPair = await db
    .prepare(
      `SELECT r.id AS roleId, r.category_id AS categoryId
       FROM roles r JOIN categories c ON c.id = r.category_id
       WHERE r.id = ? AND r.category_id = ? AND c.kind = 'job'`,
    )
    .bind(cleanRole, cleanCat)
    .first<{ roleId: string; categoryId: string }>();

  if (existingDbPair) {
    return { categoryId: existingDbPair.categoryId, roleId: existingDbPair.roleId };
  }

  const mapped = resolveAuthoritativeCategoryAndRole(cleanCat, cleanRole);
  return { categoryId: mapped.categoryId, roleId: mapped.roleId };
}

async function insertJobRowWithV2Fallback(
  env: Env,
  params: {
    id: string;
    ownerId: string;
    categoryId: string;
    roleId: string;
    title: string;
    details: string;
    area: string;
    address: string;
    latitude: number;
    longitude: number;
    startsAt: number;
    endsAt: number | null;
    duration: "one" | "few" | "ongoing";
    hours: "full" | "custom";
    startTime: string;
    endTime: string;
    workers: number;
    payPaise: number;
    payUnit: "hour" | "day" | "job" | "month";
    paidWhen: "after" | "daily" | "weekly" | "monthly";
    experience: "any" | "some" | "expert";
    extras: string[];
    formData?: Record<string, unknown> | null;
    submissionKey: string;
    repostedFromJobId?: string | null;
    status: string;
    createdAt: number;
    schemaVersion: number;
    catalogueVersion: number;
    canonicalPayloadJson: string;
    moderationStatus: string;
    teachingMode: string;
  },
): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO jobs (
         id, owner_id, category_id, role_id, title, details, area, address,
         latitude, longitude, starts_at, ends_at, duration, hours, start_time, end_time,
         workers, pay_paise, pay_unit, paid_when, experience, extras, form_data,
         submission_key, reposted_from_job_id, status, created_at,
         schema_version, catalogue_version, canonical_payload, moderation_status, teaching_mode, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
      .bind(
        params.id,
        params.ownerId,
        params.categoryId,
        params.roleId,
        params.title,
        params.details,
        params.area,
        params.address,
        params.latitude,
        params.longitude,
        params.startsAt,
        params.endsAt,
        params.duration,
        params.hours,
        params.startTime,
        params.endTime,
        params.workers,
        params.payPaise,
        params.payUnit,
        params.paidWhen,
        params.experience,
        JSON.stringify(params.extras),
        params.formData ? JSON.stringify(params.formData) : null,
        params.submissionKey,
        params.repostedFromJobId ?? null,
        params.status,
        params.createdAt,
        params.schemaVersion,
        params.catalogueVersion,
        params.canonicalPayloadJson,
        params.moderationStatus,
        params.teachingMode,
        params.createdAt,
      )
      .run();
  } catch (err) {
    if (!String(err).includes("no such column")) {
      throw err;
    }
    // Pre-0039 schema fallback (mock/test DBs without V2 columns)
    await drizzle(env.DB)
      .insert(jobs)
      .values({
        id: params.id,
        ownerId: params.ownerId,
        categoryId: params.categoryId,
        roleId: params.roleId,
        title: params.title,
        details: params.details,
        area: params.area,
        address: params.address,
        latitude: params.latitude,
        longitude: params.longitude,
        startsAt: params.startsAt,
        endsAt: params.endsAt,
        duration: params.duration,
        hours: params.hours,
        startTime: params.startTime,
        endTime: params.endTime,
        workers: params.workers,
        payPaise: Math.max(100, params.payPaise),
        payUnit: params.payUnit,
        paidWhen: params.paidWhen,
        experience: params.experience,
        extras: params.extras,
        formData: params.formData ?? null,
        submissionKey: params.submissionKey,
        repostedFromJobId: params.repostedFromJobId ?? null,
        status: params.status,
        createdAt: params.createdAt,
      })
      .onConflictDoNothing();
  }
}

async function persistV2JobMetadataColumns(
  db: D1Database,
  jobId: string,
  params: {
    schemaVersion: number;
    catalogueVersion: number;
    canonicalPayloadJson: string;
    moderationStatus: string;
    teachingMode: string;
    updatedAt: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE jobs
         SET schema_version = ?,
             catalogue_version = ?,
             canonical_payload = ?,
             moderation_status = ?,
             teaching_mode = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        params.schemaVersion,
        params.catalogueVersion,
        params.canonicalPayloadJson,
        params.moderationStatus,
        params.teachingMode,
        params.updatedAt,
        jobId,
      )
      .run();
  } catch {
    // Graceful no-op on pre-0039 unit test schemas
  }
}

async function attachJobOrganization(
  db: D1Database,
  ownerId: string,
  jobId: string,
  organizationIdRaw: unknown,
  jobStatus: string,
  jobTitle: string,
): Promise<void> {
  // Explicit null means post as personal identity
  if (organizationIdRaw === null) return;
  const orgId = typeof organizationIdRaw === "string" ? organizationIdRaw.trim() : "";
  try {
    const org = orgId
      ? await db
          .prepare(
            `SELECT id, name
             FROM organizations
             WHERE id = ? AND owner_user_id = ? AND status = 'active' AND deleted_at IS NULL AND uses_jobs = 1
             LIMIT 1`,
          )
          .bind(orgId, ownerId)
          .first<{ id: string; name: string }>()
      : await db
          .prepare(
            `SELECT id, name
             FROM organizations
             WHERE owner_user_id = ? AND status = 'active' AND deleted_at IS NULL AND uses_jobs = 1
             LIMIT 1`,
          )
          .bind(ownerId)
          .first<{ id: string; name: string }>();
    if (orgId && !org) {
      throw new ApiError("INVALID_ORGANIZATION", 400, "Selected organization is not active.");
    }
    if (!org) return;
    const ts = now();
    await db
      .prepare("UPDATE jobs SET organization_id = ?, posted_as_name = ? WHERE id = ?")
      .bind(org.id, org.name, jobId)
      .run();

    if (jobStatus === "PUBLISHED") {
      await db
        .prepare("UPDATE organizations SET active_jobs_count = active_jobs_count + 1, updated_at = ? WHERE id = ?")
        .bind(ts, org.id)
        .run();

      const followers = await db
        .prepare("SELECT user_id FROM organization_followers WHERE organization_id = ? LIMIT 200")
        .bind(org.id)
        .all<{ user_id: string }>();
      const followerRows = followers.results || [];
      if (followerRows.length > 0) {
        const expiresAt = ts + 7 * 86400;
        const payloadJson = JSON.stringify({
          organizationId: org.id,
          organizationName: org.name,
          jobTitle,
        });
        const stmts = followerRows.map((f) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO job_notification_outbox (id, job_id, event_type, recipient_user_id, payload_json, status, created_at, expires_at)
               VALUES (?, ?, 'ORG_JOB_POSTED', ?, ?, 'PENDING', ?, ?)`,
            )
            .bind(
              `outbox_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
              jobId,
              f.user_id,
              payloadJson,
              ts,
              expiresAt,
            ),
        );
        await db.batch(stmts);
      }
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    // Graceful no-op on pre-0040 unit test schemas
  }
}

async function decrementOrgActiveJobs(db: D1Database, jobId: string): Promise<void> {
  try {
    const row = await db
      .prepare("SELECT organization_id FROM jobs WHERE id = ? LIMIT 1")
      .bind(jobId)
      .first<{ organization_id: string | null }>();
    if (row?.organization_id) {
      await db
        .prepare(
          "UPDATE organizations SET active_jobs_count = MAX(0, active_jobs_count - 1), updated_at = ? WHERE id = ?",
        )
        .bind(now(), row.organization_id)
        .run();
    }
  } catch {
    // Graceful no-op on pre-0040 unit test schemas
  }
}

export async function createJobWorkflow(
  env: Env,
  ownerId: string,
  rawBody: Record<string, unknown>,
  headerIdempotencyKey?: string,
): Promise<{ statusCode: number; data: Record<string, unknown>; triggerMatch?: () => Promise<number> }> {
  const isV2 = rawBody?.schemaVersion === 2;
  const submissionKeyRaw =
    typeof rawBody?.submissionKey === "string"
      ? rawBody.submissionKey
      : headerIdempotencyKey;
  const submissionKey =
    submissionKeyRaw && submissionKeyRaw.trim().length >= 8
      ? submissionKeyRaw.trim().slice(0, 100)
      : undefined;

  if (!isV2) {
    // Legacy V1 compatibility path: validate with jobSchema, moderate, adapt & persist safely
    const parsedV1 = jobSchema
      .extend({ submissionKey: zOptionalSubmissionKey })
      .parse({ ...rawBody, ...(submissionKey ? { submissionKey } : {}) });

    if (parsedV1.startsAt < now() - 3600 || parsedV1.startsAt > now() + 366 * 86400) {
      throw new ApiError("INVALID_DATE");
    }
    if (
      (parsedV1.duration === "few" && (!parsedV1.endsAt || parsedV1.endsAt <= parsedV1.startsAt)) ||
      (parsedV1.duration !== "few" && parsedV1.endsAt !== null) ||
      (parsedV1.hours === "custom" && parsedV1.endTime <= parsedV1.startTime)
    ) {
      throw new ApiError("INVALID_SCHEDULE", 400, "Please check the end date and working hours.");
    }

    if (parsedV1.repostedFromJobId) {
      await verifyRepostSourceOwnership(env.DB, ownerId, parsedV1.repostedFromJobId, parsedV1.startsAt, parsedV1.title);
    }

    const payloadHash = await computePayloadHash({
      v: 1,
      ...parsedV1,
      submissionKey: undefined,
    });
    const idemHit = await checkJobIdempotency(env.DB, ownerId, parsedV1.submissionKey, payloadHash);
    if (idemHit.hit) {
      return { statusCode: idemHit.statusCode, data: idemHit.response };
    }

    const db = drizzle(env.DB);
    const existing = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.ownerId, ownerId), eq(jobs.submissionKey, parsedV1.submissionKey)))
      .get();
    if (existing) {
      return { statusCode: 200, data: existing };
    }

    const resolved = await resolveCategoryAndRoleStrictly(
      env.DB,
      parsedV1.categoryId,
      parsedV1.roleId,
      false,
    );
    const hydratedV2 = hydrateJobDraftV2FromStorage(
      {
        category_id: resolved.categoryId,
        role_id: resolved.roleId,
        title: parsedV1.title,
        details: parsedV1.details,
        workers: parsedV1.workers,
        pay_paise: parsedV1.payPaise,
        pay_unit: parsedV1.payUnit,
        paid_when: parsedV1.paidWhen,
        duration: parsedV1.duration,
        starts_at: parsedV1.startsAt,
        ends_at: parsedV1.endsAt,
        start_time: parsedV1.startTime,
        end_time: parsedV1.endTime,
        experience: parsedV1.experience,
        latitude: parsedV1.latitude,
        longitude: parsedV1.longitude,
        area: parsedV1.area,
        address: parsedV1.address,
        extras: parsedV1.extras,
        form_data: parsedV1.formData ?? null,
      },
      "en",
    );

    const moderationDecision = evaluateJobModeration(hydratedV2, {
      legacyTitle: parsedV1.title,
      legacyDetails: parsedV1.details,
      legacyAddress: parsedV1.address,
    });

    const id = crypto.randomUUID();
    const ts = now();
    await insertJobRowWithV2Fallback(env, {
      id,
      ownerId,
      categoryId: resolved.categoryId,
      roleId: resolved.roleId,
      title: parsedV1.title,
      details: parsedV1.details,
      area: parsedV1.area,
      address: parsedV1.address,
      latitude: parsedV1.latitude,
      longitude: parsedV1.longitude,
      startsAt: parsedV1.startsAt,
      endsAt: parsedV1.endsAt,
      duration: parsedV1.duration,
      hours: parsedV1.hours,
      startTime: parsedV1.startTime,
      endTime: parsedV1.endTime,
      workers: parsedV1.workers,
      payPaise: parsedV1.payPaise,
      payUnit: parsedV1.payUnit,
      paidWhen: parsedV1.paidWhen,
      experience: parsedV1.experience,
      extras: parsedV1.extras,
      formData: parsedV1.formData ?? null,
      submissionKey: parsedV1.submissionKey,
      repostedFromJobId: parsedV1.repostedFromJobId ?? null,
      status: moderationDecision.jobStatus,
      createdAt: ts,
      schemaVersion: 2,
      catalogueVersion: hydratedV2.catalogueVersion,
      canonicalPayloadJson: JSON.stringify(hydratedV2),
      moderationStatus: moderationDecision.moderationStatus,
      teachingMode: hydratedV2.teachingMode,
    });
    await syncJobRelationalTables(env.DB, id, hydratedV2);
    if (moderationDecision.moderationStatus !== "approved") {
      await recordJobModerationEntry(env.DB, {
        jobId: id,
        ownerId,
        report: moderationDecision.report,
      });
    }

    const saved = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.ownerId, ownerId), eq(jobs.submissionKey, parsedV1.submissionKey)))
      .get();
    const finalId = saved?.id || id;
    const responsePayload = {
      id: finalId,
      status: moderationDecision.jobStatus,
      moderationStatus: moderationDecision.moderationStatus,
      schemaVersion: 2,
    };

    await attachJobOrganization(
      env.DB,
      ownerId,
      finalId,
      rawBody?.organizationId,
      moderationDecision.jobStatus,
      parsedV1.title,
    );

    await storeJobIdempotency(env.DB, {
      ownerId,
      submissionKey: parsedV1.submissionKey,
      payloadHash,
      jobId: finalId,
      response: responsePayload,
      statusCode: 201,
    });

    return {
      statusCode: 200,
      data: responsePayload,
      triggerMatch:
        moderationDecision.jobStatus === "PUBLISHED"
          ? () =>
              matchAndNotifyNearbyWorkers(
                {
                  id: finalId,
                  ownerId,
                  categoryId: resolved.categoryId,
                  roleId: resolved.roleId,
                  title: parsedV1.title,
                  area: parsedV1.area,
                  latitude: parsedV1.latitude,
                  longitude: parsedV1.longitude,
                  payPaise: parsedV1.payPaise,
                  payUnit: parsedV1.payUnit,
                  teachingMode: hydratedV2.teachingMode,
                },
                env,
              )
          : undefined,
    };
  }

  // Canonical V2 Create Path
  const parsedDraft = jobDraftV2Schema.parse(rawBody);
  const normalized = normalizeJobDraftV2(parsedDraft);
  const effectiveSubmissionKey = normalized.submissionKey || submissionKey;
  if (!effectiveSubmissionKey) {
    throw new ApiError("SUBMISSION_KEY_REQUIRED", 400, "Missing submission idempotency key.");
  }

  const validation = validateJobDraftV2(normalized, normalized.language);
  if (!validation.valid) {
    const firstModReject = validation.issues.find((i) => i.code === "MODERATION_REJECTED");
    if (firstModReject) {
      throw new ApiError("CONTENT_MODERATION_REJECTED", 422, firstModReject.message);
    }
    throw new ApiError(
      "INVALID_JOB_VALIDATION",
      422,
      validation.issues[0]?.message || "Please complete required job details.",
    );
  }

  if (normalized.repostedFromJobId) {
    await verifyRepostSourceOwnership(
      env.DB,
      ownerId,
      normalized.repostedFromJobId,
      normalized.schedule.startsAt,
      projectDraftV2ToLegacyColumns(normalized).title,
    );
  }

  const resolvedCatRole = await resolveCategoryAndRoleStrictly(
    env.DB,
    normalized.categoryId,
    normalized.subcategoryId,
    true,
  );

  const moderationDecision = evaluateJobModeration(normalized);
  const projectedCols = projectDraftV2ToLegacyColumns(normalized);
  const { submissionKey: _ignoredKey, ...draftForHash } = normalized;
  const payloadHash = await computePayloadHash(draftForHash);

  const idemHit = await checkJobIdempotency(env.DB, ownerId, effectiveSubmissionKey, payloadHash);
  if (idemHit.hit) {
    return { statusCode: idemHit.statusCode, data: idemHit.response };
  }

  const db = drizzle(env.DB);
  const id = crypto.randomUUID();
  const ts = now();

  await insertJobRowWithV2Fallback(env, {
    id,
    ownerId,
    categoryId: resolvedCatRole.categoryId,
    roleId: resolvedCatRole.roleId,
    title: projectedCols.title,
    details: projectedCols.details,
    area: projectedCols.area,
    address: projectedCols.address,
    latitude: projectedCols.latitude,
    longitude: projectedCols.longitude,
    startsAt: projectedCols.startsAt,
    endsAt: projectedCols.endsAt,
    duration: projectedCols.duration,
    hours: projectedCols.hours,
    startTime: projectedCols.startTime,
    endTime: projectedCols.endTime,
    workers: projectedCols.workers,
    payPaise: projectedCols.payPaise,
    payUnit: projectedCols.payUnit,
    paidWhen: projectedCols.paidWhen,
    experience: projectedCols.experience,
    extras: projectedCols.extras,
    formData: null,
    submissionKey: effectiveSubmissionKey,
    repostedFromJobId: normalized.repostedFromJobId ?? null,
    status: moderationDecision.jobStatus,
    createdAt: ts,
    schemaVersion: 2,
    catalogueVersion: normalized.catalogueVersion,
    canonicalPayloadJson: projectedCols.canonicalPayloadJson,
    moderationStatus: moderationDecision.moderationStatus,
    teachingMode: normalized.teachingMode,
  });

  await syncJobRelationalTables(env.DB, id, normalized);
  if (moderationDecision.moderationStatus !== "approved") {
    await recordJobModerationEntry(env.DB, {
      jobId: id,
      ownerId,
      report: moderationDecision.report,
    });
  }

  const saved = await env.DB
    .prepare("SELECT id FROM jobs WHERE owner_id = ? AND submission_key = ?")
    .bind(ownerId, effectiveSubmissionKey)
    .first<{ id: string }>();
  const finalId = saved?.id || id;

  const responsePayload = {
    id: finalId,
    status: moderationDecision.jobStatus,
    moderationStatus: moderationDecision.moderationStatus,
    moderationReasons: moderationDecision.report.reasons,
    schemaVersion: 2,
    catalogueVersion: normalized.catalogueVersion,
    title: projectedCols.title,
    v2: projectJobV2ForViewer(normalized, { isOwner: true, isAcceptedWorker: true }),
  };

  await attachJobOrganization(
    env.DB,
    ownerId,
    finalId,
    rawBody?.organizationId,
    moderationDecision.jobStatus,
    projectedCols.title,
  );

  await storeJobIdempotency(env.DB, {
    ownerId,
    submissionKey: effectiveSubmissionKey,
    payloadHash,
    jobId: finalId,
    response: responsePayload,
    statusCode: 201,
  });

  return {
    statusCode: 201,
    data: responsePayload,
    triggerMatch:
      moderationDecision.jobStatus === "PUBLISHED"
        ? () =>
            matchAndNotifyNearbyWorkers(
              {
                id: finalId,
                ownerId,
                categoryId: resolvedCatRole.categoryId,
                roleId: resolvedCatRole.roleId,
                title: projectedCols.title,
                area: projectedCols.area,
                latitude: projectedCols.latitude,
                longitude: projectedCols.longitude,
                payPaise: projectedCols.payPaise,
                payUnit: projectedCols.payUnit,
                teachingMode: normalized.teachingMode,
              },
              env,
            )
        : undefined,
  };
}

import { z } from "zod";
const zOptionalSubmissionKey = z.string().min(8).max(100);

async function verifyRepostSourceOwnership(
  db: D1Database,
  ownerId: string,
  repostedFromJobId: string,
  startsAt: number,
  title: string,
): Promise<void> {
  if (startsAt <= now()) {
    throw new ApiError("INVALID_DATE", 400, "Choose a future start date before reposting.");
  }
  if (title.trim().length < 3) {
    throw new ApiError("INVALID_JOB", 400, "Add a valid job title before reposting.");
  }
  const source = await db
    .prepare(
      `SELECT j.owner_id AS ownerId, j.status,
              (SELECT COUNT(*) FROM interactions i WHERE i.job_id=j.id AND i.kind='job' AND i.status='COMPLETED') AS completedCount,
              j.workers AS workers
       FROM jobs j WHERE j.id=?`,
    )
    .bind(repostedFromJobId)
    .first<{ ownerId: string; status: string; completedCount: number; workers: number }>();
  if (!source) throw new ApiError("JOB_NOT_FOUND", 404);
  if (source.ownerId !== ownerId) throw new ApiError("UNAUTHORIZED", 403);
  const isCompletedOrEnded =
    ["COMPLETED", "CANCELLED", "EXPIRED"].includes(source.status) ||
    (source.workers > 0 && source.completedCount >= source.workers);
  if (!isCompletedOrEnded) {
    throw new ApiError("INVALID_STATE", 409, "Only completed or ended jobs can be reposted.");
  }
}

export async function getJobForEditWorkflow(
  db: D1Database,
  jobId: string,
  ownerId: string,
  preferredLang: SupportedLanguage = "en",
) {
  const row = await db
    .prepare(
      `SELECT j.*,
              (SELECT COUNT(*) FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS hiredCount
       FROM jobs j
       WHERE j.id = ? AND j.deleted_at IS NULL`,
    )
    .bind(jobId)
    .first<Record<string, unknown>>();

  if (!row) throw new ApiError("JOB_NOT_FOUND", 404, "Job not found.");
  if (row.owner_id !== ownerId) {
    throw new ApiError("UNAUTHORIZED", 403, "Only the owner can edit this job.");
  }

  const draft = hydrateJobDraftV2FromStorage(row, preferredLang);
  const hiredCount = asCount(row.hiredCount);
  return {
    jobId,
    status: String(row.status),
    moderationStatus: String(row.moderation_status ?? "approved"),
    isLegacyV1: Boolean(draft.isLegacyV1),
    hiredCount,
    lockedFields: hiredCount > 0 ? ["subcategoryId", "minWorkersFloor"] : [],
    draft,
  };
}

export async function updateJobWorkflow(
  env: Env,
  jobId: string,
  ownerId: string,
  rawBody: Record<string, unknown>,
) {
  const row = await env.DB
    .prepare(
      `SELECT j.*,
              (SELECT COUNT(*) FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) AS reservedCount,
              (SELECT COUNT(*) FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status = 'COMPLETED') AS completedCount
       FROM jobs j
       WHERE j.id = ?`,
    )
    .bind(jobId)
    .first<Record<string, unknown>>();

  if (!row) throw new ApiError("JOB_NOT_FOUND", 404);
  if (row.owner_id !== ownerId) {
    throw new ApiError("UNAUTHORIZED", 403, "You do not have permission to edit this job.");
  }
  if (["CANCELLED", "DELETED"].includes(String(row.status))) {
    throw new ApiError("INVALID_TRANSITION", 400, "Closed jobs cannot be edited.");
  }

  const reservedCount = asCount(row.reservedCount);
  const completedCount = asCount(row.completedCount);
  const prevDraft = hydrateJobDraftV2FromStorage(row, "en");
  const isV2 = rawBody?.schemaVersion === 2;

  let nextDraft: JobDraftV2;
  let resolvedCatRole: { categoryId: string; roleId: string };
  let projectedCols: ReturnType<typeof projectDraftV2ToLegacyColumns>;

  if (isV2) {
    const parsed = jobDraftV2Schema.parse(rawBody);
    nextDraft = normalizeJobDraftV2(parsed);
    const validation = validateJobDraftV2(nextDraft, nextDraft.language, { isEdit: true });
    if (!validation.valid) {
      throw new ApiError(
        "INVALID_JOB_VALIDATION",
        422,
        validation.issues[0]?.message || "Invalid job update details.",
      );
    }
    if (nextDraft.tutorArrangement.totalTutorsNeeded < reservedCount) {
      throw new ApiError(
        "CAPACITY_BELOW_RESERVED",
        409,
        "Required tutors cannot be fewer than tutors already accepted.",
      );
    }
    resolvedCatRole = await resolveCategoryAndRoleStrictly(
      env.DB,
      nextDraft.categoryId,
      nextDraft.subcategoryId,
      true,
    );
    projectedCols = projectDraftV2ToLegacyColumns(nextDraft);
  } else {
    const input = jobSchema.parse(rawBody);
    if (input.startsAt < now() - 86400 || input.startsAt > now() + 366 * 86400) {
      throw new ApiError("INVALID_DATE");
    }
    if (
      (input.duration === "few" && (!input.endsAt || input.endsAt <= input.startsAt)) ||
      (input.duration !== "few" && input.endsAt !== null) ||
      (input.hours === "custom" && input.endTime <= input.startTime)
    ) {
      throw new ApiError("INVALID_SCHEDULE", 400, "Please check the end date and working hours.");
    }
    if (input.workers < reservedCount) {
      throw new ApiError(
        "CAPACITY_BELOW_RESERVED",
        409,
        "Required members cannot be fewer than workers already accepted.",
      );
    }
    resolvedCatRole = await resolveCategoryAndRoleStrictly(
      env.DB,
      input.categoryId,
      input.roleId,
      false,
    );
    nextDraft = hydrateJobDraftV2FromStorage({
      ...row,
      category_id: resolvedCatRole.categoryId,
      role_id: resolvedCatRole.roleId,
      title: input.title,
      details: input.details,
      workers: input.workers,
      pay_paise: input.payPaise,
      pay_unit: input.payUnit,
      paid_when: input.paidWhen,
      duration: input.duration,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      start_time: input.startTime,
      end_time: input.endTime,
      experience: input.experience,
      latitude: input.latitude,
      longitude: input.longitude,
      area: input.area,
      address: input.address,
      extras: input.extras,
      form_data:
        (input.formData as Record<string, unknown> | undefined) ??
        (row.form_data as string | Record<string, unknown> | null | undefined) ??
        null,
    });
    projectedCols = projectDraftV2ToLegacyColumns(nextDraft);
    // Preserve explicit V1 user title & details if submitted via V1 client
    projectedCols.title = input.title || projectedCols.title;
    projectedCols.details = input.details || projectedCols.details;
  }

  const modDecision = evaluateJobModeration(nextDraft, {
    title: projectedCols.title,
    details: projectedCols.details,
  });

  const prevStatus = String(row.status);
  const targetWorkers = Math.max(1, Number(projectedCols.workers || 1));
  const withinWindow =
    projectedCols.duration === "ongoing" ||
    (projectedCols.endsAt != null && projectedCols.endsAt >= now() - 7 * 86400) ||
    projectedCols.startsAt >= now() - 30 * 86400;

  let nextStatus: string;
  if (modDecision.jobStatus === "PENDING_REVIEW") {
    nextStatus = "PENDING_REVIEW";
  } else if (prevStatus === "PAUSED") {
    nextStatus = "PAUSED";
  } else if (completedCount >= targetWorkers) {
    nextStatus = "COMPLETED";
  } else if (reservedCount >= targetWorkers) {
    nextStatus = "FILLED";
  } else if (withinWindow) {
    nextStatus = "PUBLISHED";
  } else {
    nextStatus = "EXPIRED";
  }

  const db = drizzle(env.DB);
  const ts = now();

  try {
    await db
      .update(jobs)
      .set({
        categoryId: resolvedCatRole.categoryId,
        roleId: resolvedCatRole.roleId,
        title: projectedCols.title,
        area: projectedCols.area,
        address: projectedCols.address,
        latitude: projectedCols.latitude,
        longitude: projectedCols.longitude,
        startsAt: projectedCols.startsAt,
        duration: projectedCols.duration,
        endsAt: projectedCols.endsAt,
        hours: projectedCols.hours,
        startTime: projectedCols.startTime,
        endTime: projectedCols.endTime,
        workers: projectedCols.workers,
        experience: projectedCols.experience,
        payPaise: projectedCols.payPaise,
        payUnit: projectedCols.payUnit,
        paidWhen: projectedCols.paidWhen,
        extras: projectedCols.extras,
        details: projectedCols.details,
        status: nextStatus,
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.ownerId, ownerId)));
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error);
    if (message.includes("CAPACITY_BELOW_RESERVED")) {
      throw new ApiError(
        "CAPACITY_BELOW_RESERVED",
        409,
        "Required members cannot be fewer than workers already accepted.",
      );
    }
    throw error;
  }

  await persistV2JobMetadataColumns(env.DB, jobId, {
    schemaVersion: 2,
    catalogueVersion: nextDraft.catalogueVersion,
    canonicalPayloadJson: projectedCols.canonicalPayloadJson,
    moderationStatus: modDecision.moderationStatus,
    teachingMode: nextDraft.teachingMode,
    updatedAt: ts,
  });

  await syncJobRelationalTables(env.DB, jobId, nextDraft);
  if (modDecision.moderationStatus !== "approved") {
    await recordJobModerationEntry(env.DB, {
      jobId,
      ownerId,
      report: modDecision.report,
    });
  }

  const diff = diffJobRevisions(prevDraft, nextDraft);
  await enqueueJobRevisionAndOutbox(env.DB, {
    jobId,
    editorId: ownerId,
    changedSections: diff.changedSections,
    isMaterial: diff.isMaterial,
    previousPayloadJson: JSON.stringify(prevDraft),
    nextPayloadJson: projectedCols.canonicalPayloadJson,
    jobTitle: projectedCols.title,
  });

  return {
    id: jobId,
    updated: true,
    status: nextStatus,
    moderationStatus: modDecision.moderationStatus,
    changedSections: diff.changedSections,
    isMaterial: diff.isMaterial,
  };
}

export async function repostJobWorkflow(
  env: Env,
  sourceJobId: string,
  ownerId: string,
  body: { startsAt?: number; submissionKey?: string },
) {
  const row = await env.DB
    .prepare("SELECT * FROM jobs WHERE id = ?")
    .bind(sourceJobId)
    .first<Record<string, unknown>>();
  if (!row) throw new ApiError("JOB_NOT_FOUND", 404);
  if (row.owner_id !== ownerId) throw new ApiError("UNAUTHORIZED", 403);

  const hydrated = hydrateJobDraftV2FromStorage(row, "en");
  const startsAt =
    typeof body.startsAt === "number" && body.startsAt > now()
      ? Math.round(body.startsAt)
      : now() + 86400;

  const repostDraft: JobDraftV2 = normalizeJobDraftV2({
    ...hydrated,
    schedule: {
      ...hydrated.schedule,
      startsAt,
      endsAt:
        hydrated.schedule.durationType === "one_time"
          ? startsAt + Math.round(hydrated.schedule.hoursPerSession * 3600)
          : null,
    },
    repostedFromJobId: sourceJobId,
    submissionKey: body.submissionKey || `repost-${sourceJobId}-${now()}`,
  });

  const created = await createJobWorkflow(env, ownerId, repostDraft as unknown as Record<string, unknown>);
  return created;
}

export async function closeJobWorkflow(
  db: D1Database,
  jobId: string,
  ownerId: string,
  rawBody: unknown,
) {
  const parsed: CloseJobV2Input = closeJobV2Schema.parse(rawBody ?? {});
  const row = await db
    .prepare("SELECT id, owner_id AS ownerId, status FROM jobs WHERE id = ?")
    .bind(jobId)
    .first<{ id: string; ownerId: string; status: string }>();
  if (!row) throw new ApiError("JOB_NOT_FOUND", 404);
  if (row.ownerId !== ownerId) throw new ApiError("UNAUTHORIZED", 403);
  if (["DELETED", "CANCELLED"].includes(row.status)) {
    return { id: jobId, status: row.status, closeReason: parsed.reason };
  }

  const nextStatus = parsed.reason === "filled" ? "FILLED" : "CANCELLED";
  const ts = now();
  await db
    .prepare("UPDATE jobs SET status = ? WHERE id = ? AND owner_id = ?")
    .bind(nextStatus, jobId, ownerId)
    .run();

  try {
    await db
      .prepare("UPDATE jobs SET close_reason = ?, updated_at = ? WHERE id = ?")
      .bind(parsed.reason, ts, jobId)
      .run();
  } catch {
    // Graceful pre-0039 fallback
  }

  if (String(row.status).toUpperCase() === "PUBLISHED") {
    await decrementOrgActiveJobs(db, jobId);
  }

  await db
    .prepare(
      `UPDATE interactions
       SET status = 'CANCELLED', cancelled_by = ?, cancellation_reason = ?, cancelled_at = ?
       WHERE job_id = ? AND kind = 'job' AND status = 'PENDING'`,
    )
    .bind(ownerId, `Job closed (${parsed.reason})`, ts, jobId)
    .run();

  return { id: jobId, status: nextStatus, closeReason: parsed.reason };
}

export async function applyToJobV2Workflow(
  db: D1Database,
  jobId: string,
  workerId: string,
  rawBody: unknown,
) {
  const input: ApplyJobV2Input = applyJobV2Schema.parse(rawBody ?? {});
  type ApplyJobMetaRow = {
    id: string;
    ownerId: string;
    categoryId: string;
    roleId: string;
    title: string;
    workers: number;
    payPaise: number;
    payUnit: string;
    duration: string;
    startsAt: number;
    endsAt: number | null;
    status: string;
    moderationStatus?: string | null;
    canonicalPayload?: string | null;
    roleName?: string | null;
    acceptedCount?: number | null;
    isBlocked?: number | boolean | null;
    workerSuspended?: number | null;
    ownerSuspended?: number | null;
  };

  let job: ApplyJobMetaRow | null = null;
  try {
    job = await db
      .prepare(
        `SELECT j.id, j.owner_id AS ownerId, j.category_id AS categoryId, j.role_id AS roleId,
                j.title, j.workers, j.pay_paise AS payPaise, j.pay_unit AS payUnit,
                COALESCE(j.duration, 'one') AS duration, j.starts_at AS startsAt, j.ends_at AS endsAt, j.status,
                j.moderation_status AS moderationStatus, j.canonical_payload AS canonicalPayload,
                COALESCE(r.name, 'Worker') AS roleName,
                (SELECT COUNT(*) FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')) AS acceptedCount,
                EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id = j.owner_id AND b.target_id = ?) OR (b.user_id = ? AND b.target_id = j.owner_id)) AS isBlocked,
                (SELECT suspended FROM users u WHERE u.id = ?) AS workerSuspended,
                (SELECT suspended FROM users u WHERE u.id = j.owner_id) AS ownerSuspended
         FROM jobs j
         LEFT JOIN roles r ON r.id = j.role_id
         WHERE j.id = ?`,
      )
      .bind(workerId, workerId, workerId, jobId)
      .first<ApplyJobMetaRow>();
  } catch (metaErr) {
    if (!String(metaErr).includes("no such column")) {
      throw metaErr;
    }
    job = await db
      .prepare(
        `SELECT j.id, j.owner_id AS ownerId, j.category_id AS categoryId, j.role_id AS roleId,
                j.title, j.workers, j.pay_paise AS payPaise, j.pay_unit AS payUnit,
                COALESCE(j.duration, 'one') AS duration, j.starts_at AS startsAt, j.ends_at AS endsAt, j.status,
                COALESCE(r.name, 'Worker') AS roleName,
                (SELECT COUNT(*) FROM interactions i WHERE i.job_id = j.id AND i.kind = 'job' AND i.status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')) AS acceptedCount,
                EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id = j.owner_id AND b.target_id = ?) OR (b.user_id = ? AND b.target_id = j.owner_id)) AS isBlocked,
                (SELECT suspended FROM users u WHERE u.id = ?) AS workerSuspended,
                (SELECT suspended FROM users u WHERE u.id = j.owner_id) AS ownerSuspended
         FROM jobs j
         LEFT JOIN roles r ON r.id = j.role_id
         WHERE j.id = ?`,
      )
      .bind(workerId, workerId, workerId, jobId)
      .first<ApplyJobMetaRow>();
  }

  if (!job) {
    throw new ApiError("JOB_NOT_FOUND", 404, "This job is no longer available.");
  }

  if (job.ownerId === workerId) {
    throw new ApiError(
      "SELF_APPLICATION",
      400,
      "Security Violation: You are the creator of this job posting and cannot apply to it.",
    );
  }

  if (
    Boolean(job.isBlocked) ||
    Number(job.workerSuspended || 0) === 1 ||
    Number(job.ownerSuspended || 0) === 1
  ) {
    throw new ApiError("INTERACTION_UNAVAILABLE", 403, "This interaction is unavailable.");
  }

  const isModerationApproved = (job.moderationStatus ?? "approved") === "approved";
  const isExpired = !(
    job.duration === "ongoing" ||
    (job.endsAt != null && job.endsAt >= now() - 7 * 86400) ||
    job.startsAt >= now() - 30 * 86400
  );

  if (job.status !== "PUBLISHED" || !isModerationApproved || isExpired) {
    throw new ApiError("JOB_NOT_AVAILABLE", 409, "This job is no longer accepting applications.");
  }

  if (Number(job.acceptedCount || 0) >= Math.max(1, Number(job.workers || 1))) {
    throw new ApiError("JOB_NOT_AVAILABLE", 409, "This job has already filled all available openings.");
  }

  // Validate assignment selection if multi-assignment V2 job — never silently substitute a filled or unintended slot.
  const assignments = await fetchJobAssignments(db, jobId);
  let chosenAssignmentKey: string | null = null;
  if (assignments.length > 0) {
    const requestedKey = input.assignmentIds?.[0];
    if (requestedKey) {
      const target = assignments.find((a) => a.assignmentKey === requestedKey);
      if (!target) {
        throw new ApiError("INVALID_ASSIGNMENT", 422, "Selected tutor role slot does not exist on this job.");
      }
      if (target.remainingTutors <= 0) {
        throw new ApiError("ASSIGNMENT_FILLED", 409, "This tutor role slot is already filled.");
      }
      chosenAssignmentKey = target.assignmentKey;
    } else {
      const openAssignments = assignments.filter((a) => a.remainingTutors > 0);
      if (openAssignments.length === 0) {
        throw new ApiError("ASSIGNMENT_FILLED", 409, "All role openings on this job are already filled.");
      }
      if (openAssignments.length > 1) {
        throw new ApiError(
          "ASSIGNMENT_REQUIRED",
          422,
          "Please choose which role opening you want to apply for.",
        );
      }
      chosenAssignmentKey = openAssignments[0]!.assignmentKey;
    }
  }

  // Create initial demo row cleanly when the job includes a demo policy
  const hydrated = hydrateJobDraftV2FromStorage({
    canonical_payload: job.canonicalPayload ?? null,
    category_id: job.categoryId,
    role_id: job.roleId,
  });
  if (hydrated.demo.offered && input.acknowledgedDemoTerms !== true) {
    throw new ApiError(
      "DEMO_ACKNOWLEDGEMENT_REQUIRED",
      422,
      "Please acknowledge the demo class terms before applying.",
    );
  }

  const id = crypto.randomUUID();
  const ts = now();
  const roleName = job.roleName?.trim() || "Worker";
  const titleSnapshot = job.title || roleName;
  const detailsText = input.message?.trim().slice(0, 500) || "";

  let result: { id: string } | null = null;
  try {
    try {
      result = await db
        .prepare(
          `INSERT INTO interactions
             (id, kind, job_id, owner_id, worker_id, status, details, created_at, job_title_snapshot, role_name_snapshot, pay_paise_snapshot, pay_unit_snapshot, assignment_key)
           VALUES (?, 'job', ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT DO NOTHING RETURNING id`,
        )
        .bind(
          id,
          job.id,
          job.ownerId,
          workerId,
          detailsText,
          ts,
          titleSnapshot,
          roleName,
          job.payPaise,
          job.payUnit,
          chosenAssignmentKey,
        )
        .first<{ id: string }>();
    } catch (insertErr) {
      const errStr = String(insertErr);
      if (errStr.includes("no such column")) {
        result = await db
          .prepare(
            "INSERT INTO interactions(id,kind,job_id,owner_id,worker_id,status,details,created_at) VALUES(?,'job',?,?,?,'PENDING',?,?) ON CONFLICT DO NOTHING RETURNING id",
          )
          .bind(id, job.id, job.ownerId, workerId, detailsText, ts)
          .first<{ id: string }>();
      } else {
        throw insertErr;
      }
    }
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error);
    if (message.includes("BLOCKED") || message.includes("SUSPENDED")) {
      throw new ApiError("INTERACTION_UNAVAILABLE", 403, "This interaction is unavailable.");
    }
    if (message.includes("JOB_UNAVAILABLE")) {
      throw new ApiError("JOB_NOT_AVAILABLE", 409, "This job is no longer accepting applications.");
    }
    throw error;
  }

  if (!result) {
    throw new ApiError("APPLICATION_EXISTS", 409, "You've already applied to this job.");
  }

  if (hydrated.demo.offered) {
    try {
      await db
        .prepare(
          `INSERT INTO job_demos
             (id, job_id, interaction_id, owner_id, worker_id, status, fee_mode, fee_paise, duration_minutes, mode, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'REQUESTED', ?, ?, ?, ?, '', ?, ?)
           ON CONFLICT(interaction_id) DO NOTHING`,
        )
        .bind(
          crypto.randomUUID(),
          job.id,
          id,
          job.ownerId,
          workerId,
          hydrated.demo.feeMode,
          hydrated.demo.feePaise,
          hydrated.demo.durationMinutes,
          hydrated.demo.mode ?? "same_as_job",
          ts,
          ts,
        )
        .run();
      await db
        .prepare("UPDATE interactions SET demo_status = 'REQUESTED' WHERE id = ?")
        .bind(id)
        .run();
    } catch {
      // Graceful pre-0039 fallback
    }
  }

  return {
    id,
    status: "PENDING",
    jobId: job.id,
    assignmentKey: chosenAssignmentKey,
    demoOffered: hydrated.demo.offered,
  };
}

export async function manageJobDemoWorkflow(
  db: D1Database,
  jobId: string,
  userId: string,
  rawBody: unknown,
) {
  const input: DemoActionInput = demoActionSchema.parse(rawBody ?? {});
  const interaction = await db
    .prepare(
      `SELECT id, job_id AS jobId, owner_id AS ownerId, worker_id AS workerId, status
       FROM interactions WHERE id = ? AND job_id = ? AND kind = 'job'`,
    )
    .bind(input.interactionId, jobId)
    .first<{ id: string; jobId: string; ownerId: string; workerId: string; status: string }>();

  if (!interaction) throw new ApiError("INTERACTION_NOT_FOUND", 404);
  if (interaction.ownerId !== userId && interaction.workerId !== userId) {
    throw new ApiError("UNAUTHORIZED", 403);
  }

  const nextDemoStatus =
    input.action === "schedule"
      ? "SCHEDULED"
      : input.action === "complete"
        ? "COMPLETED"
        : input.action === "cancel"
          ? "CANCELLED"
          : input.action === "no_show"
            ? "NO_SHOW"
            : "DISPUTED";

  const ts = now();
  try {
    await db
      .prepare(
        `UPDATE job_demos
         SET status = ?, scheduled_at = COALESCE(?, scheduled_at), notes = COALESCE(NULLIF(?, ''), notes), updated_at = ?
         WHERE interaction_id = ?`,
      )
      .bind(nextDemoStatus, input.scheduledAt ?? null, input.notes ?? "", ts, input.interactionId)
      .run();
    await db
      .prepare("UPDATE interactions SET demo_status = ? WHERE id = ?")
      .bind(nextDemoStatus, input.interactionId)
      .run();
  } catch {
    // Graceful pre-0039 fallback
  }

  return {
    jobId,
    interactionId: input.interactionId,
    demoStatus: nextDemoStatus,
    hireStatus: interaction.status,
  };
}

export async function reportJobWorkflow(
  db: D1Database,
  jobId: string,
  reporterId: string,
  rawBody: unknown,
) {
  const input: ReportJobV2Input = reportJobV2Schema.parse(rawBody ?? {});
  const job = await db
    .prepare("SELECT id, owner_id AS ownerId, status FROM jobs WHERE id = ?")
    .bind(jobId)
    .first<{ id: string; ownerId: string; status: string }>();
  if (!job) throw new ApiError("JOB_NOT_FOUND", 404);
  if (job.ownerId === reporterId) {
    throw new ApiError("CANNOT_REPORT_OWN_JOB", 400, "You cannot report your own posting.");
  }

  const ts = now();
  try {
    await db
      .prepare(
        `INSERT INTO job_reports (id, job_id, reporter_id, reason, details, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'OPEN', ?)
         ON CONFLICT(job_id, reporter_id) DO UPDATE SET reason = excluded.reason, details = excluded.details`,
      )
      .bind(crypto.randomUUID(), jobId, reporterId, input.reason, input.details ?? "", ts)
      .run();

    const reportCountRow = await db
      .prepare("SELECT COUNT(*) AS count FROM job_reports WHERE job_id = ?")
      .bind(jobId)
      .first<{ count: number }>();
    if (asCount(reportCountRow?.count) >= 3 && job.status === "PUBLISHED") {
      await db
        .prepare("UPDATE jobs SET status = 'PENDING_REVIEW', moderation_status = 'requires_review' WHERE id = ?")
        .bind(jobId)
        .run();
    }
  } catch {
    // Fallback to generic reports table if pre-0039
    await db
      .prepare(
        "INSERT INTO reports(id, reporter_id, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), reporterId, job.ownerId, input.reason, input.details ?? "", ts)
      .run();
  }

  return { reported: true, jobId };
}
