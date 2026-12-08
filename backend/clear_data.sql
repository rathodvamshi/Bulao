-- ============================================================
-- Bulao Database Complete Clean & Fresh Start Script
-- Removes all user accounts, personal data, sessions, jobs,
-- interactions, reviews, ratings, push devices, notifications,
-- and operational/auth history.
--
-- Preserves system catalog data:
-- categories, roles, locations, app_assets,
-- story_collections, story_images, service_category_schemas.
-- ============================================================

PRAGMA foreign_keys = OFF;

-- 1. Push notifications & devices
DELETE FROM push_deliveries;
DELETE FROM notification_push_outbox;
DELETE FROM push_devices;
DELETE FROM notifications;

-- 2. Reviews, ratings, disputes & reports
DELETE FROM service_review_images;
DELETE FROM service_review_reports;
DELETE FROM service_ratings;
DELETE FROM reviews;
DELETE FROM reports;
DELETE FROM blocks;
DELETE FROM app_feedback;

-- 3. Interactions, messages & offline payments
DELETE FROM service_offline_payments;
DELETE FROM user_hidden_interaction_history;
DELETE FROM interaction_messages;
DELETE FROM interactions;

-- 4. Services & offerings
DELETE FROM service_offerings;
DELETE FROM service_profiles;
DELETE FROM provider_common_profiles;

-- 5. Jobs & job history
DELETE FROM user_hidden_job_history;
DELETE FROM job_uploads;
DELETE FROM jobs;

-- 6. User locations & saved places
DELETE FROM saved_places;
DELETE FROM user_locations;
DELETE FROM user_saved_locations;
DELETE FROM user_contact_phones;

-- 7. User uploaded media & intents
DELETE FROM uploaded_image_assets;
DELETE FROM image_intents;

-- 8. Auth, sessions, challenges, devices & rate limits
DELETE FROM sessions;
DELETE FROM auth_events;
DELETE FROM phone_change_requests;
DELETE FROM otp_deliveries;
DELETE FROM otp_devices;
DELETE FROM otp_challenges;
DELETE FROM otp_cooldowns;
DELETE FROM rate_limits;
DELETE FROM provider_usage;

-- 9. Purge all user accounts
DELETE FROM users;

PRAGMA foreign_keys = ON;
