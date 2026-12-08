-- Canonical identity and last-use ordering belong to the database.
ALTER TABLE user_locations ADD COLUMN last_used_at INTEGER;
ALTER TABLE user_locations ADD COLUMN address_key TEXT GENERATED ALWAYS AS (trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(trim(address)), ',', ' '), '.', ' '), char(9), ' '), char(10), ' '), char(13), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))) VIRTUAL;
UPDATE user_locations SET last_used_at = COALESCE(updated_at, created_at) * 1000;
-- Keep the newest historical copy of each saved address.
DELETE FROM user_locations WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY user_id, is_default, address_key
      ORDER BY last_used_at DESC, created_at DESC, id DESC
    ) AS rank FROM user_locations
  ) WHERE rank > 1
);
DELETE FROM user_locations WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY user_id ORDER BY last_used_at DESC, created_at DESC, id DESC
    ) AS rank FROM user_locations WHERE is_default = 1
  ) WHERE rank > 1
);
CREATE UNIQUE INDEX user_locations_address_identity ON user_locations(user_id, address_key, is_default);
CREATE UNIQUE INDEX user_locations_current_owner ON user_locations(user_id) WHERE is_default = 1;
DELETE FROM user_locations WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY user_id ORDER BY last_used_at DESC, created_at DESC, id DESC
    ) AS rank FROM user_locations WHERE is_default = 0
  ) WHERE rank > 5
);
CREATE INDEX user_locations_recency ON user_locations(user_id, is_default, last_used_at DESC);
