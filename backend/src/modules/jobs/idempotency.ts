import type { D1Database } from "@cloudflare/workers-types";
import { ApiError } from "../../middleware/errors";
import { now } from "../auth/session";

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSort);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[k] = canonicalSort((value as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return value;
}

export async function computePayloadHash(payload: unknown): Promise<string> {
  const canonicalJson = JSON.stringify(canonicalSort(payload));
  const bytes = new TextEncoder().encode(canonicalJson);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export type IdempotencyLookupResult =
  | { hit: false }
  | { hit: true; response: Record<string, unknown>; statusCode: number };

export async function checkJobIdempotency(
  db: D1Database,
  ownerId: string,
  submissionKey: string | undefined,
  payloadHash: string,
): Promise<IdempotencyLookupResult> {
  if (!submissionKey) return { hit: false };
  try {
    const existing = await db
      .prepare(
        `SELECT payload_hash AS payloadHash, job_id AS jobId, response_json AS responseJson, status_code AS statusCode, expires_at AS expiresAt
         FROM job_idempotency
         WHERE owner_id = ? AND submission_key = ?`,
      )
      .bind(ownerId, submissionKey)
      .first<{
        payloadHash: string;
        jobId: string;
        responseJson: string;
        statusCode: number;
        expiresAt: number;
      }>();

    if (!existing) {
      return { hit: false };
    }
    if (existing.expiresAt <= now()) {
      await db
        .prepare("DELETE FROM job_idempotency WHERE owner_id = ? AND submission_key = ?")
        .bind(ownerId, submissionKey)
        .run();
      return { hit: false };
    }
    if (existing.payloadHash !== payloadHash) {
      throw new ApiError(
        "IDEMPOTENCY_CONFLICT",
        409,
        "This submission key was already used for a different job payload.",
      );
    }
    try {
      const parsed = JSON.parse(existing.responseJson) as Record<string, unknown>;
      return {
        hit: true,
        response: { ...parsed, replayed: true },
        statusCode: existing.statusCode || 200,
      };
    } catch {
      return {
        hit: true,
        response: { id: existing.jobId, replayed: true },
        statusCode: existing.statusCode || 200,
      };
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    // Fallback check on jobs.submission_key for pre-0039 environments
    const existingJob = await db
      .prepare("SELECT id, status FROM jobs WHERE owner_id = ? AND submission_key = ?")
      .bind(ownerId, submissionKey)
      .first<{ id: string; status: string }>();
    if (existingJob) {
      return {
        hit: true,
        response: { id: existingJob.id, status: existingJob.status, replayed: true },
        statusCode: 200,
      };
    }
    return { hit: false };
  }
}

export async function storeJobIdempotency(
  db: D1Database,
  params: {
    ownerId: string;
    submissionKey: string | undefined;
    payloadHash: string;
    jobId: string;
    response: Record<string, unknown>;
    statusCode?: number;
  },
): Promise<void> {
  if (!params.submissionKey) return;
  const ts = now();
  const expiresAt = ts + 30 * 86400; // Bounded 30-day idempotency retention
  try {
    await db
      .prepare(
        `INSERT INTO job_idempotency (owner_id, submission_key, payload_hash, job_id, response_json, status_code, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, submission_key) DO NOTHING`,
      )
      .bind(
        params.ownerId,
        params.submissionKey,
        params.payloadHash,
        params.jobId,
        JSON.stringify(params.response),
        params.statusCode ?? 201,
        ts,
        expiresAt,
      )
      .run();
  } catch {
    // Graceful no-op if idempotency table is absent in legacy mock DBs
  }
}
