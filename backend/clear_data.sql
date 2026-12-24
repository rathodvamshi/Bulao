-- ============================================================
-- Bulao Database Complete Clean & Fresh Start Script
-- Removes all user accounts, personal data, organizations,
-- sessions, jobs (including Job Posting V2 child tables),
-- interactions, reviews, ratings, push devices, notifications,
-- and operational/auth history.
--
-- Preserves system catalog & cache data:
-- categories, roles, locations, app_assets,
-- story_collections, story_images, service_category_schemas,
-- geo_cache.
-- ============================================================

PRAGMA foreign_keys = OFF;

-- 1. Push notifications & devices
DELETE FROM push_deliveries;
DELETE FROM notification_push_outbox;
DELETE FROM push_devices;
DELETE FROM notifications;

-- 2. Organizations
DELETE FROM organization_reports;
DELETE FROM organization_followers;
DELETE FROM organizations;

-- 3. Reviews, ratings, disputes & reports
DELETE FROM service_review_images;
DELETE FROM service_review_reports;
DELETE FROM service_ratings;
DELETE FROM reviews;
DELETE FROM reports;
DELETE FROM blocks;
DELETE FROM app_feedback;
DELETE FROM job_reports;

-- 4. Job Posting V2 child tables
DELETE FROM job_notification_outbox;
DELETE FROM job_idempotency;
DELETE FROM job_moderation;
DELETE FROM job_revisions;
DELETE FROM job_demos;
DELETE FROM job_hires;
DELETE FROM job_assignments;
DELETE FROM job_requirements;

-- 5. Interactions & offline payments
DELETE FROM service_offline_payments;
DELETE FROM user_hidden_interaction_history;
DELETE FROM interactions;

-- 6. Services & offerings
DELETE FROM service_offerings;
DELETE FROM service_profiles;
DELETE FROM provider_common_profiles;

-- 7. Jobs & job history
DELETE FROM user_hidden_job_history;
DELETE FROM jobs;

-- 8. User locations & saved places
DELETE FROM saved_places;
DELETE FROM user_locations;
DELETE FROM worker_location_preferences;

-- 9. User uploaded media & intents
DELETE FROM uploaded_image_assets;
DELETE FROM image_intents;

-- 10. Auth, sessions, challenges, devices & rate limits
DELETE FROM sessions;
DELETE FROM auth_events;
DELETE FROM otp_deliveries;
DELETE FROM otp_devices;
DELETE FROM otp_challenges;
DELETE FROM otp_cooldowns;
DELETE FROM rate_limits;
DELETE FROM provider_usage;

-- 11. Purge all user accounts
DELETE FROM users;

PRAGMA foreign_keys = ON;
