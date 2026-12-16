import type { D1Database } from "@cloudflare/workers-types";
import {
  hydrateJobDraftV2FromStorage,
  projectDraftV2ToLegacyColumns,
  type LegacyJobDbLike,
} from "@bulao/domain";
import { now } from "../auth/session";
import { syncJobRelationalTables } from "./repository";

/**
 * Bounded batch historical backfill utility converting legacy schema_version=1 jobs
 * into canonical schema_version=2 payloads and relational tables without inventing
 * unspecified fields or overwriting published titles unnecessarily.
 */
export async function backfillLegacyJobsToV2(
  db: D1Database,
  options?: { batchSize?: number },
): Promise<{ scanned: number; migrated: number; failedIds: string[] }> {
  const limit = Math.min(100, Math.max(1, options?.batchSize ?? 25));
  const rows = await db
    .prepare(
      `SELECT id, schema_version, canonical_payload, category_id, role_id, title, details, workers,
              pay_paise, pay_unit, paid_when, duration, starts_at, ends_at, start_time, end_time,
              experience, latitude, longitude, area, address, extras, form_data, teaching_mode
       FROM jobs
       WHERE COALESCE(schema_version, 1) < 2
         AND deleted_at IS NULL
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(limit)
    .all<LegacyJobDbLike & { id: string }>();

  let migrated = 0;
  const failedIds: string[] = [];
  const ts = now();

  for (const row of rows.results) {
    try {
      const draft = hydrateJobDraftV2FromStorage(row, "en");
      const projected = projectDraftV2ToLegacyColumns(draft, "en");
      await db
        .prepare(
          `UPDATE jobs
           SET schema_version = 2,
               catalogue_version = ?,
               canonical_payload = ?,
               teaching_mode = COALESCE(teaching_mode, ?),
               updated_at = COALESCE(updated_at, ?)
           WHERE id = ? AND COALESCE(schema_version, 1) < 2`,
        )
        .bind(
          projected.catalogueVersion,
          projected.canonicalPayloadJson,
          projected.teachingMode,
          ts,
          row.id,
        )
        .run();

      await syncJobRelationalTables(db, row.id, draft);
      migrated++;
    } catch {
      failedIds.push(row.id);
    }
  }

  return {
    scanned: rows.results.length,
    migrated,
    failedIds,
  };
}
