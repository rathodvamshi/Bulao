# Location contract v3

## Location meanings

- Browsing location: exact confirmed coordinates for discovering jobs/services. Area, city and address are labels, not substitutes for coordinates.
- Work base: independently confirmed coordinates, travel radius (1–50 km) and nearby-job alert toggle. Settings → Work area & alerts edits this preference. Browsing another place never moves it.
- Service coverage: each listing retains its own coordinates and service radius.
- Posted job: retains its job coordinates when its owner's location changes.

Browsing/history metadata includes optional GPS accuracy, capture time in milliseconds, source, city and geocoder place ID. Search may return an area centre; it does not establish the person's physical location. Users can tap an exact map pin before confirming. Reverse geocoding supplies the label without replacing those coordinates. This flow does not collect background movement history.

## Confirmation and history

Search and map selections are previews. Done saves once. Work mode writes /users/me/work-area; browsing mode writes /users/me/location. Ownership comes from the session. Inputs are validated and writes are rate limited.

One D1 batch transaction updates history, current selection and recency, then evicts least-recently-used history beyond five. The chosen point is retained. The current row is separate from history. Mobile uses the server's returned list instead of appending locally.

History identity combines normalized address, coordinates rounded to five decimal places, user and current/history status. Repeated case/space variants at the same pin update one row. The same address at a different pin remains separate. Stored coordinates are not rounded for matching. This conservative identity is not universal real-world deduplication: GPS drift or different labels may produce separate pins. Avoid fuzzy merging of apartments or silently moving work bases.

Work-area responses are validated before use and rejected after account changes. Background query refreshes preserve unsaved radius/alert edits. Map-pin previews retain the clicked coordinates while the address is resolving, and editing a work base starts from that base rather than the browsing location.

Each new app process requires browsing confirmation; backgrounding does not reset it. Later changes are dismissible. Account switching clears account-bound state and pending save responses are rejected if ownership changes.

## Matching

The matcher uses shared domain distance/bounding-box functions, geographic filtering and stable pagination. It enforces each candidate's actual straight-line radius and keeps the best 25 unique users in bounded memory. Category relevance cannot override distance; invalid coordinates are skipped.

Explicit work preferences take precedence. Disabled alerts suppress fallback. Users without work preferences can qualify through available, unarchived service listings in the job category. Browsing history is never a work-location fallback. Blocks, suspensions and active push-device requirements remain enforced.

Nearby-job notifications use deterministic event IDs and an atomic 12-hour per-user/type cooldown. Other notification events retain their default behavior. Durable records feed the existing push pipeline. Candidate-processing logs do not claim guaranteed device delivery.

## Release order

The staging workflow requires manual migration approval and the staging environment's Cloudflare secret. After implementation preflight, type checking and backend checks:

1. Apply pending migrations. Migration 0037 adds metadata, work preferences and indexes without deleting addresses. It retains the old address identity index so the running v2 Worker can still write.
2. Deploy v3 with BUILD_REVISION set to the exact commit.
3. Run scripts/check-location-revision.mjs to verify the running revision/contract headers.
4. Run backend/postdeploy/location-pin-identity.sql to remove the old address-only index. This step first verifies the replacement index exists and is idempotent. Until it completes, readiness remains 503 and address deduplication retains the older behavior.
5. Run scripts/check-location-release.mjs to require contract v3 readiness, the expected revision and authentication on protected routes.

Release mobile only after backend readiness succeeds. If deployment fails before step 4, leave the compatibility index and retry. After step 4, do not roll back to v2: its conflict clause requires the removed index. Roll forward with a corrected v3-compatible Worker. Restoring the old index may require deliberate duplicate resolution; never do it automatically.

Review every pending migration, including the separate effects of 0034–0036. This change has not applied migration 0037, deployed a Worker or changed remote account data.

## Verification and limits

Static type checking and implementation preflight were performed. Matcher fixtures and disposable-account verification scripts were updated; runtime tests and device previews were not run. The authenticated runner replaces history and work preferences: use only a disposable staging account, entering OTP/token details privately.

Bounded ranking memory is not a load-tested claim of unlimited scale. Matching still runs in the existing job background task. Monitor duration and database reads; move matching to a resumable queue before execution limits are approached at higher volumes.

Existing geocoding still uses public Nominatim through mobile and the legacy backend search endpoint. A centrally configured production provider with caching, throttling and appropriate service capacity remains necessary before high-volume launch. Physical Android rendering also remains unverified.
