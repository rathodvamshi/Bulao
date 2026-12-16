import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = fileURLToPath(new URL("../", import.meta.url));
const migrationsDir = path.join(root, "backend/migrations");

const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f))
  .sort();

if (files.length === 0) {
  console.error("No migration files found.");
  process.exit(1);
}

const PRE_0027_STAGING_BASELINE = fs.readFileSync(
  path.join(root, "backend/scripts/baseline_pre_0027.sql"),
  "utf8",
);

const db = new DatabaseSync(":memory:");
const failures = [];

for (const file of files) {
  if (file === "0027_permanent_job_history_and_snapshots.sql") {
    db.exec(PRE_0027_STAGING_BASELINE);
  }
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  try {
    db.exec(sql);
  } catch (error) {
    failures.push({ file, error: String(error?.message ?? error) });
  }
}

if (failures.length > 0) {
  console.error("Migration verification failed:", JSON.stringify(failures, null, 2));
  process.exit(1);
}

// Verify Job Posting V2 (0039) tables, columns, and seeded categories exist.
const jobCols = db.prepare("PRAGMA table_info(jobs)").all().map((c) => c.name);
for (const col of ["schema_version", "catalogue_version", "canonical_payload", "moderation_status", "teaching_mode"]) {
  if (!jobCols.includes(col)) {
    console.error(`Missing expected V2 column on jobs: ${col}`);
    process.exit(1);
  }
}

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table'")
  .all()
  .map((r) => r.name);
for (const tbl of [
  "job_requirements",
  "job_assignments",
  "job_hires",
  "job_demos",
  "job_revisions",
  "job_moderation",
  "job_idempotency",
  "job_notification_outbox",
  "job_reports",
  "geo_cache",
]) {
  if (!tables.includes(tbl)) {
    console.error(`Missing expected table after migrations: ${tbl}`);
    process.exit(1);
  }
}

const catCount = db.prepare("SELECT COUNT(*) AS c FROM categories WHERE kind='job'").get().c;
if (Number(catCount) < 7) {
  console.error(`Expected seeded job categories >= 7, got ${catCount}`);
  process.exit(1);
}

console.log(`Migration verification passed: ${files.length}/${files.length} migrations applied cleanly.`);
