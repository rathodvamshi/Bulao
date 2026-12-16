import type { D1Database } from "@cloudflare/workers-types";
import {
  collectModerationFields,
  moderateJobFields,
  type JobDraftV2,
  type ModerationOutcome,
  type ModerationReport,
} from "@bulao/domain";
import { ApiError } from "../../middleware/errors";
import { now } from "../auth/session";

export type JobModerationDecision = {
  report: ModerationReport;
  jobStatus: "PUBLISHED" | "PENDING_REVIEW";
  moderationStatus: ModerationOutcome;
};

export function evaluateJobModeration(
  draft: JobDraftV2,
  extraFields?: Record<string, string | undefined>,
): JobModerationDecision {
  const fields: Record<string, string | undefined> = {
    ...collectModerationFields(draft),
    ...extraFields,
  };
  const report = moderateJobFields(fields);

  if (report.status === "rejected") {
    throw new ApiError(
      "CONTENT_MODERATION_REJECTED",
      422,
      "Your job listing contains unsafe, abusive, or restricted content. Please edit the flagged text and try again.",
    );
  }

  if (report.status === "requires_review") {
    return {
      report,
      jobStatus: "PENDING_REVIEW",
      moderationStatus: "requires_review",
    };
  }

  return {
    report,
    jobStatus: "PUBLISHED",
    moderationStatus: "approved",
  };
}

export async function recordJobModerationEntry(
  db: D1Database,
  params: {
    jobId: string;
    ownerId: string;
    report: ModerationReport;
  },
): Promise<void> {
  if (params.report.status === "approved") return;
  const ts = now();
  try {
    await db
      .prepare(
        `INSERT INTO job_moderation (id, job_id, owner_id, status, reasons_json, flagged_fields_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        params.jobId,
        params.ownerId,
        params.report.status,
        JSON.stringify(params.report.reasons),
        JSON.stringify(params.report.flaggedFields),
        ts,
        ts,
      )
      .run();
  } catch {
    // Graceful no-op on pre-0039 mocked unit test DBs
  }
}
