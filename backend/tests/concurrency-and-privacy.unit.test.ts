import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import worker, { app } from "../src/app";
import { hash } from "../src/modules/auth/session";

function createSqliteD1Adapter(sqlite: DatabaseSync) {
  const wrap = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...b: unknown[]) {
        args = b;
        return stmt;
      },
      async first<T = unknown>() {
        const row = sqlite.prepare(sql).get(...(args as any[]));
        return (row ?? null) as T | null;
      },
      async all<T = unknown>() {
        const results = sqlite.prepare(sql).all(...(args as any[]));
        return { results: results as T[], success: true };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...(args as any[]));
        return { success: true, meta: { changes: Number(info.changes ?? 0) } };
      },
    };
    return stmt;
  };
  return {
    prepare: (sql: string) => wrap(sql),
    async batch(stmts: Array<{ all: () => Promise<unknown> }>) {
      const out = [];
      for (const s of stmts) out.push(await s.all());
      return out;
    },
  } as unknown as D1Database;
}

function setupSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL DEFAULT '',
      suspended INTEGER NOT NULL DEFAULT 0,
      photo_url TEXT,
      created_at INTEGER NOT NULL,
      phone_verified INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE sessions (
      hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL,
      created_at INTEGER,
      revoked_at INTEGER
    );
    CREATE TABLE categories (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL);
    CREATE TABLE roles (id TEXT PRIMARY KEY, category_id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '👤');
    CREATE TABLE jobs (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, category_id TEXT NOT NULL, role_id TEXT NOT NULL,
      area TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, starts_at INTEGER NOT NULL,
      ends_at INTEGER, duration TEXT NOT NULL DEFAULT 'one', workers INTEGER NOT NULL,
      pay_paise INTEGER NOT NULL, pay_unit TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PUBLISHED', created_at INTEGER NOT NULL
    );
    CREATE TABLE interactions (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, job_id TEXT, service_id TEXT,
      owner_id TEXT NOT NULL, worker_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
      owner_confirmed_at INTEGER, worker_confirmed_at INTEGER,
      completion_rejected_at INTEGER, completion_rejected_by TEXT, completion_rejection_reason TEXT,
      cancelled_by TEXT, cancellation_reason TEXT, cancelled_at INTEGER,
      accepted_at INTEGER, rejected_at INTEGER, assignment_key TEXT, created_at INTEGER NOT NULL
    );
    CREATE TABLE blocks (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, target_id TEXT NOT NULL);
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL,
      message TEXT NOT NULL, data TEXT, read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE notification_push_outbox (
      notification_id TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL, expanded_at INTEGER
    );
    CREATE TABLE rate_limits (key TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, expires_at INTEGER, PRIMARY KEY (key, bucket));
    CREATE TABLE otp_challenges (id TEXT PRIMARY KEY, phone TEXT NOT NULL, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE otp_deliveries (id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE otp_cooldowns (phone_hash TEXT PRIMARY KEY, sent_at INTEGER NOT NULL);
    CREATE TABLE geo_cache (cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE image_intents (asset_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE job_idempotency (owner_id TEXT NOT NULL, submission_key TEXT NOT NULL, payload_hash TEXT NOT NULL, job_id TEXT NOT NULL, response_json TEXT NOT NULL, status_code INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (owner_id, submission_key));
    CREATE TABLE job_notification_outbox (id TEXT PRIMARY KEY, job_id TEXT NOT NULL, event_type TEXT NOT NULL, recipient_user_id TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, processed_at INTEGER, expires_at INTEGER NOT NULL);

    CREATE TRIGGER interaction_transition BEFORE UPDATE ON interactions BEGIN
      SELECT CASE WHEN NEW.owner_id!=OLD.owner_id OR NEW.worker_id!=OLD.worker_id OR NEW.kind!=OLD.kind OR NEW.job_id IS NOT OLD.job_id OR NEW.service_id IS NOT OLD.service_id THEN RAISE(ABORT,'IMMUTABLE_PARTICIPANTS') END;
      SELECT CASE WHEN OLD.status != NEW.status AND NOT (
        (OLD.status='PENDING' AND NEW.status IN ('ACCEPTED','REJECTED','WITHDRAWN','CANCELLED','CANCELLED_BY_SEEKER','CANCELLED_BY_PROVIDER')) OR
        (OLD.status='REJECTED' AND NEW.status='ACCEPTED') OR
        (OLD.status='ACCEPTED' AND NEW.status IN ('IN_PROGRESS','CANCELLED','CANCELLED_BY_SEEKER','CANCELLED_BY_PROVIDER')) OR
        (OLD.status='IN_PROGRESS' AND NEW.status IN ('IN_PROGRESS','COMPLETED','CANCELLED','CANCELLED_BY_SEEKER','CANCELLED_BY_PROVIDER'))
      ) THEN RAISE(ABORT,'INVALID_TRANSITION') END;
      SELECT CASE WHEN NEW.status='COMPLETED' AND (NEW.owner_confirmed_at IS NULL OR NEW.worker_confirmed_at IS NULL OR NEW.completion_rejected_at IS NOT NULL) THEN RAISE(ABORT,'COMPLETION_REQUIRED') END;
      SELECT CASE WHEN NEW.status='ACCEPTED' AND OLD.status!='ACCEPTED' AND NEW.kind='job' AND NOT EXISTS(
        SELECT 1 FROM jobs WHERE id=NEW.job_id AND status='PUBLISHED'
      ) THEN RAISE(ABORT,'JOB_UNAVAILABLE') END;
      SELECT CASE WHEN NEW.status='ACCEPTED' AND OLD.status!='ACCEPTED' AND NEW.kind='job' AND (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.job_id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) >= (SELECT workers FROM jobs WHERE id=NEW.job_id) THEN RAISE(ABORT,'JOB_CAPACITY') END;
    END;
  `);
}

describe("D1 concurrency, state transitions, and session retention", () => {
  let sqlite: DatabaseSync;
  let env: any;
  const nowSec = Math.floor(Date.now() / 1000);

  beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sqlite = new DatabaseSync(":memory:");
    setupSchema(sqlite);

    sqlite.prepare("INSERT INTO users (id, phone, name, area, phone_verified, created_at) VALUES (?, ?, ?, ?, 1, ?)").run("owner-1", "9876543210", "Owner", "Madhapur", nowSec);
    sqlite.prepare("INSERT INTO users (id, phone, name, area, phone_verified, created_at) VALUES (?, ?, ?, ?, 1, ?)").run("worker-1", "9876543211", "Worker 1", "Madhapur", nowSec);
    sqlite.prepare("INSERT INTO users (id, phone, name, area, phone_verified, created_at) VALUES (?, ?, ?, ?, 1, ?)").run("worker-2", "9876543212", "Worker 2", "Madhapur", nowSec);
    sqlite.prepare("INSERT INTO sessions (hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(await hash("owner-tok"), "owner-1", nowSec + 3600, nowSec);
    sqlite.prepare("INSERT INTO sessions (hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(await hash("worker1-tok"), "worker-1", nowSec + 3600, nowSec);
    sqlite.prepare("INSERT INTO sessions (hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(await hash("expired-tok"), "owner-1", nowSec - 60, nowSec - 3600);
    sqlite.prepare("INSERT INTO categories (id, kind, name, icon) VALUES ('tuition', 'job', 'Tuition', '📚')").run();
    sqlite.prepare("INSERT INTO roles (id, category_id, name, icon) VALUES ('school-tuition', 'tuition', 'School tuition', '📖')").run();
    sqlite.prepare("INSERT INTO jobs (id, owner_id, category_id, role_id, area, latitude, longitude, starts_at, duration, workers, pay_paise, pay_unit, status, created_at) VALUES ('job-1', 'owner-1', 'tuition', 'school-tuition', 'Madhapur', 17.44, 78.39, ?, 'ongoing', 1, 50000, 'month', 'PUBLISHED', ?)").run(nowSec, nowSec);
    sqlite.prepare("INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, created_at) VALUES ('int-1', 'job', 'job-1', 'owner-1', 'worker-1', 'PENDING', ?)").run(nowSec);
    sqlite.prepare("INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, created_at) VALUES ('int-2', 'job', 'job-1', 'owner-1', 'worker-2', 'PENDING', ?)").run(nowSec);

    env = {
      DB: createSqliteD1Adapter(sqlite),
      APP_ENV: "production",
      ALLOWED_ORIGIN: "https://bulao.in",
    };
  });

  it("enforces exclusive job capacity (JOB_CAPACITY -> 409 JOB_FULL) on simultaneous accept", async () => {
    const dummyCtx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
    const [r1, r2] = await Promise.all([
      app.request("https://example.test/api/v1/interactions/int-1/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer owner-tok" },
        body: JSON.stringify({ action: "accept" }),
      }, env, dummyCtx),
      app.request("https://example.test/api/v1/interactions/int-2/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer owner-tok" },
        body: JSON.stringify({ action: "accept" }),
      }, env, dummyCtx),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const acceptedCount = sqlite.prepare("SELECT COUNT(*) AS c FROM interactions WHERE job_id='job-1' AND status='ACCEPTED'").get() as { c: number };
    expect(acceptedCount.c).toBe(1);
  });

  it("prevents invalid state transitions on concurrent accept and withdraw, and keeps duplicate confirm idempotent", async () => {
    const dummyCtx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
    const [acceptRes, withdrawRes] = await Promise.all([
      app.request("https://example.test/api/v1/interactions/int-1/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer owner-tok" },
        body: JSON.stringify({ action: "accept" }),
      }, env, dummyCtx),
      app.request("https://example.test/api/v1/interactions/int-1/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer worker1-tok" },
        body: JSON.stringify({ action: "withdraw" }),
      }, env, dummyCtx),
    ]);
    expect([acceptRes.status, withdrawRes.status].sort()).toEqual([200, 409]);

    // Ensure int-1 is ACCEPTED then test duplicate confirm idempotency
    if (acceptRes.status !== 200) return;
    const c1 = await app.request("https://example.test/api/v1/interactions/int-1/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner-tok" },
      body: JSON.stringify({ action: "confirm" }),
    }, env, dummyCtx);
    expect(c1.status).toBe(200);
    const c2 = await app.request("https://example.test/api/v1/interactions/int-1/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner-tok" },
      body: JSON.stringify({ action: "confirm" }),
    }, env, dummyCtx);
    expect(c2.status).toBe(200);
    expect(((await c2.json()) as any).data.alreadyConfirmed).toBe(true);
  });

  it("blocks accept when users are blocked and cleans expired sessions in scheduled()", async () => {
    sqlite.prepare("INSERT INTO blocks (id, user_id, target_id) VALUES ('b1', 'owner-1', 'worker-1')").run();
    const blockedRes = await app.request("https://example.test/api/v1/interactions/int-1/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner-tok" },
      body: JSON.stringify({ action: "accept" }),
    }, env);
    expect(blockedRes.status).toBe(403);

    const pendingTasks: Promise<unknown>[] = [];
    worker.scheduled({} as ScheduledController, env, {
      waitUntil: (p: Promise<unknown>) => { pendingTasks.push(p); },
      passThroughOnException: () => {},
    } as unknown as ExecutionContext);
    await Promise.all(pendingTasks);

    const remainingSessions = sqlite.prepare("SELECT COUNT(*) AS c FROM sessions").get() as { c: number };
    expect(remainingSessions.c).toBe(2);
  });
});
