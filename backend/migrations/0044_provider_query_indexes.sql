-- Performance indexes for provider dashboard stats, recent jobs, job history,
-- capacity checks, and history worker review lookups.
-- Targets: O(N) single-pass aggregations and indexed joins instead of full scans.

CREATE INDEX IF NOT EXISTS jobs_owner_org_created_idx
  ON jobs(owner_id, organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS interactions_owner_kind_job_worker_idx
  ON interactions(owner_id, kind, job_id, worker_id);

CREATE INDEX IF NOT EXISTS interactions_job_kind_status_idx
  ON interactions(job_id, kind, status, created_at DESC);

CREATE INDEX IF NOT EXISTS reviews_interaction_target_idx
  ON reviews(interaction_id, target_id);
