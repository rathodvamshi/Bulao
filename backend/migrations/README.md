# Bulao D1 Database Provisioning & Migration Guide

## 1. Authoritative Migration Verification (CI & Local)
Run the deterministic migration check against a disposable SQLite database:
```bash
node scripts/check-migrations.mjs
```
This verifies all forward migrations (`0000`–`0044`, 49 files total) apply cleanly and confirms all Job Posting V2 tables, columns, indexes, and seeded categories exist.

## 2. Historical Baseline Note (`0000`–`0026` → `0027`)
In staging D1, `interactions` received 5 lifecycle columns (`cancelled_by`, `cancellation_reason`, `cancelled_at`, `accepted_at`, `rejected_at`) prior to `0027_permanent_job_history_and_snapshots.sql`.
- **Never mutate or reorder applied migrations (`0000`–`0038`)**.
- When provisioning a **brand-new empty D1 database**, check `wrangler d1 migrations list DB --remote --env <env>` first; if `0027` has not been applied and `interactions` lacks those 5 columns, apply [baseline_pre_0027.sql](file:///c:/Users/vamsh/OneDrive/Documents/ChatGPT/New%20project/backend/scripts/baseline_pre_0027.sql) before running `0027`–`0039`.

## 3. Existing Staging / Production Upgrades
1. Inspect pending migrations:
   ```bash
   npx wrangler d1 migrations list DB --remote --env staging
   ```
2. Apply pending forward migrations (e.g., `0039_job_posting_v2.sql`):
   ```bash
   pnpm --filter @bulao/backend db:migrate
   ```
   (`db:migrate` explicitly targets `wrangler d1 migrations apply DB --remote --env staging`.)
3. For production (only with explicit approval):
   ```bash
   npx wrangler d1 migrations apply DB --remote --env production
   ```

## 4. Disaster Recovery & Rollback
- **Worker rollback** (`wrangler rollback --env <staging|production>`) reverts Worker code only; it **does not** reverse D1 schema migrations.
- **Database recovery**: Use Cloudflare D1 Time Travel (`npx wrangler d1 time-travel restore DB --env <staging|production> --timestamp=<ISO8601>`) to restore data to a point before a bad write. Note that writes occurring after the restore timestamp will be lost.
