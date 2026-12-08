-- Run ONLY after the v3 Worker is deployed. Re-running is safe.
-- Fails before dropping anything if the expansion migration is missing.
SELECT source, accuracy_meters, captured_at, city, place_id FROM user_locations LIMIT 0;
SELECT radius_km FROM worker_location_preferences LIMIT 0;
-- INDEXED BY fails closed if the replacement uniqueness index is absent.
SELECT id FROM user_locations INDEXED BY user_locations_pin_identity LIMIT 0;
DROP INDEX IF EXISTS user_locations_address_identity;
