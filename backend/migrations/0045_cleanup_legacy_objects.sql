-- Cleanup orphaned legacy tables that are not referenced by schema.ts or backend/src,
-- remove expired geocode cache entries, and drop the stray test category/role.
-- Safe on both existing staging D1 and brand-new databases.

DROP TABLE IF EXISTS interaction_messages;
DROP TABLE IF EXISTS job_uploads;
DROP TABLE IF EXISTS phone_change_requests;
DROP TABLE IF EXISTS user_contact_phones;
DROP TABLE IF EXISTS user_saved_locations;

DELETE FROM geo_cache WHERE expires_at < (CAST(strftime('%s', 'now') AS INTEGER) * 1000);
DELETE FROM roles WHERE id = 'cook' AND category_id = 'other-kitchen-chief' AND NOT EXISTS (SELECT 1 FROM jobs WHERE role_id = 'cook');
DELETE FROM categories WHERE id = 'other-kitchen-chief' AND NOT EXISTS (SELECT 1 FROM jobs WHERE category_id = 'other-kitchen-chief') AND NOT EXISTS (SELECT 1 FROM service_profiles WHERE category_id = 'other-kitchen-chief');
