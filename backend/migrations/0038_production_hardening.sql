-- Restore JOB_UNAVAILABLE transition check (dropped when 0031 recreated interaction_transition),
-- ensure superseded pin-identity index is cleaned up, and add cross-PoP geocoding cache table.
DROP TRIGGER IF EXISTS interaction_transition;
CREATE TRIGGER interaction_transition BEFORE UPDATE ON interactions BEGIN
  SELECT CASE WHEN NEW.owner_id!=OLD.owner_id OR NEW.worker_id!=OLD.worker_id OR NEW.kind!=OLD.kind OR NEW.job_id IS NOT OLD.job_id OR NEW.service_id IS NOT OLD.service_id THEN RAISE(ABORT,'IMMUTABLE_PARTICIPANTS') END;
  SELECT CASE WHEN OLD.status != NEW.status AND NOT (
    (OLD.status='PENDING' AND NEW.status IN ('ACCEPTED','REJECTED','WITHDRAWN','CANCELLED','CANCELLED_BY_SEEKER','CANCELLED_BY_PROVIDER')) OR
    (OLD.status='REJECTED' AND NEW.status='ACCEPTED') OR
    (OLD.status='ACCEPTED' AND NEW.status IN ('IN_PROGRESS','CANCELLED','CANCELLED_BY_SEEKER','CANCELLED_BY_PROVIDER')) OR
    (OLD.status='IN_PROGRESS' AND NEW.status IN ('IN_PROGRESS','COMPLETED','CANCELLED','CANCELLED_BY_SEEKER','CANCELLED_BY_PROVIDER'))
  ) THEN RAISE(ABORT,'INVALID_TRANSITION') END;
  SELECT CASE WHEN
    (OLD.owner_confirmed_at IS NOT NULL AND NEW.owner_confirmed_at IS NOT OLD.owner_confirmed_at AND NOT (NEW.owner_confirmed_at IS NULL AND OLD.completion_rejected_at IS NULL AND NEW.completion_rejected_at IS NOT NULL)) OR
    (OLD.worker_confirmed_at IS NOT NULL AND NEW.worker_confirmed_at IS NOT OLD.worker_confirmed_at AND NOT (NEW.worker_confirmed_at IS NULL AND OLD.completion_rejected_at IS NULL AND NEW.completion_rejected_at IS NOT NULL))
    THEN RAISE(ABORT,'IMMUTABLE_CONFIRMATION') END;
  SELECT CASE WHEN NEW.status='COMPLETED' AND (NEW.owner_confirmed_at IS NULL OR NEW.worker_confirmed_at IS NULL OR NEW.completion_rejected_at IS NOT NULL) THEN RAISE(ABORT,'COMPLETION_REQUIRED') END;
  SELECT CASE WHEN NEW.status='ACCEPTED' AND OLD.status!='ACCEPTED' AND NEW.kind='job' AND NOT EXISTS(
    SELECT 1 FROM jobs WHERE id=NEW.job_id AND status='PUBLISHED'
      AND (duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30)
  ) THEN RAISE(ABORT,'JOB_UNAVAILABLE') END;
  SELECT CASE WHEN NEW.status='ACCEPTED' AND OLD.status!='ACCEPTED' AND NEW.kind='job' AND (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.job_id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) >= (SELECT workers FROM jobs WHERE id=NEW.job_id) THEN RAISE(ABORT,'JOB_CAPACITY') END;
END;

DROP INDEX IF EXISTS user_locations_address_identity;

CREATE TABLE IF NOT EXISTS geo_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS geo_cache_expiry_idx ON geo_cache(expires_at);
