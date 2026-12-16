-- BULAO Job Posting System V2 (Additive Forward Migration)
-- Preserves all historical jobs, applications, and triggers (0000-0038).

-- 1. Extend jobs table for canonical V2 payloads, moderation gating, and teaching mode
ALTER TABLE jobs ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE jobs ADD COLUMN catalogue_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE jobs ADD COLUMN canonical_payload TEXT;
ALTER TABLE jobs ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE jobs ADD COLUMN teaching_mode TEXT;
ALTER TABLE jobs ADD COLUMN close_reason TEXT;
ALTER TABLE jobs ADD COLUMN updated_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_jobs_v2_discovery
  ON jobs(status, moderation_status, teaching_mode, role_id, starts_at);

-- 2. Extend interactions for slot/assignment-level applications & independent demo status
ALTER TABLE interactions ADD COLUMN assignment_key TEXT;
ALTER TABLE interactions ADD COLUMN demo_status TEXT;

-- 3. Structured relational V2 tables
CREATE TABLE IF NOT EXISTS job_requirements (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  group_index INTEGER NOT NULL DEFAULT 0,
  student_count INTEGER NOT NULL DEFAULT 1 CHECK(student_count BETWEEN 1 AND 20),
  class_id TEXT,
  board_id TEXT,
  stream_id TEXT,
  course_id TEXT,
  branch_id TEXT,
  year_semester_id TEXT,
  exam_id TEXT,
  subjects_json TEXT NOT NULL DEFAULT '[]',
  topics_json TEXT NOT NULL DEFAULT '[]',
  medium_id TEXT,
  level_id TEXT,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_job_requirements_job ON job_requirements(job_id, group_index);

CREATE TABLE IF NOT EXISTS job_assignments (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  assignment_key TEXT NOT NULL,
  title TEXT NOT NULL,
  subject_ids_json TEXT NOT NULL DEFAULT '[]',
  group_ids_json TEXT NOT NULL DEFAULT '[]',
  required_tutors INTEGER NOT NULL DEFAULT 1 CHECK(required_tutors BETWEEN 1 AND 20),
  hired_tutors INTEGER NOT NULL DEFAULT 0 CHECK(hired_tutors >= 0),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'FILLED', 'CLOSED')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_job_assignments_unique ON job_assignments(job_id, assignment_key);
CREATE INDEX IF NOT EXISTS idx_job_assignments_job ON job_assignments(job_id, status);

CREATE TABLE IF NOT EXISTS job_hires (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  assignment_key TEXT NOT NULL,
  interaction_id TEXT NOT NULL UNIQUE REFERENCES interactions(id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_job_hires_job_assign ON job_hires(job_id, assignment_key, status);

CREATE TABLE IF NOT EXISTS job_demos (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  interaction_id TEXT NOT NULL UNIQUE REFERENCES interactions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  worker_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK(status IN ('REQUESTED', 'SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'DISPUTED')),
  fee_mode TEXT NOT NULL DEFAULT 'free' CHECK(fee_mode IN ('free', 'paid', 'adjustable_if_hired')),
  fee_paise INTEGER NOT NULL DEFAULT 0 CHECK(fee_paise BETWEEN 0 AND 500000),
  scheduled_at INTEGER,
  duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK(duration_minutes BETWEEN 15 AND 180),
  mode TEXT NOT NULL DEFAULT 'same_as_job',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_job_demos_job ON job_demos(job_id, status);

CREATE TABLE IF NOT EXISTS job_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  editor_id TEXT NOT NULL REFERENCES users(id),
  revision_number INTEGER NOT NULL CHECK(revision_number >= 1),
  changed_sections_json TEXT NOT NULL DEFAULT '[]',
  is_material INTEGER NOT NULL DEFAULT 0 CHECK(is_material IN (0, 1)),
  previous_payload TEXT NOT NULL,
  next_payload TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_job_revisions_unique ON job_revisions(job_id, revision_number);

CREATE TABLE IF NOT EXISTS job_moderation (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK(status IN ('approved', 'requires_review', 'rejected')),
  reasons_json TEXT NOT NULL DEFAULT '[]',
  flagged_fields_json TEXT NOT NULL DEFAULT '[]',
  reviewer_id TEXT REFERENCES users(id),
  reviewer_notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_job_moderation_status ON job_moderation(status, created_at);
CREATE INDEX IF NOT EXISTS idx_job_moderation_job ON job_moderation(job_id);

CREATE TABLE IF NOT EXISTS job_idempotency (
  owner_id TEXT NOT NULL REFERENCES users(id),
  submission_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  job_id TEXT NOT NULL,
  response_json TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 201,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, submission_key)
);
CREATE INDEX IF NOT EXISTS idx_job_idempotency_expires ON job_idempotency(expires_at);

CREATE TABLE IF NOT EXISTS job_notification_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  recipient_user_id TEXT NOT NULL REFERENCES users(id),
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'SENT', 'FAILED', 'CANCELLED')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  processed_at INTEGER,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_outbox_status ON job_notification_outbox(status, created_at);
CREATE INDEX IF NOT EXISTS idx_job_outbox_expires ON job_notification_outbox(expires_at);

CREATE TABLE IF NOT EXISTS job_reports (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'REVIEWED', 'DISMISSED', 'ACTIONED')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_job_reports_unique ON job_reports(job_id, reporter_id);
CREATE INDEX IF NOT EXISTS idx_job_reports_job ON job_reports(job_id, created_at);

-- 4. Update job_validate trigger to allow 0 paise for V2 negotiable/after_demo postings while guarding integrity & moderation
DROP TRIGGER IF EXISTS job_validate;
CREATE TRIGGER job_validate BEFORE INSERT ON jobs BEGIN
  SELECT (CASE
    WHEN NEW.workers NOT BETWEEN 1 AND 100
      OR NEW.pay_paise NOT BETWEEN (CASE WHEN COALESCE(NEW.schema_version, 1) >= 2 THEN 0 ELSE 100 END) AND 100000000
      OR NEW.pay_unit NOT IN ('hour', 'day', 'job', 'month')
      OR NEW.latitude NOT BETWEEN -90 AND 90
      OR NEW.longitude NOT BETWEEN -180 AND 180
    THEN RAISE(ABORT, 'INVALID_JOB')
  END);
  SELECT (CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM roles r
      JOIN categories c ON c.id = r.category_id
      WHERE r.id = NEW.role_id AND r.category_id = NEW.category_id AND c.kind = 'job'
    )
    THEN RAISE(ABORT, 'INVALID_ROLE')
  END);
END;

DROP TRIGGER IF EXISTS job_validate_update;
CREATE TRIGGER job_validate_update BEFORE UPDATE OF category_id, role_id, workers, pay_paise, pay_unit, latitude, longitude ON jobs BEGIN
  SELECT (CASE
    WHEN NEW.workers NOT BETWEEN 1 AND 100
      OR NEW.pay_paise NOT BETWEEN (CASE WHEN COALESCE(NEW.schema_version, 1) >= 2 THEN 0 ELSE 100 END) AND 100000000
      OR NEW.pay_unit NOT IN ('hour', 'day', 'job', 'month')
      OR NEW.latitude NOT BETWEEN -90 AND 90
      OR NEW.longitude NOT BETWEEN -180 AND 180
    THEN RAISE(ABORT, 'INVALID_JOB')
  END);
  SELECT (CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM roles r
      JOIN categories c ON c.id = r.category_id
      WHERE r.id = NEW.role_id AND r.category_id = NEW.category_id AND c.kind = 'job'
    )
    THEN RAISE(ABORT, 'INVALID_ROLE')
  END);
END;

-- Keep interaction_validate gating moderated jobs out of applications
DROP TRIGGER IF EXISTS interaction_validate;
CREATE TRIGGER interaction_validate BEFORE INSERT ON interactions BEGIN
  SELECT (CASE WHEN NEW.kind NOT IN ('job', 'service') OR NEW.owner_id = NEW.worker_id THEN RAISE(ABORT, 'INVALID_INTERACTION') END);
  SELECT (CASE WHEN EXISTS(SELECT 1 FROM users WHERE id IN (NEW.owner_id, NEW.worker_id) AND suspended = 1) THEN RAISE(ABORT, 'SUSPENDED') END);
  SELECT (CASE WHEN EXISTS(SELECT 1 FROM blocks WHERE (user_id = NEW.owner_id AND target_id = NEW.worker_id) OR (user_id = NEW.worker_id AND target_id = NEW.owner_id)) THEN RAISE(ABORT, 'BLOCKED') END);
  SELECT (CASE WHEN NEW.kind = 'job' AND NOT EXISTS(
    SELECT 1 FROM jobs
    WHERE id = NEW.job_id
      AND owner_id = NEW.owner_id
      AND status = 'PUBLISHED'
      AND COALESCE(moderation_status, 'approved') = 'approved'
  ) THEN RAISE(ABORT, 'JOB_UNAVAILABLE') END);
END;

-- 5. Authoritative Category & Subcategory Catalogue Seeding (derived from @bulao/domain)
INSERT INTO categories (id, kind, name, icon) VALUES
  ('tuition', 'job', 'Tuition', '📚'),
  ('education-training', 'job', 'Education & Training', '🎓'),
  ('other', 'job', 'Other work', '➕'),
  ('events', 'job', 'Events & Help', '🎉'),
  ('shops', 'job', 'Shops & Retail', '🏪'),
  ('household', 'job', 'Household Help', '🏠'),
  ('promotion', 'job', 'Local Promotion', '📢'),
  ('food', 'job', 'Food & Catering', '🍽️')
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name;

INSERT INTO roles (id, category_id, name, icon) VALUES
  ('school-tuition', 'tuition', 'School tuition', '📖'),
  ('college-tuition', 'tuition', 'College tuition', '🎓'),
  ('competitive-exams', 'education-training', 'Exam coaching', '📝'),
  ('computer-it-courses', 'education-training', 'Computer & IT', '💻'),
  ('vocational-skills', 'education-training', 'Skill training', '🛠️'),
  ('languages-creative', 'education-training', 'Languages & arts', '🎨'),
  ('other-role', 'other', 'Other work', '➕'),
  -- Legacy alias roles preserved under authoritative categories so existing historical jobs stay valid
  ('tutor', 'tuition', 'School tuition', '📖'),
  ('home-tutor', 'tuition', 'School tuition', '📖'),
  ('school_tuition', 'tuition', 'School tuition', '📖'),
  ('home_tutor', 'tuition', 'School tuition', '📖'),
  ('college-tutor', 'tuition', 'College tuition', '🎓'),
  ('college_tuition', 'tuition', 'College tuition', '🎓'),
  ('exam-coach', 'education-training', 'Exam coaching', '📝'),
  ('competitive_exams', 'education-training', 'Exam coaching', '📝'),
  ('computer-trainer', 'education-training', 'Computer & IT', '💻'),
  ('it-trainer', 'education-training', 'Computer & IT', '💻'),
  ('computer_it_courses', 'education-training', 'Computer & IT', '💻'),
  ('skill-trainer', 'education-training', 'Skill training', '🛠️'),
  ('vocational-trainer', 'education-training', 'Skill training', '🛠️'),
  ('vocational_skills', 'education-training', 'Skill training', '🛠️'),
  ('music-teacher', 'education-training', 'Languages & arts', '🎨'),
  ('art-teacher', 'education-training', 'Languages & arts', '🎨'),
  ('language-trainer', 'education-training', 'Languages & arts', '🎨'),
  ('languages_creative', 'education-training', 'Languages & arts', '🎨'),
  ('other', 'other', 'Other work', '➕'),
  ('helper', 'other', 'Other work', '➕'),
  ('custom', 'other', 'Other work', '➕')
ON CONFLICT(id) DO UPDATE SET
  category_id = excluded.category_id,
  name = excluded.name;
