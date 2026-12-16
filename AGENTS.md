# Bulao Engineering & Production Safeguards

These rules are mandatory for all changes across `backend/`, `mobile/`, and `packages/domain/`. Automated enforcement runs via `pnpm safeguards:check` and CI (`.github/workflows/ci.yml`).

## 1. Secrets & Environment Isolation
- **Never commit secrets** (`MSG91_AUTH_KEY`, `MSG91_TOKEN_AUTH`, `CLOUDINARY_API_SECRET`, `AUTH_HASH_KEY`, `EXPO_PUSH_ACCESS_TOKEN`, `MSG91_WEBHOOK_SECRET`, or `secrets.json`) in `wrangler.toml`, `app.config.js`, `.env*`, or source files. Use `wrangler secret put <NAME> --env <staging|production>`.
- **Isolate environments strictly:** `eas.json` and `mobile/eas.json` `production` profiles must never point to `bulao-api-staging`. Staging and production D1 databases, queues, and third-party credentials must remain separate.
- **Never use `APP_ENV !== "production"`** to gate dev/mock behavior (that accidentally enables mocks in `staging`). Always require explicit `APP_ENV === "development"`.

## 2. Privacy & Authorization
- **Exact coordinates are private:** Public discovery (`/jobs`, `/jobs/provider/:ownerId/active`, `/profiles/:id`) must never return exact `latitude`/`longitude` unless the authenticated viewer is the owner or an accepted worker. Use `fetchPublicActiveJobsForProvider` and coarse `mapLatitude`/`mapLongitude` (0.1° rounding).
- **Phone numbers stay locked** until an interaction is `ACCEPTED`, `IN_PROGRESS`, or `COMPLETED` and both users are unblocked and unsuspended.
- **All state mutations require `requireAuth` and rate limiting.** Catalog mutation endpoints (`POST /categories`, `POST /roles`) require `ADMIN_USER_IDS` authorization.

## 3. Database & Concurrency Integrity
- **Use D1 atomic conditional updates and triggers** for seat capacity (`JOB_CAPACITY`, `JOB_UNAVAILABLE`), completion confirmations, and duplicate prevention. Never check-then-act in JS without an atomic SQL predicate.
- **Avoid N+1 queries:** Batch child lookups (`IN (...)`) for list endpoints (`/jobs/provider/recent`, `/jobs/provider/history`).
- **Bound table growth:** Every `rate_limits` and cache insert must set `expires_at`, cleaned up by the `scheduled()` Worker cron.
- **Never reorder or mutate applied migrations** (`0000`–`0038`); add new additive migrations forward.

## 4. Maps, Geocoding & Mobile Performance
- **Never call Nominatim directly from `mobile/`.** Route all forward/reverse geocoding through authenticated backend endpoints (`/api/v1/search`, `/api/v1/reverse-geocode`) with rate limits, edge cache, and D1 `geo_cache`.
- **Map tiles & WebView safety:** Never point `UniversalMap` at raw `tile.openstreetmap.org` as primary or hide tile attribution. Keep `mixedContentMode="never"` and restrict `originWhitelist`.
- **Low-end Android performance:** Never call React `setState` inside `onScroll` at 60fps; drive header/scroll opacity with `Animated.Value`. Keep idle session checks ≥ 10 minutes (`600_000` ms) and rely on `AppState` foreground resume + `401` handling.
- **Crash & error visibility:** Fatal startup/JS errors must route through `reportCrash` in `mobile/src/utils/telemetry.ts` with PII scrubbing.

## 5. Query Consolidation, State Isolation & Operations
- **Consolidate D1 aggregations:** Prefer single-pass `SUM(CASE WHEN ...)` queries and `Promise.all` over sequential `.first()` calls (e.g., `/jobs/provider/stats`).
- **Bound ephemeral tables:** `scheduled()` must clean expired `sessions`, `rate_limits`, `otp_challenges`, `geo_cache`, `image_intents`, `job_idempotency`, and `job_notification_outbox` in bounded batches.
- **React Query & account isolation:** Centralize query keys and invalidation in `mobile/src/api/queryConfig.ts`; cancel and clear `QueryClient` on both user switch and logout (`mobile/app/_layout.tsx`).
- **Dormant DO & recovery:** `AuthCoordinator` is retained solely for Cloudflare Durable Object migration compatibility (unused at runtime). Worker rollback (`wrangler rollback`) does not reverse D1 migrations; use D1 Time Travel for database recovery.

## 6. Product Development Workflow & Release Guardrails
- **One authoritative implementation:** Reuse existing UI components, APIs, hooks, services, and `@bulao/domain` schemas; never introduce duplicate pipelines.
- **Complete feature bar & verification:** Every feature must cover backend authorization, DB integrity, validation, error/loading/empty/offline states, and automated tests. Run `node scripts/check-migrations.mjs`, `pnpm typecheck`, and `pnpm --filter @bulao/backend test` after every feature.
- **Authoritative docs:** Track feature status in `docs/status.md`, external providers/quotas in `docs/costs.md` / `docs/providers.md`, and DB provisioning in `backend/migrations/README.md`.
- **Approval gates:** Do not run unapproved APK/EAS builds, production deployments, or paid service activations.
