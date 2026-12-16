-- Pre-0027 baseline columns that existed on staging D1 prior to 0027_permanent_job_history_and_snapshots.sql.
-- Apply this ONLY when initializing a brand-new empty D1 database before running 0027+.
-- Do NOT prefix with a 4-digit migration number so Wrangler does not re-run it on staging/production.
ALTER TABLE interactions ADD COLUMN cancelled_by TEXT;
ALTER TABLE interactions ADD COLUMN cancellation_reason TEXT;
ALTER TABLE interactions ADD COLUMN cancelled_at INTEGER;
ALTER TABLE interactions ADD COLUMN accepted_at INTEGER;
ALTER TABLE interactions ADD COLUMN rejected_at INTEGER;
