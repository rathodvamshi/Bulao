-- Organization / Business Profiles (additive, role-isolated from personal users.name)
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  handle TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL,
  org_type TEXT NOT NULL DEFAULT 'other',
  logo_url TEXT,
  about TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL,
  coarse_lat REAL NOT NULL,
  coarse_lng REAL NOT NULL,
  uses_jobs INTEGER NOT NULL DEFAULT 1,
  uses_services INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  registration_id TEXT,
  active_jobs_count INTEGER NOT NULL DEFAULT 0,
  total_hires_count INTEGER NOT NULL DEFAULT 0,
  report_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  name_changed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS organizations_owner_idx ON organizations(owner_user_id, deleted_at);
CREATE INDEX IF NOT EXISTS organizations_discovery_idx ON organizations(status, verification_status, name_normalized);
CREATE INDEX IF NOT EXISTS organizations_geo_idx ON organizations(status, coarse_lat, coarse_lng);
CREATE UNIQUE INDEX IF NOT EXISTS organizations_reg_id_unique
  ON organizations(registration_id)
  WHERE registration_id IS NOT NULL AND TRIM(registration_id) <> '' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS organization_followers (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS org_followers_user_idx ON organization_followers(user_id);

CREATE TABLE IF NOT EXISTS organization_reports (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS org_reports_unique_user
  ON organization_reports(organization_id, reporter_user_id);

ALTER TABLE jobs ADD COLUMN organization_id TEXT REFERENCES organizations(id);
ALTER TABLE jobs ADD COLUMN posted_as_name TEXT;
ALTER TABLE service_profiles ADD COLUMN organization_id TEXT REFERENCES organizations(id);

CREATE INDEX IF NOT EXISTS jobs_org_idx ON jobs(organization_id, status);
CREATE INDEX IF NOT EXISTS service_profiles_org_idx ON service_profiles(organization_id);
