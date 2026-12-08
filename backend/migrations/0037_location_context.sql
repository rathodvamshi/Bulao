-- Additive metadata; legacy coordinates remain intact. No address rows are deleted.
ALTER TABLE user_locations ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE user_locations ADD COLUMN accuracy_meters REAL;
ALTER TABLE user_locations ADD COLUMN captured_at INTEGER;
ALTER TABLE user_locations ADD COLUMN city TEXT;
ALTER TABLE user_locations ADD COLUMN place_id TEXT;
-- Same address text can refer to two deliberately different map pins.
-- Keep the v2 index until the v3 Worker is deployed; old Workers target it.
-- The release workflow removes it in a separate, guarded post-deploy step.
CREATE UNIQUE INDEX user_locations_pin_identity
  ON user_locations(user_id,address_key,round(latitude,5),round(longitude,5),is_default);
CREATE TABLE worker_location_preferences (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  area TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
  radius_km REAL NOT NULL CHECK(radius_km BETWEEN 1 AND 50),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  updated_at INTEGER NOT NULL
);
CREATE INDEX worker_location_geo ON worker_location_preferences(enabled,latitude,longitude,user_id);
CREATE INDEX service_matching_geo ON service_profiles(available,archived_at,latitude,longitude,user_id);
-- Browsing locations are intentionally NOT copied into work preferences.
CREATE INDEX notification_match_lookup ON notifications(user_id,type,created_at);
