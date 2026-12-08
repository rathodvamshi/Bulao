ALTER TABLE jobs ADD COLUMN reposted_from_job_id TEXT REFERENCES jobs(id);
CREATE INDEX jobs_repost_source ON jobs(reposted_from_job_id);
ALTER TABLE jobs ADD COLUMN form_data TEXT;
