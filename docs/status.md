> Authentication revision: [Cloudflare + MSG91 setup](auth-setup.md) supersedes the older development-authentication, six-digit OTP, local database, and deployment-status statements below. The new code has not been tested or deployed. Legacy local integration tests are disabled.
# Delivery status

## Verified locally
- Strict TypeScript checks for domain, Worker and Expo application.
- 21 passing unit/integration tests across five files: authentication/session boundaries, OTP abuse limits, geographic edge cases, job/service journeys, two-party reviews, blocking, database capacity constraints, privacy and provider mocks. Development test sign-in rejects public deployment hostnames.
- Expo web production export. Browser preview loads the app, gets database localities and verifies development phone authentication.
- SQL migrations applied to the local Wrangler D1 instance; the real local Worker starts and answers API health.
- The loopback-only smoke script exercises real local Workers/D1 OTP, publishing retries, applications, two-way completion, reviews, service requests and logout; its explicit LOCAL QA fixtures remain in the local database.
- Job capacity and completion also move the parent job through FILLED and COMPLETED in the real local D1 smoke test. The migration was corrected for Wrangler's whitespace-sensitive CASE statement parser, then successfully applied.
- Worker packaging dry-run succeeded (no deployment); gzip bundle approximately 86 KiB at this checkpoint.

## Implemented, needs provider/device verification
- MSG91 send/verify adapter and configured approved template ID. Only mock calls are tested. Rotated staging auth key and a controlled real-phone delivery test are required.
- Cloudinary signed authorization, owner-bound upload intent, metadata verification, optimized URLs and photo-picker UI. Needs the restricted signed upload preset, rotated secrets and an end-to-end real image test. Portfolio/gallery UX is not implemented.
- Native Expo GPS, SecureStore, image picking and phone dialer need Android/iOS device tests. Expo web does not substitute for native verification.
- GitHub Actions and EAS configuration are present; no remote CI run, EAS build or store submission has occurred.

## Not implemented / release gates
- Native Google Maps and MapLibre/MapTiler renderers, geocoding and provider telemetry ingestion. Only provider-selection policy/interface/tests exist. Lists work without maps.
- Full filter set (role, pay, date, availability), custom calendar/time picker and service-problem chips; current UI supports category/radius and simple date/time choices.
- Persisted offline cache/drafts, session refresh/expiry UX, complete localization of remaining short labels, restored navigation intent after onboarding.
- Cursor pagination for large activity/review histories and keyset pagination for changing discovery data; current lists are bounded and discovery uses candidate offsets.
- Android push notification code and local migration are implemented; Firebase/EAS credentials, Cloudflare queues, remote migration/deployment, and physical-device delivery remain release gates. Reminder delivery, product analytics, reports moderation UI, suspension management, provider reconciliation and external alerting are not implemented. Minimal usage API is server-admin-only; no full operations dashboard.
- Retention/deletion jobs for OTP challenges, sessions, counters, upload intents and abandoned images; account deletion, privacy/consent policies, backup/restore drill and production WAF/rate rules.
- Production database/origin/secret provisioning, commercial fallback-map plan, external integration failure drills, abuse/load/accessibility/device E2E checks and independent security review.

No remote D1 migration or Worker deployment was performed. Existing local test records are fixtures, not real marketplace activity. Do not present this development implementation as production-ready.

## Migration maintenance
Wrangler applies committed SQL files in filename order. Triggers and integrity rules are intentionally explicit SQL. `0001_cloudy_ravenous.sql` is a no-op marker that reconciles Drizzle's generated snapshot with the reviewed custom migrations; it must not be replaced with duplicate generated DDL. Future schema changes should be generated, reviewed alongside the custom triggers, and tested on a fresh SQLite/D1 database and an existing migrated database before deployment.


## Provisioning checkpoint — 2026-09-07

Cloudflare created `bulao-production` (APAC), ID `4d2491e2-a3f9-4ff3-9978-828d1b24f1d1`. The existing `bulao-api-production` Worker now has a `DB` binding pointing to this ID; settings were read back successfully. No production database queries/test data or application migrations were used for this verification. `bulao-dev` was not modified.

The local authentication revision includes the confirmed MSG91 template adapter, four-digit UI, coordinated limits, D1 session migration, and queued audit handler. It is not deployed. Both Workers were found to have no secrets configured. Queue resources and the new Durable Object namespace still need provisioning when preparing the application deployment. The mobile public API setting now points to staging. User approval is required before any tests, typechecks, or UI checks; user will test UI manually. Any staging schema migration must also be explicitly cleared because the user requested that `bulao-dev` not be modified.

## Validation checkpoint — 2026-09-07

The authorized database-free validation is complete: 77 tests passed, 0 failed, three TypeScript checks passed, Worker bundle and Expo web export passed. Malformed provider response handling and final-attempt interruption lockout were fixed and regression-tested. See [validation report](auth-validation.md). No deployment, production changes, database calls, live credentials, or SMS were used in this validation turn. Secret configuration and approved staging provisioning/integration remain next.

## Discovery & Staging Checkpoint — 2026-12-16
- **Automated Verification**: `node scripts/check-migrations.mjs` (44/44 migrations), `pnpm typecheck` (`packages/domain`, `backend`, `mobile`), `node scripts/check-location-implementation.mjs`, and `pnpm --filter @bulao/backend test` (26 files / 242 tests) all pass.
- **Staging Deployment**: `bulao-api-staging` deployed (`https://bulao-api-staging.codecheck369.workers.dev`); D1 `bulao-dev` has `0000`–`0039_job_posting_v2.sql` applied and D1 Time Travel active.
- **Architecture Inventory**:
  - **Mobile (`mobile/app/`)**: 37 Expo Router screens across Auth/Startup, Seeker, Provider (including Job Posting V2), Service Provider/Customer, Location/Maps, Notifications, Profiles, and Settings/Safety.
  - **Backend (`backend/src/`)**: 72+ Hono endpoints across Auth, Users/Locations, Profiles, Jobs (V1+V2), Services & Marketplace, Interactions, Notifications/Push, Trust/Reviews, Images/Stories/Assets, and Admin/Health/Webhooks.
  - **Database (`backend/src/db/schema.ts`)**: 33 D1 tables across Identity/Auth, Core Marketplace, Job Posting V2, Service Marketplace, Notifications/Push, Locations/Cache, and Trust/Feedback.
  - **External Integrations**: Cloudflare Workers/D1/Queues (and dormant `AuthCoordinator` DO), MSG91 (OTP SMS + Widget + Webhook), Cloudinary (signed images), Expo Push API, OpenStreetMap Nominatim (proxied + 1,000ms atomic rolling limiter), CARTO Basemaps + Leaflet.
- **Next**: Feature-by-feature optimization program (starting with Step 2 upon user approval). Real-device Android/iOS E2E, live mobile network profiling, and external dashboard quota sign-off remain pending.

## Step 2A — Shared Mobile State & Account Isolation — 2026-12-16
- **Fixed**: Scoped `useJobsNotification` (`byUser` + `setActiveUser`) with no-op write guards; added `authEpochRef` + cold-start `useJobDraftStore.setActiveUser` in `AuthContext.tsx`; added stale-async guard in `useJobDraftStore.restoreSavedDraft`; unified store sync in `mobile/app/_layout.tsx`; replaced broad Zustand subscriptions in `mobile/app/jobs/[id].tsx` and `mobile/app/activity.tsx`.
- **English-Only Simplification**: Removed `useLanguageStore`, `SecureStore` language persistence, Telugu/Hindi string tables (`mobile/src/i18n/jobStrings.ts`), and the Settings language switcher (`mobile/app/settings.tsx`); mobile app now uses English (`"en"`) exclusively.
- **Step 2A Final Acceptance Verification**:
  - **Selector Reactivity**: Fixed `mobile/app/activity.tsx` to subscribe to `workerAdjustments` directly (`useJobsNotification((s) => s.workerAdjustments)`) so `getAdjustedWorkers` triggers re-renders on adjustment/account updates; verified `mobile/app/jobs/[id].tsx` uses `useJobDraftStore.getState()` only in imperative event handlers.
  - **ABA Async Race Protection**: Added monotonic `draftOperationEpoch` in `mobile/src/features/post-job/store/useJobDraftStore.ts` checked after every `await` in `setActiveUser` and `restoreSavedDraft` and incremented on `setSubcategory`/`setCustomText` edits.
  - **Auth Epoch Coverage**: Verified `authEpochRef` in `AuthContext.tsx`, token-match guard in `mobile/app/_layout.tsx`, and `token === getAuthToken?.()` 401 guard in `mobile/src/api/client.ts`.
  - **Persisted State Retention**: Added `version: 2` migration in `mobile/src/store/jobsNotification.ts` dropping unscoped legacy keys and capping retention (`MAX_JOBS_PER_USER = 100`, `MAX_PERSISTED_USERS = 5`).
- **Verified**: `pnpm typecheck`, `pnpm safeguards:check`, and `pnpm --filter @bulao/backend test` (27 files / 248 tests, including 6 tests in `backend/tests/mobile-state-isolation.unit.test.ts`).

## Step 2B — API Client & Network Request Optimization — 2026-12-16
- **Fixed / Optimized**:
  - `mobile/src/api/network.ts`: Forwarded external `AbortSignal` into `fetchWithTimeout`, separated `RequestTimeoutError` from `RequestAbortedError`, and ensured timer + listener cleanup in `finally`.
  - `mobile/src/api/client.ts`: Scoped GET deduplication keys by `base` URL, `token`, `path`, and custom headers; added identity-checked in-flight cleanup; added reference-counted consumer cancellation so one consumer aborting does not cancel other active consumers; centralized bounded GET retry policy (`DEFAULT_GET_RETRIES = 1`, `MAX_GET_RETRIES = 2`, honoring `Retry-After` headers and jittered backoff, zero retries for mutations/permanent errors/cancellations); added single-flight 401 logout guard (`lastHandledExpiredToken`); normalized `__DEV__` network diagnostics (stripping query values/IDs, tracking `actualAttempts`, `retriedRequests`, `cancelledRequests`, `timeoutRequests`, `currentInFlight`, `peakInFlight`).
  - `mobile/app/_layout.tsx`, `mobile/src/components/service/CreateServiceWizard.tsx`, `mobile/app/service-profile.tsx`: Removed duplicate/competing React Query `retry` overrides so `client.ts` is the single authoritative retry owner.
- **Verified**: `pnpm typecheck`, `pnpm safeguards:check`, and `pnpm --filter @bulao/backend test` (28 files / 258 tests, including 10 new behavioral tests in `backend/tests/api-client-networking.unit.test.ts`).
- **Step 2B Final Acceptance Verification**:
  - **End-to-End Cancellation**: Forwarded React Query `signal` through `jobApi.searchJobs`, `serviceApi` (`mine`, `detail`, `providerListings`, `search`), `getNotificationInbox`, `explore.tsx`, `find-work.tsx`, `jobs/[id].tsx`, and `requests/[id].tsx` down to `fetchWithTimeout`.
  - **Deduplication Compatibility**: Scoped `buildGetDedupeKey` by effective `timeoutMs`, `retries`, and lowercased/sorted non-empty headers; blocked sharing of already-aborted `InFlightEntry` instances.
  - **Retry-After & Budget**: Never retries prematurely before a valid server `Retry-After` deadline; requests exceeding `MAX_RETRY_DELAY_MS` (5,000 ms) immediately surface the `429`/`503` `ApiError`. Documented `timeoutMs` as per-attempt (default `20,000 ms`).
  - **Session Change During Backoff**: Cancelled pending GET retry backoff if `getAuthToken()` changes during `sleepWithSignal`, and reset `lastHandledExpiredToken` when auth token clears.
  - **Diagnostics Privacy & Retry Ownership**: Redacted phone numbers (`:phone`) and resource/prefixed IDs (`:id`) in `normalizeDiagnosticPath`, excluded deduped hits from `statusCategories`, and removed remaining screen-level `retry:` overrides in `jobs/[id].tsx` and `requests/[id].tsx`.
  - **Verified**: `pnpm typecheck`, `pnpm safeguards:check`, and `pnpm --filter @bulao/backend test` (28 files / 264 tests, including 16 tests in `backend/tests/api-client-networking.unit.test.ts`).

## Step 2C — React Query Caching & Invalidation Optimization — 2026-12-16
- **Fixed / Optimized**:
  - `mobile/src/api/queryConfig.ts`, `mobile/src/api/jobLifecycleCache.ts`, `mobile/src/api/serviceApi.ts`: Split the broad 42-key `invalidateMarketplaceQueries` into domain-scoped invalidators (`invalidateJobQueries`, `invalidateServiceDomainQueries`, `invalidateReviewQueries`) so job mutations no longer invalidate service/me caches and service mutations no longer invalidate job/me caches.
  - `mobile/src/api/queryConfig.ts`: Fixed `prefetchServiceSearch` key mismatch (`["service-search-raw", ...]` -> `queryKeys.serviceSearch(locKey, "")`) so `mobile/app/service-search.tsx` hits the prefetched cache.
  - `mobile/app/(tabs)/profile.tsx`: Added `stale: true` to `queryKeys.profiles(resolvedScopeId, role)` in `useFocusEffect` to eliminate unconditional refetching on every Profile tab focus.
  - `mobile/app/find-work.tsx`: Added `queryClient.cancelQueries({ queryKey: ["jobs-nearby", scopeId] })` before the optimistic `myApplication` patch in `handleApplyJob` so concurrent reads cannot clobber optimistic state.
- **Verified**: `pnpm typecheck`, `pnpm safeguards:check`, and `pnpm --filter @bulao/backend test` (28 files / 267 tests, including 8 tests in `backend/tests/query-caching.unit.test.ts`).
- **Step 2C Final Acceptance Verification**:
  - **Optimistic Update Sequencing**: `handleApplyJob` in `mobile/app/find-work.tsx` now `await`s `queryClient.cancelQueries({ queryKey: ["jobs-nearby", expectedScope] })` before patching, guards reconciliation and rollback against account switches (`activeUserId === expectedUserId`), and reconciles with the authoritative server response when returned.
  - **Service Search Prefetch Compatibility**: `prefetchServiceSearch` and `mobile/app/service-search.tsx` now share `queryKeys.serviceSearch(locKey, q, scopeId)`, raw `{ items }` cache shape (transformed via `select`), `CACHE_TIERS.feed`, and `scopeId` isolation between authenticated and public projections.
  - **Mutation-to-Query Dependency Map**:
    - *Job / application lifecycle* (`invalidateJobLifecycleQueries` -> `invalidateJobQueries`): `jobs-nearby`, `job`, `seeker-applications`, `my-applications`, `applications`, `provider-recent-jobs`, `provider-job-history`, `provider-stats`, `provider-completion-activity`, `seeker-completion-activity`, `activity`, `activity-interactions`, `interaction`, `interactions`, `connection`, `notifications`, `provider-notifications`, `seeker-notifications`, `profiles`, `profile`, `nearby`, `my-jobs`, `jobs`, `reviews`, `received-rating`.
    - *Service / service-request / offline payment lifecycle* (`invalidateServiceQueries` -> `invalidateServiceDomainQueries`): `my-services`, `myServices`, `db-services-search`, `service-detail`, `service-stats`, `service-provider-stats`, `service-dashboard-recent-split`, `service-activity-summary`, `service-recent`, `service-requests`, `service-requests-interactions`, `service-notifications`, `service-reviews`, `activity`, `activity-interactions`, `interaction`, `interactions`, `connection`, `notifications`, `profiles`, `profile`, `profile-services`, `nearby`, `reviews`, `received-rating`.
    - *Reviews & ratings* (`invalidateReviewQueries`, now also wired in `mobile/app/review.tsx`): `activity`, `received-rating`, `reviews`, `service-reviews`, `profiles`, `profile`, `service-detail`, `provider-stats`, `service-provider-stats`.
  - **Account-Safe Scoping**: `queryScopeId(userId, token)` hashes fallback tokens (`session:<hex>`) via FNV-1a so raw auth tokens never appear in React Query keys or metadata.
  - **Verified**: `pnpm typecheck`, `pnpm safeguards:check`, and `pnpm --filter @bulao/backend test` (28 files / 268 tests, including 9 tests in `backend/tests/query-caching.unit.test.ts`).
