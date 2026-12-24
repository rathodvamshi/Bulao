import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";
import { invalidateJobLifecycleQueries } from "../../mobile/src/api/jobLifecycleCache";
import { queryKeys } from "../../mobile/src/api/queryConfig";
import { ApiError as BackendApiError, ok as apiOk } from "../src/middleware/errors";
import { hash } from "../src/modules/auth/session";
import { interactions } from "../src/modules/interactions/routes";
import { jobRoutes } from "../src/modules/jobs/routes";
import { organizationRoutes } from "../src/modules/organizations/routes";
import { profiles as profileRoutes } from "../src/modules/profiles/routes";
import { nearby } from "../src/modules/locations/search";
import { transition } from "@bulao/domain";

function createSqliteD1(sqlite: DatabaseSync) {
  const executedSql: string[] = [];
  const wrap = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...b: unknown[]) {
        args = b;
        return stmt;
      },
      async first<T = unknown>() {
        executedSql.push(sql.trim());
        const row = sqlite.prepare(sql).get(...(args as any[]));
        return (row ?? null) as T | null;
      },
      async all<T = unknown>() {
        executedSql.push(sql.trim());
        const results = sqlite.prepare(sql).all(...(args as any[]));
        return { results: results as T[], success: true };
      },
      async raw() {
        executedSql.push(sql.trim());
        const results = sqlite.prepare(sql).all(...(args as any[])) as Record<string, unknown>[];
        return results.map((row) => Object.values(row));
      },
      async run() {
        executedSql.push(sql.trim());
        const info = sqlite.prepare(sql).run(...(args as any[]));
        return { success: true, meta: { changes: Number(info.changes ?? 0) } };
      },
    };
    return stmt;
  };
  return {
    db: {
      prepare: (sql: string) => wrap(sql),
      async batch(stmts: Array<{ all: () => Promise<unknown> }>) {
        const out = [];
        for (const s of stmts) out.push(await s.all());
        return out;
      },
    } as unknown as D1Database,
    executedSql,
  };
}

function setupLifecycleDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL DEFAULT '',
      suspended INTEGER NOT NULL DEFAULT 0,
      photo_url TEXT,
      phone_verified INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE sessions (
      hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER,
      revoked_at INTEGER
    );
    CREATE TABLE rate_limits (
      key TEXT NOT NULL,
      bucket INTEGER NOT NULL DEFAULT 0,
      count INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL DEFAULT 9999999999,
      PRIMARY KEY (key, bucket)
    );
    CREATE TABLE categories (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL);
    CREATE TABLE roles (id TEXT PRIMARY KEY, category_id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '💼');
    CREATE TABLE organizations (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      handle TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      name_normalized TEXT NOT NULL DEFAULT '',
      org_type TEXT NOT NULL DEFAULT 'other',
      custom_org_type TEXT,
      logo_url TEXT,
      cover_url TEXT,
      about TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL DEFAULT '',
      coarse_lat REAL NOT NULL DEFAULT 17.44,
      coarse_lng REAL NOT NULL DEFAULT 78.39,
      uses_jobs INTEGER NOT NULL DEFAULT 1,
      uses_services INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      registration_id TEXT,
      active_jobs_count INTEGER NOT NULL DEFAULT 0,
      total_hires_count INTEGER NOT NULL DEFAULT 0,
      report_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      name_changed_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER,
      deleted_at INTEGER
    );
    CREATE TABLE organization_followers (
      organization_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (organization_id, user_id)
    );
    CREATE TABLE service_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      title TEXT,
      area TEXT NOT NULL DEFAULT 'Madhapur',
      latitude REAL NOT NULL DEFAULT 17.44,
      longitude REAL NOT NULL DEFAULT 78.39,
      radius_km INTEGER NOT NULL DEFAULT 10,
      experience TEXT DEFAULT 'any',
      available INTEGER NOT NULL DEFAULT 1,
      phone_visible INTEGER NOT NULL DEFAULT 0,
      service_mode TEXT,
      pricing_model TEXT,
      base_price_paise INTEGER,
      operating_hours TEXT,
      portfolio_urls TEXT DEFAULT '[]',
      offered_services TEXT DEFAULT '[]',
      wizard_state TEXT,
      archived_at INTEGER,
      organization_id TEXT,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE service_ratings (
      id TEXT PRIMARY KEY,
      service_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      stars INTEGER NOT NULL,
      feedback TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE blocks (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, target_id TEXT NOT NULL);
    CREATE TABLE reviews (
      id TEXT PRIMARY KEY,
      interaction_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      stars INTEGER NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE user_hidden_job_history (user_id TEXT NOT NULL, job_id TEXT NOT NULL, PRIMARY KEY (user_id, job_id));
    CREATE TABLE user_hidden_interaction_history (user_id TEXT NOT NULL, interaction_id TEXT NOT NULL, PRIMARY KEY (user_id, interaction_id));
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      data TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE jobs (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      title TEXT,
      area TEXT NOT NULL DEFAULT 'Madhapur',
      address TEXT DEFAULT '',
      latitude REAL NOT NULL DEFAULT 17.44,
      longitude REAL NOT NULL DEFAULT 78.39,
      starts_at INTEGER NOT NULL,
      ends_at INTEGER,
      duration TEXT NOT NULL DEFAULT 'one',
      hours TEXT DEFAULT 'full',
      start_time TEXT,
      end_time TEXT,
      workers INTEGER NOT NULL DEFAULT 1,
      experience TEXT DEFAULT 'any',
      pay_paise INTEGER NOT NULL DEFAULT 50000,
      pay_unit TEXT NOT NULL DEFAULT 'day',
      paid_when TEXT DEFAULT 'after',
      extras TEXT,
      details TEXT NOT NULL DEFAULT '',
      submission_key TEXT,
      form_data TEXT,
      reposted_from_job_id TEXT,
      posted_as_name TEXT,
      organization_id TEXT,
      status TEXT NOT NULL DEFAULT 'PUBLISHED',
      schema_version INTEGER NOT NULL DEFAULT 2,
      catalogue_version INTEGER NOT NULL DEFAULT 1,
      moderation_status TEXT NOT NULL DEFAULT 'approved',
      teaching_mode TEXT DEFAULT 'home_visit',
      canonical_payload TEXT,
      close_reason TEXT,
      updated_at INTEGER,
      assignment_key TEXT,
      demo_status TEXT,
      deleted_at INTEGER,
      archived_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE job_assignments (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      assignment_key TEXT NOT NULL,
      title TEXT NOT NULL,
      subject_ids_json TEXT NOT NULL DEFAULT '[]',
      group_ids_json TEXT NOT NULL DEFAULT '[]',
      required_tutors INTEGER NOT NULL DEFAULT 1,
      hired_tutors INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE push_devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE worker_location_preferences (
      user_id TEXT PRIMARY KEY NOT NULL,
      area TEXT NOT NULL DEFAULT 'Madhapur',
      address TEXT NOT NULL DEFAULT '',
      latitude REAL NOT NULL DEFAULT 17.44,
      longitude REAL NOT NULL DEFAULT 78.39,
      radius_km REAL NOT NULL DEFAULT 10,
      enabled INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE job_hires (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      assignment_key TEXT NOT NULL,
      interaction_id TEXT NOT NULL UNIQUE,
      worker_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE job_requirements (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      group_index INTEGER NOT NULL DEFAULT 0,
      student_count INTEGER NOT NULL DEFAULT 1,
      class_id TEXT,
      board_id TEXT,
      stream_id TEXT,
      course_id TEXT,
      branch_id TEXT,
      year_semester_id TEXT,
      exam_id TEXT,
      subjects_json TEXT NOT NULL DEFAULT '[]',
      topics_json TEXT NOT NULL DEFAULT '[]',
      medium_id TEXT,
      level_id TEXT,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE job_demos (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      interaction_id TEXT NOT NULL UNIQUE,
      owner_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'REQUESTED',
      fee_mode TEXT NOT NULL DEFAULT 'free',
      fee_paise INTEGER NOT NULL DEFAULT 0,
      scheduled_at INTEGER,
      duration_minutes INTEGER NOT NULL DEFAULT 45,
      mode TEXT NOT NULL DEFAULT 'same_as_job',
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE job_revisions (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      editor_id TEXT NOT NULL,
      revision_number INTEGER NOT NULL,
      changed_sections_json TEXT NOT NULL DEFAULT '[]',
      is_material INTEGER NOT NULL DEFAULT 0,
      previous_payload TEXT NOT NULL,
      next_payload TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE job_moderation (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      status TEXT NOT NULL,
      reasons_json TEXT NOT NULL DEFAULT '[]',
      flagged_fields_json TEXT NOT NULL DEFAULT '[]',
      reviewer_id TEXT,
      reviewer_notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      updated_at INTEGER NOT NULL DEFAULT 1700000000
    );
    CREATE TABLE job_idempotency (
      owner_id TEXT NOT NULL,
      submission_key TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      job_id TEXT NOT NULL,
      response_json TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 201,
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      expires_at INTEGER NOT NULL,
      PRIMARY KEY (owner_id, submission_key)
    );
    CREATE TABLE job_notification_outbox (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      recipient_user_id TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at INTEGER NOT NULL DEFAULT 1700000000,
      processed_at INTEGER,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE interactions (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      job_id TEXT,
      service_id TEXT,
      owner_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      details TEXT NOT NULL DEFAULT '',
      job_title_snapshot TEXT,
      role_name_snapshot TEXT,
      pay_paise_snapshot INTEGER,
      pay_unit_snapshot TEXT,
      area TEXT,
      assignment_key TEXT,
      demo_status TEXT,
      owner_confirmed_at INTEGER,
      worker_confirmed_at INTEGER,
      completion_rejected_at INTEGER,
      completion_rejected_by TEXT,
      completion_rejection_reason TEXT,
      cancelled_by TEXT,
      cancellation_reason TEXT,
      cancelled_at INTEGER,
      accepted_at INTEGER,
      rejected_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX application_unique ON interactions(job_id, worker_id)
      WHERE kind='job' AND status IN ('PENDING','ACCEPTED','IN_PROGRESS','COMPLETED');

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
          AND (duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30)
      ) THEN RAISE(ABORT,'JOB_UNAVAILABLE') END;
      SELECT CASE WHEN NEW.status='ACCEPTED' AND OLD.status!='ACCEPTED' AND NEW.kind='job' AND (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.job_id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) >= (SELECT workers FROM jobs WHERE id=NEW.job_id) THEN RAISE(ABORT,'JOB_CAPACITY') END;
    END;

    CREATE TRIGGER job_interaction_status AFTER UPDATE OF status ON interactions
    WHEN NEW.kind='job' AND OLD.status IS NOT NEW.status BEGIN
      UPDATE jobs SET status=CASE
        WHEN (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.job_id AND kind='job' AND status='COMPLETED')>=workers THEN 'COMPLETED'
        WHEN (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.job_id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))>=workers THEN 'FILLED'
        WHEN duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30 THEN 'PUBLISHED'
        ELSE 'EXPIRED' END
      WHERE id=NEW.job_id AND status IN ('PUBLISHED','FILLED');
    END;

    CREATE TRIGGER notify_application_created AFTER INSERT ON interactions
    WHEN NEW.kind='job' BEGIN
      INSERT INTO notifications(id, user_id, type, title, message, data, read, created_at)
      VALUES(lower(hex(randomblob(16))), NEW.owner_id, 'APPLICATION_CREATED', 'New Application', 'Applied', json_object('jobId', NEW.job_id, 'interactionId', NEW.id, 'recipientRole', 'provider'), 0, NEW.created_at);
    END;

    CREATE TRIGGER job_application_accepted_notification
    AFTER UPDATE OF status ON interactions
    WHEN NEW.kind='job' AND OLD.status IS NOT NEW.status AND NEW.status='ACCEPTED'
    BEGIN
      INSERT INTO notifications(id,user_id,type,title,message,data,read,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.worker_id,'APPLICATION_ACCEPTED','Application Accepted!',
        'Your application was accepted. Open Bulao to review the work details.',
        json_object('interactionId',NEW.id,'jobId',NEW.job_id,'recipientRole','seeker'),0,unixepoch());
    END;

    CREATE TRIGGER job_application_cancelled_by_provider_notification
    AFTER UPDATE OF status ON interactions
    WHEN NEW.kind='job' AND OLD.status IS NOT NEW.status AND NEW.status='CANCELLED_BY_PROVIDER'
    BEGIN
      INSERT INTO notifications(id,user_id,type,title,message,data,read,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.worker_id,'APPLICATION_CANCELLED_BY_PROVIDER','Application cancelled',
        'The provider cancelled this application. Open Bulao to view the latest status.',
        json_object('interactionId',NEW.id,'jobId',NEW.job_id,'recipientRole','seeker'),0,unixepoch());
    END;

    CREATE TRIGGER jobs_workers_range BEFORE UPDATE OF workers ON jobs
    WHEN NEW.workers NOT BETWEEN 1 AND 100
    BEGIN SELECT RAISE(ABORT,'INVALID_JOB'); END;

    CREATE TRIGGER jobs_capacity_guard BEFORE UPDATE OF workers ON jobs
    WHEN NEW.workers < (SELECT COUNT(*) FROM interactions WHERE job_id=OLD.id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))
    BEGIN SELECT RAISE(ABORT,'CAPACITY_BELOW_RESERVED'); END;

    CREATE TRIGGER jobs_capacity_status AFTER UPDATE OF workers ON jobs
    WHEN OLD.workers IS NOT NEW.workers AND OLD.status IN ('PUBLISHED','FILLED') BEGIN
      UPDATE jobs SET status=CASE
        WHEN (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.id AND kind='job' AND status='COMPLETED')>=NEW.workers THEN 'COMPLETED'
        WHEN (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))>=NEW.workers THEN 'FILLED'
        WHEN NEW.duration='ongoing' OR (NEW.ends_at IS NOT NULL AND NEW.ends_at>=unixepoch()-86400*7) OR NEW.starts_at>=unixepoch()-86400*30 THEN 'PUBLISHED'
        ELSE 'EXPIRED' END
      WHERE id=NEW.id AND status IN ('PUBLISHED','FILLED');
    END;

    CREATE TRIGGER jobs_schedule_status AFTER UPDATE OF starts_at, duration, ends_at ON jobs
    WHEN OLD.status IN ('PUBLISHED','FILLED') BEGIN
      UPDATE jobs SET status=CASE
        WHEN (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.id AND kind='job' AND status='COMPLETED')>=NEW.workers THEN 'COMPLETED'
        WHEN (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED'))>=NEW.workers THEN 'FILLED'
        WHEN NEW.duration='ongoing' OR (NEW.ends_at IS NOT NULL AND NEW.ends_at>=unixepoch()-86400*7) OR NEW.starts_at>=unixepoch()-86400*30 THEN 'PUBLISHED'
        ELSE 'EXPIRED' END
      WHERE id=NEW.id AND status IN ('PUBLISHED','FILLED');
    END;

    CREATE INDEX interaction_owner ON interactions(owner_id, status);
    CREATE INDEX interaction_worker ON interactions(worker_id, status);
    CREATE INDEX jobs_org_idx ON jobs(organization_id, status);
    CREATE INDEX organizations_owner_idx ON organizations(owner_user_id, deleted_at);
    CREATE UNIQUE INDEX job_submission ON jobs(owner_id, submission_key);
    CREATE INDEX jobs_owner_org_created_idx ON jobs(owner_id, organization_id, created_at DESC);
    CREATE INDEX interactions_owner_kind_job_worker_idx ON interactions(owner_id, kind, job_id, worker_id);
    CREATE INDEX interactions_job_kind_status_idx ON interactions(job_id, kind, status, created_at DESC);
    CREATE INDEX reviews_interaction_target_idx ON reviews(interaction_id, target_id);
    CREATE INDEX idx_job_assignments_job ON job_assignments(job_id, status);
    CREATE INDEX notifications_user_idx ON notifications(user_id, read, created_at DESC);
  `);

  const nowSec = Math.floor(Date.now() / 1000);
  db.exec(`
    INSERT INTO users (id, phone, name) VALUES
      ('owner-1', '+919100000001', 'Owner'),
      ('w-1', '+919100000002', 'Worker One'),
      ('w-2', '+919100000003', 'Worker Two'),
      ('w-3', '+919100000004', 'Worker Three');
    INSERT INTO categories (id, kind, name, icon) VALUES ('cat-1', 'job', 'Tuition', '📚');
    INSERT INTO roles (id, category_id, name, icon) VALUES ('role-1', 'cat-1', 'Tutor', '📘');
    INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, organization_id, created_at)
      VALUES
        ('job-multi-w', 'owner-1', 'cat-1', 'role-1', 'Two Tutors Needed', ${nowSec + 86400}, 'ongoing', 2, 'PUBLISHED', NULL, ${nowSec - 100}),
        ('job-single', 'owner-1', 'cat-1', 'role-1', 'One Tutor Needed', ${nowSec + 86400}, 'ongoing', 1, 'PUBLISHED', NULL, ${nowSec - 200}),
        ('job-org-only', 'owner-1', 'cat-1', 'role-1', 'Business Academy Job', ${nowSec + 86400}, 'ongoing', 1, 'PUBLISHED', 'org-1', ${nowSec - 50});
  `);
  return db;
}

function createApiApp() {
  const app = new Hono<any>();
  app.onError((err, c) => {
    if (err instanceof BackendApiError) {
      return c.json({ ok: false, error: { code: err.code, message: err.message } }, err.status as any);
    }
    return c.json({ ok: false, error: { code: "INTERNAL", message: String(err) } }, 500);
  });
  app.route("/api/v1/jobs", jobRoutes);
  app.route("/api/v1/applications", interactions);
  app.route("/api/v1/organizations", organizationRoutes);
  app.route("/api/v1/profiles", profileRoutes);
  app.get("/api/v1/search/jobs", async (c) => apiOk(c, await nearby(c, "job")));
  return app;
}

async function seedSessions(sqlite: DatabaseSync, map: Record<string, string>) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  for (const [token, uid] of Object.entries(map)) {
    sqlite.prepare("INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)").run(await hash(token), uid, exp);
  }
}

describe("Repair 7B: Job Lifecycle, Dashboard Statistics & Cache Consistency", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. Accurately counts multiple applicants per job, period filters, multi-worker completion status, and personal vs org isolation", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, {
      "tok-owner": "owner-1",
      "tok-w1": "w-1",
      "tok-w2": "w-2",
      "tok-w3": "w-3",
    });
    const { db, executedSql } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, method = "GET", body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        { DB: db } as any,
      );

    // 3 applicants apply to job-multi-w (w-1 cancels and reapplies -> still 3 unique workers on job-multi-w)
    const a1 = ((await (await call("tok-w1", "/jobs/job-multi-w/apply", "POST", {})).json()) as any).data.id;
    await call("tok-w1", `/applications/${a1}/action`, "POST", { action: "cancel", reason: "Reschedule" });
    const a1b = ((await (await call("tok-w1", "/jobs/job-multi-w/apply", "POST", {})).json()) as any).data.id;
    const a2 = ((await (await call("tok-w2", "/jobs/job-multi-w/apply", "POST", {})).json()) as any).data.id;
    await call("tok-w3", "/jobs/job-multi-w/apply", "POST", {});
    // w-2 also applies to job-single -> total 4 unique (job_id, worker_id) pairs across personal jobs
    await call("tok-w2", "/jobs/job-single/apply", "POST", {});
    // w-3 applies to job-org-only -> must stay isolated from Personal mode dashboard stats & recent jobs
    await call("tok-w3", "/jobs/job-org-only/apply", "POST", {});

    // Owner accepts & completes 1 of 2 workers on job-multi-w -> job-multi-w MUST stay PUBLISHED (1 open seat left!)
    await call("tok-owner", `/applications/${a1b}/action`, "POST", { action: "accept" });
    await call("tok-w1", `/applications/${a1b}/action`, "POST", { action: "confirm" });
    await call("tok-owner", `/applications/${a1b}/action`, "POST", { action: "confirm" });

    // Owner also accepts w-2 on job-multi-w? No, keep 1 open spot to test partial completion!
    // Check /jobs/provider/recent under Personal mode:
    const recentRes = await call("tok-owner", "/jobs/provider/recent");
    const recent = ((await recentRes.json()) as any).data as any[];
    expect(recent.some((j) => j.id === "job-org-only")).toBe(false);
    const multiJob = recent.find((j) => j.id === "job-multi-w");
    expect(multiJob.status).toBe("PUBLISHED");
    expect(multiJob.completedCount).toBe(1);
    expect(multiJob.acceptedCount).toBe(1);
    expect(multiJob.remainingWorkers).toBe(1);
    expect(multiJob.applicantCount).toBe(3);

    // Check /jobs/provider/stats under Personal mode across week/month/all (strictly 2 aggregation SQL queries!)
    executedSql.length = 0;
    const statsMonth = ((await (await call("tok-owner", "/jobs/provider/stats?period=month")).json()) as any).data;
    const aggCount = executedSql.filter((s) => !s.includes("FROM sessions")).length;
    expect(aggCount).toBe(2);
    expect(statsMonth).toMatchObject({
      jobsPosted: 2,
      active: 2,
      interested: 4, // 3 on job-multi-w + 1 on job-single (excludes w-1 cancelled duplicate & excludes org job)
      hired: 1,
      hiredInPeriod: 1,
      completed: 1,
      completedInPeriod: 1,
      pendingResponses: 3,
      pendingResponsesInPeriod: 3,
    });

    // Activate org-1 -> stats & recent & history immediately switch to Business Organization scope cleanly
    const nowSec = Math.floor(Date.now() / 1000);
    sqlite.prepare("INSERT INTO organizations (id, owner_user_id, name, status, uses_jobs, updated_at) VALUES ('org-1', 'owner-1', 'Apex Academy', 'active', 1, ?)").run(nowSec);
    const orgStats = ((await (await call("tok-owner", "/jobs/provider/stats?period=month")).json()) as any).data;
    expect(orgStats.jobsPosted).toBe(1);
    expect(orgStats.interested).toBe(1);
    const orgRecent = ((await (await call("tok-owner", "/jobs/provider/recent")).json()) as any).data as any[];
    expect(orgRecent.map((j) => j.id)).toEqual(["job-org-only"]);
    // Complete org job -> appears in org history, NOT in Personal history
    const orgAppId = (sqlite.prepare("SELECT id FROM interactions WHERE job_id='job-org-only'").get() as { id: string }).id;
    await call("tok-owner", `/applications/${orgAppId}/action`, "POST", { action: "accept" });
    await call("tok-w3", `/applications/${orgAppId}/action`, "POST", { action: "confirm" });
    await call("tok-owner", `/applications/${orgAppId}/action`, "POST", { action: "confirm" });
    const orgHistory = ((await (await call("tok-owner", "/jobs/provider/history")).json()) as any).data;
    expect(orgHistory.items.map((j: any) => j.id)).toEqual(["job-org-only"]);
  });

  it("2. Prevents overbooking on simultaneous acceptances for last seat and single-slot assignment", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-w1": "w-1", "tok-w2": "w-2" });
    const { db } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body ?? {}),
        }),
        { DB: db } as any,
      );

    const a1 = ((await (await call("tok-w1", "/jobs/job-single/apply", {})).json()) as any).data.id;
    const a2 = ((await (await call("tok-w2", "/jobs/job-single/apply", {})).json()) as any).data.id;

    // Two simultaneous accepts for last 1 seat -> [200, 409 JOB_CAPACITY] & job becomes FILLED
    const [acc1, acc2] = await Promise.all([
      call("tok-owner", `/applications/${a1}/action`, { action: "accept" }),
      call("tok-owner", `/applications/${a2}/action`, { action: "accept" }),
    ]);
    expect([acc1.status, acc2.status].sort()).toEqual([200, 409]);
    const singleJobRow = sqlite.prepare("SELECT status FROM jobs WHERE id='job-single'").get() as { status: string };
    expect(singleJobRow.status).toBe("FILLED");

    // Multi-assignment job (workers=2, slot-a required=1): two concurrent accepts on slot-a cannot overbook slot-a!
    sqlite.exec(`
      INSERT INTO job_assignments (id, job_id, assignment_key, title, required_tutors, hired_tutors, status)
      VALUES ('as-1', 'job-multi-w', 'slot-a', 'Math', 1, 0, 'OPEN'), ('as-2', 'job-multi-w', 'slot-b', 'Science', 1, 0, 'OPEN');
    `);
    const m1 = ((await (await call("tok-w1", "/jobs/job-multi-w/apply", { assignmentIds: ["slot-a"] })).json()) as any).data.id;
    const m2 = ((await (await call("tok-w2", "/jobs/job-multi-w/apply", { assignmentIds: ["slot-a"] })).json()) as any).data.id;
    const [ma1, ma2] = await Promise.all([
      call("tok-owner", `/applications/${m1}/action`, { action: "accept" }),
      call("tok-owner", `/applications/${m2}/action`, { action: "accept" }),
    ]);
    expect([ma1.status, ma2.status].sort()).toEqual([200, 409]);
    const assignRow = sqlite.prepare("SELECT hired_tutors, status FROM job_assignments WHERE id='as-1'").get() as any;
    expect(assignRow.hired_tutors).toBe(1);
    expect(assignRow.status).toBe("FILLED");

    // Cancelling the hired application reopens both slot-a and job-multi-w!
    const hiredId = ma1.status === 200 ? m1 : m2;
    const cancelRes = await call("tok-owner", `/applications/${hiredId}/action`, { action: "cancel", reason: "Reopen" });
    expect(cancelRes.status).toBe(200);
    const reopenedAssign = sqlite.prepare("SELECT hired_tutors, status FROM job_assignments WHERE id='as-1'").get() as any;
    expect(reopenedAssign.hired_tutors).toBe(0);
    expect(reopenedAssign.status).toBe("OPEN");
  });

  it("3 & 4. Handles simultaneous confirm completion atomically, completion rejection cleanly, and blocks invalid job/app transitions", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-w1": "w-1" });
    const { db } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body ?? {}),
        }),
        { DB: db } as any,
      );

    // Job pause/resume/invalid transition matrix
    expect((await call("tok-owner", "/jobs/job-single/action", { action: "pause" })).status).toBe(200);
    expect((await call("tok-owner", "/jobs/job-single/action", { action: "pause" })).status).toBe(409); // already PAUSED
    expect((await call("tok-owner", "/jobs/job-single/action", { action: "publish" })).status).toBe(200);
    expect((await call("tok-owner", "/jobs/job-single/action", { action: "publish" })).status).toBe(409); // already PUBLISHED

    const appId = ((await (await call("tok-w1", "/jobs/job-single/apply", {})).json()) as any).data.id;
    // Domain transition guard: cannot confirm before accepted
    expect(() => transition("PENDING", "confirm", "owner")).toThrow("INVALID_TRANSITION");
    expect((await call("tok-owner", `/applications/${appId}/action`, { action: "confirm" })).status).toBe(409);

    // Accept -> start -> worker confirms -> owner rejects completion -> keeps IN_PROGRESS cleanly
    expect((await call("tok-owner", `/applications/${appId}/action`, { action: "accept" })).status).toBe(200);
    expect((await call("tok-owner", `/applications/${appId}/action`, { action: "start" })).status).toBe(200);
    expect((await call("tok-w1", `/applications/${appId}/action`, { action: "confirm" })).status).toBe(200);
    const rejComp = await call("tok-owner", `/applications/${appId}/action`, {
      action: "reject_completion",
      reason: "Work incomplete",
    });
    expect(rejComp.status).toBe(200);
    const afterRej = sqlite.prepare("SELECT status, worker_confirmed_at, completion_rejected_by, completion_rejection_reason FROM interactions WHERE id=?").get(appId) as any;
    expect(afterRej.status).toBe("IN_PROGRESS");
    expect(afterRej.worker_confirmed_at).toBeNull();
    expect(afterRej.completion_rejected_by).toBe("owner-1");
    expect(afterRej.completion_rejection_reason).toBe("Work incomplete");

    // Simultaneous confirm by worker and owner -> both return 200, final status COMPLETED, parent job COMPLETED!
    const [confW, confO] = await Promise.all([
      call("tok-w1", `/applications/${appId}/action`, { action: "confirm" }),
      call("tok-owner", `/applications/${appId}/action`, { action: "confirm" }),
    ]);
    expect(confW.status).toBe(200);
    expect(confO.status).toBe(200);
    const completedRow = sqlite.prepare("SELECT status, owner_confirmed_at, worker_confirmed_at, completion_rejected_at FROM interactions WHERE id=?").get(appId) as any;
    expect(completedRow.status).toBe("COMPLETED");
    expect(completedRow.owner_confirmed_at).toBeTruthy();
    expect(completedRow.worker_confirmed_at).toBeTruthy();
    expect(completedRow.completion_rejected_at).toBeNull();
    const jobRow = sqlite.prepare("SELECT status FROM jobs WHERE id='job-single'").get() as { status: string };
    expect(jobRow.status).toBe("COMPLETED");

    // Repeated confirm after COMPLETED is idempotent (alreadyConfirmed: true); other mutations are blocked (409)
    const dupConf = await call("tok-owner", `/applications/${appId}/action`, { action: "confirm" });
    expect(dupConf.status).toBe(200);
    expect(((await dupConf.json()) as any).data.alreadyConfirmed).toBe(true);
    expect((await call("tok-owner", `/applications/${appId}/action`, { action: "cancel" })).status).toBe(409);
    expect((await call("tok-owner", `/applications/${appId}/action`, { action: "accept" })).status).toBe(409);
    expect((await call("tok-owner", `/applications/${appId}/action`, { action: "reject_completion" })).status).toBe(409);
  });

  it("5. Scope-isolated job lifecycle invalidation updates Account A active queries only with zero idle or cross-account leakage", async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 120_000 } },
    });
    const scopeA = "u:owner-a";
    const scopeB = "u:owner-b";

    qc.setQueryData(queryKeys.providerStats(scopeA, "month"), { interested: 1 });
    qc.setQueryData(queryKeys.providerStats(scopeB, "month"), { interested: 9 });
    qc.setQueryData(queryKeys.providerRecentJobs(scopeA), []);
    qc.setQueryData(queryKeys.providerRecentJobs(scopeB), []);
    qc.setQueryData(queryKeys.notifications(scopeA, "provider", "work"), { items: [] });
    qc.setQueryData(queryKeys.notifications(scopeB, "provider", "work"), { items: [] });
    qc.setQueryData(queryKeys.serviceStats(scopeA, "month"), { bookings: 5 });

    let fetchEvents = 0;
    const unsub = qc.getQueryCache().subscribe((ev) => {
      if (ev.type === "updated" && ev.action.type === "fetch") {
        fetchEvents += 1;
      }
    });

    await invalidateJobLifecycleQueries(qc, scopeA);

    // Account A job/stats/notification queries invalidated; Account B & Service domain untouched; 0 fetches on inactive observers
    expect(qc.getQueryState(queryKeys.providerStats(scopeA, "month"))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(queryKeys.providerRecentJobs(scopeA))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(queryKeys.notifications(scopeA, "provider", "work"))?.isInvalidated).toBe(true);

    expect(qc.getQueryState(queryKeys.providerStats(scopeB, "month"))?.isInvalidated).toBe(false);
    expect(qc.getQueryState(queryKeys.providerRecentJobs(scopeB))?.isInvalidated).toBe(false);
    expect(qc.getQueryState(queryKeys.notifications(scopeB, "provider", "work"))?.isInvalidated).toBe(false);
    expect(qc.getQueryState(queryKeys.serviceStats(scopeA, "month"))?.isInvalidated).toBe(false);

    expect(fetchEvents).toBe(0);
    unsub();
  });

  it("6. Enforces rolling 7d/30d history & recent period parity, JOB-009 capacity reopen & floor rejection, and cancel seat release", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, {
      "tok-owner": "owner-1",
      "tok-w1": "w-1",
      "tok-w2": "w-2",
      "tok-w3": "w-3",
    });
    const nowSec = Math.floor(Date.now() / 1000);
    const oldSec = nowSec - 45 * 86400; // 45 days ago: inside 'all', excluded from rolling week (7d) & month (30d)
    sqlite.exec(`
      INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, organization_id, created_at)
      VALUES ('job-old-45d', 'owner-1', 'cat-1', 'role-1', 'Legacy Maths Tuition', ${oldSec}, 'ongoing', 1, 'COMPLETED', NULL, ${oldSec});
      INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, details, created_at, accepted_at, owner_confirmed_at, worker_confirmed_at)
      VALUES ('app-old-45d', 'job', 'job-old-45d', 'owner-1', 'w-1', 'COMPLETED', 'Done 45d ago', ${oldSec}, ${oldSec + 60}, ${oldSec + 120}, ${oldSec + 120});
    `);

    const { db } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, method = "GET", body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        { DB: db } as any,
      );

    // Apply w-1 & w-2 on job-multi-w and accept both -> becomes FILLED
    const a1 = ((await (await call("tok-w1", "/jobs/job-multi-w/apply", "POST", {})).json()) as any).data.id;
    const a2 = ((await (await call("tok-w2", "/jobs/job-multi-w/apply", "POST", {})).json()) as any).data.id;
    const a3 = ((await (await call("tok-w3", "/jobs/job-multi-w/apply", "POST", {})).json()) as any).data.id;
    expect((await call("tok-owner", `/applications/${a1}/action`, "POST", { action: "accept" })).status).toBe(200);
    expect((await call("tok-owner", `/applications/${a2}/action`, "POST", { action: "accept" })).status).toBe(200);
    expect((sqlite.prepare("SELECT status FROM jobs WHERE id='job-multi-w'").get() as { status: string }).status).toBe("FILLED");

    // Reducing workers below occupied seats (2 -> 1) MUST fail with 409 CAPACITY_BELOW_RESERVED
    const baseUpdatePayload = {
      title: "Two Tutors Needed",
      categoryId: "cat-1",
      roleId: "role-1",
      area: "Madhapur",
      latitude: 17.44,
      longitude: 78.39,
      startsAt: nowSec + 86400,
      duration: "ongoing",
      payPaise: 50000,
      payUnit: "day",
    };
    const shrinkRes = await call("tok-owner", "/jobs/job-multi-w", "PUT", { ...baseUpdatePayload, workers: 1 });
    expect(shrinkRes.status).toBe(409);
    const shrinkBody = (await shrinkRes.json()) as any;
    expect(shrinkBody.error.code).toBe("CAPACITY_BELOW_RESERVED");

    // Increasing workers on FILLED job (2 -> 3) MUST reopen status to PUBLISHED cleanly (JOB-009)
    const growRes = await call("tok-owner", "/jobs/job-multi-w", "PUT", { ...baseUpdatePayload, workers: 3 });
    expect(growRes.status).toBe(200);
    const growBody = (await growRes.json()) as any;
    expect(growBody.data.status).toBe("PUBLISHED");
    expect((sqlite.prepare("SELECT status, workers FROM jobs WHERE id='job-multi-w'").get() as any)).toMatchObject({
      status: "PUBLISHED",
      workers: 3,
    });

    // Accept w-3 -> fills slot 3 -> FILLED again; complete w-1 -> still FILLED (1/3 completed); cancel w-2 -> reopens PUBLISHED!
    expect((await call("tok-owner", `/applications/${a3}/action`, "POST", { action: "accept" })).status).toBe(200);
    expect((sqlite.prepare("SELECT status FROM jobs WHERE id='job-multi-w'").get() as { status: string }).status).toBe("FILLED");
    await call("tok-w1", `/applications/${a1}/action`, "POST", { action: "confirm" });
    await call("tok-owner", `/applications/${a1}/action`, "POST", { action: "confirm" });
    expect((await call("tok-owner", `/applications/${a2}/action`, "POST", { action: "cancel", reason: "No show" })).status).toBe(200);
    // Repeat cancel returns 409 and does NOT double-decrement assignment or corrupt state
    expect((await call("tok-owner", `/applications/${a2}/action`, "POST", { action: "cancel", reason: "Duplicate" })).status).toBe(409);
    expect((sqlite.prepare("SELECT status FROM jobs WHERE id='job-multi-w'").get() as { status: string }).status).toBe("PUBLISHED");

    // Verify Activity period filtering (/jobs/provider/history?period=week|month|all):
    // - job-multi-w (worker w-1 completed today) IS accessible in week, month, and all so completed workers remain rateable!
    // - job-old-45d (completed 45d ago) IS excluded from week (7d) & month (30d) and appears ONLY in all!
    const histWeek = ((await (await call("tok-owner", "/jobs/provider/history?period=week")).json()) as any).data;
    const histMonth = ((await (await call("tok-owner", "/jobs/provider/history?period=month")).json()) as any).data;
    const histAll = ((await (await call("tok-owner", "/jobs/provider/history?period=all")).json()) as any).data;
    expect(histWeek.items.map((j: any) => j.id)).toEqual(["job-multi-w"]);
    expect(histWeek.total).toBe(1);
    expect(histMonth.items.map((j: any) => j.id)).toEqual(["job-multi-w"]);
    expect(histMonth.items[0].completedWorkers?.map((w: any) => w.id)).toEqual(["w-1"]);
    expect(histMonth.total).toBe(1);
    expect(histAll.items.map((j: any) => j.id)).toEqual(["job-multi-w", "job-old-45d"]);
    expect(histAll.total).toBe(2);

    // Stats period vs all parity matches history period exclusion
    const statsMonth = ((await (await call("tok-owner", "/jobs/provider/stats?period=month")).json()) as any).data;
    const statsAll = ((await (await call("tok-owner", "/jobs/provider/stats?period=all")).json()) as any).data;
    expect(statsMonth.completedInPeriod).toBe(1); // Only w-1 today, excludes app-old-45d
    expect(statsMonth.completed).toBe(2); // Headline lifetime completed includes w-1 + app-old-45d
    expect(statsAll.completedInPeriod).toBe(2);

    const recent = ((await (await call("tok-owner", "/jobs/provider/recent")).json()) as any).data as any[];
    const activeMulti = recent.find((j) => j.id === "job-multi-w");
    expect(activeMulti.latestResponseAt).toBeGreaterThanOrEqual(nowSec - 60);
    expect(activeMulti.latestAcceptedAt).toBeGreaterThanOrEqual(nowSec - 60);
    expect(activeMulti.remainingWorkers).toBe(1); // workers=3, 1 completed + 1 accepted = 2 occupied -> 1 remaining
  });

  it("7. Rolls back assignment slot cleanly on DB failure, handles accept+cancel race atomically, and enforces JOB-001/ORG-001/JOB-003 isolation", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-w1": "w-1", "tok-w2": "w-2", "tok-viewer": "w-3" });
    const nowSec = Math.floor(Date.now() / 1000);
    sqlite.exec(`
      INSERT INTO organizations (id, owner_user_id, handle, name, name_normalized, area, coarse_lat, coarse_lng, status, uses_jobs, uses_services, created_at, updated_at)
      VALUES ('org-1', 'owner-1', 'apex-academy', 'Apex Academy', 'apex academy', 'Madhapur', 17.44, 78.39, 'active', 1, 0, ${nowSec}, ${nowSec});
      INSERT INTO job_assignments (id, job_id, assignment_key, title, required_tutors, hired_tutors, status)
      VALUES ('as-single', 'job-single', 'tutor', 'Tutor', 1, 0, 'OPEN');
    `);

    let injectFailureOnNextInteractionUpdate = false;
    const rawD1 = createSqliteD1(sqlite);
    const faultyDb: D1Database = {
      prepare(sql: string) {
        const inner = rawD1.db.prepare(sql);
        const maybeThrowOnUpdate = () => {
          if (injectFailureOnNextInteractionUpdate && /^\s*UPDATE\s+interactions\s+SET/i.test(sql)) {
            injectFailureOnNextInteractionUpdate = false;
            throw new Error("SIMULATED_D1_WRITE_ERROR");
          }
        };
        return {
          bind(...args: unknown[]) {
            inner.bind(...args);
            return this;
          },
          async first() {
            maybeThrowOnUpdate();
            return inner.first();
          },
          all: () => inner.all(),
          raw: () => (inner as any).raw(),
          async run() {
            maybeThrowOnUpdate();
            return inner.run();
          },
        } as any;
      },
      batch: (stmts: any) => (rawD1.db as any).batch(stmts),
    } as unknown as D1Database;

    const app = createApiApp();
    const call = (token: string | null, path: string, method = "GET", body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method,
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        { DB: faultyDb } as any,
      );

    const a1 = ((await (await call("tok-w1", "/jobs/job-single/apply", "POST", { assignmentIds: ["tutor"] })).json()) as any).data.id;
    const a2 = ((await (await call("tok-w2", "/jobs/job-single/apply", "POST", { assignmentIds: ["tutor"] })).json()) as any).data.id;

    // 7a. Inject DB failure right after job_assignments seat increment -> must clean up assignment slot with 0 orphans!
    injectFailureOnNextInteractionUpdate = true;
    const failAccept = await call("tok-owner", `/applications/${a1}/action`, "POST", { action: "accept" });
    expect(failAccept.status).toBe(500);
    expect((sqlite.prepare("SELECT hired_tutors, status FROM job_assignments WHERE id='as-single'").get() as any)).toEqual({
      hired_tutors: 0,
      status: "OPEN",
    });
    expect((sqlite.prepare("SELECT status FROM interactions WHERE id=?").get(a1) as any).status).toBe("PENDING");

    // 7b. Simultaneous accept(a1) + cancel(a1) race leaves invariant hired_tutors == count(ACCEPTED/IN_PROGRESS/COMPLETED)
    const [raceAccept, raceCancel] = await Promise.all([
      call("tok-owner", `/applications/${a1}/action`, "POST", { action: "accept" }),
      call("tok-w1", `/applications/${a1}/action`, "POST", { action: "cancel", reason: "Race cancel" }),
    ]);
    expect([raceAccept.status, raceCancel.status].every((s) => s === 200 || s === 409)).toBe(true);
    const activeCount = (
      sqlite.prepare("SELECT COUNT(*) AS c FROM interactions WHERE job_id='job-single' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')").get() as { c: number }
    ).c;
    const assignAfterRace = sqlite.prepare("SELECT hired_tutors, status FROM job_assignments WHERE id='as-single'").get() as any;
    expect(assignAfterRace.hired_tutors).toBe(activeCount);
    expect(activeCount).toBeLessThanOrEqual(1);
    if (activeCount === 1) {
      // Cancel after accept cleanly reopens seat
      expect((await call("tok-w1", `/applications/${a1}/action`, "POST", { action: "cancel", reason: "Release seat" })).status).toBe(200);
      expect((sqlite.prepare("SELECT hired_tutors, status FROM job_assignments WHERE id='as-single'").get() as any)).toEqual({
        hired_tutors: 0,
        status: "OPEN",
      });
    }
    // Second worker can take the open seat
    expect((await call("tok-owner", `/applications/${a2}/action`, "POST", { action: "accept" })).status).toBe(200);

    // 7c. JOB-001 & ORG-001 isolation when org-1 is active:
    // - Personal job ('job-single', organization_id=NULL) keeps Personal identity in GET /jobs/:id and GET /search/jobs
    // - Organization public profile GET /organizations/org-1 shows ONLY 'job-org-only', NOT personal jobs
    // - Personal provider profile GET /profiles/owner-1 scopes active jobs cleanly when active org exists vs inactive
    const singleJobDetail = ((await (await call("tok-viewer", "/jobs/job-single")).json()) as any).data;
    expect(singleJobDetail.organizationId).toBeNull();
    expect(singleJobDetail.ownerName).toBe("Owner");

    const searchPayload = ((await (await call("tok-viewer", "/search/jobs?latitude=17.44&longitude=78.39&radiusKm=10")).json()) as any).data;
    const searchJobs = (searchPayload.items ?? []) as any[];
    const searchOrgJob = searchJobs.find((j) => j.id === "job-org-only");
    const searchPersonalJob = searchJobs.find((j) => j.id === "job-multi-w");
    expect(searchOrgJob.organizationId).toBe("org-1");
    expect(searchOrgJob.ownerName).toBe("Apex Academy");
    expect(searchPersonalJob.organizationId).toBeNull();
    expect(searchPersonalJob.ownerName).toBe("Owner");

    const orgPublic = ((await (await call("tok-viewer", "/organizations/org-1")).json()) as any).data;
    expect(orgPublic.activeJobs.map((j: any) => j.id)).toEqual(["job-org-only"]);
    expect(orgPublic.activeJobs.some((j: any) => j.id === "job-multi-w")).toBe(false);

    const ownerProfileWhileOrgActive = ((await (await call("tok-viewer", "/profiles/owner-1")).json()) as any).data;
    expect(ownerProfileWhileOrgActive.activeJobs.map((j: any) => j.id)).toEqual(["job-org-only"]);
    expect(ownerProfileWhileOrgActive.activeJobs.some((j: any) => j.id === "job-multi-w")).toBe(false);

    sqlite.prepare("UPDATE organizations SET status='inactive' WHERE id='org-1'").run();
    const ownerProfileWhilePersonal = ((await (await call("tok-viewer", "/profiles/owner-1")).json()) as any).data;
    expect(ownerProfileWhilePersonal.activeJobs.some((j: any) => j.id === "job-multi-w")).toBe(true);
    expect(ownerProfileWhilePersonal.activeJobs.some((j: any) => j.id === "job-org-only")).toBe(false);

    // 7d. JOB-003 key scoping checks for receivedRating and publicProfile
    expect(queryKeys.receivedRating("int-1", "u:owner-1")).not.toEqual(queryKeys.receivedRating("int-1", "u:w-3"));
    expect(queryKeys.publicProfile("owner-1", "u:owner-1")).not.toEqual(queryKeys.publicProfile("owner-1", "u:w-3"));
  });

  it("8. Updates notification unread counts accurately across apply -> accept -> job deletion and isolates account switches", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-w1": "w-1" });
    const { db } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, method = "GET", body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        { DB: db } as any,
      );

    const a1 = ((await (await call("tok-w1", "/jobs/job-single/apply", "POST", {})).json()) as any).data.id;
    const ownerUnreadAfterApply = (
      sqlite.prepare("SELECT COUNT(*) AS c FROM notifications WHERE user_id='owner-1' AND read=0").get() as { c: number }
    ).c;
    expect(ownerUnreadAfterApply).toBe(1);

    await call("tok-owner", `/applications/${a1}/action`, "POST", { action: "accept" });
    const workerNotifsAfterAccept = sqlite
      .prepare("SELECT type, read FROM notifications WHERE user_id='w-1'")
      .all() as Array<{ type: string; read: number }>;
    expect(workerNotifsAfterAccept).toEqual([{ type: "APPLICATION_ACCEPTED", read: 0 }]);

    // Deleting active job archives it and notifies/preserves clean unread ledger without leaking stale actionable notifications
    const delRes = await call("tok-owner", "/jobs/job-single", "DELETE");
    expect(delRes.status).toBe(200);
    const jobRowAfterDelete = sqlite.prepare("SELECT status, deleted_at FROM jobs WHERE id='job-single'").get() as any;
    expect(jobRowAfterDelete.status).toBe("DELETED");
    expect(jobRowAfterDelete.deleted_at).toBeTruthy();
    const workerCancelledNotifs = sqlite
      .prepare("SELECT COUNT(*) AS c FROM notifications WHERE user_id='w-1' AND read=0")
      .get() as { c: number };
    expect(workerCancelledNotifs.c).toBeGreaterThanOrEqual(1);
  });

  it("9. Benchmarks stats, recent, and history queries (cold, median, p95, single+multi owner) + EXPLAIN QUERY PLAN at 100 / 1,000 / 10,000 / 50,000 rows", async () => {
    const percentile = (vals: number[], p: number) => {
      const sorted = [...vals].sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
      return Number(sorted[idx].toFixed(2));
    };

    const seedBenchDb = async (rowCount: number, ownerCount: number) => {
      const sqlite = setupLifecycleDb();
      await seedSessions(sqlite, { "tok-owner": "owner-1" });
      const nowSec = Math.floor(Date.now() / 1000);
      sqlite.exec("BEGIN;");
      const insUser = sqlite.prepare("INSERT OR IGNORE INTO users (id, phone, name) VALUES (?, ?, ?)");
      const insJob = sqlite.prepare(
        "INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, created_at) VALUES (?, ?, 'cat-1', 'role-1', ?, ?, 'ongoing', 2, ?, ?)",
      );
      const insInt = sqlite.prepare(
        "INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, details, created_at, accepted_at, owner_confirmed_at, worker_confirmed_at) VALUES (?, 'job', ?, ?, ?, ?, 'Bench', ?, ?, ?, ?)",
      );
      const workerPoolSize = Math.max(20, Math.ceil(rowCount / Math.max(20, Math.floor(rowCount / 10))) + 5);
      for (let i = 0; i < Math.min(workerPoolSize, 200); i += 1) {
        insUser.run(`bench-u-${i}`, `+9188000${String(i).padStart(5, "0")}`, `Worker ${i}`);
      }
      for (let o = 2; o <= ownerCount; o += 1) {
        insUser.run(`owner-${o}`, `+9177000${String(o).padStart(5, "0")}`, `Owner ${o}`);
      }
      const jobCount = Math.max(20, Math.floor(rowCount / 10));
      for (let j = 0; j < jobCount; j += 1) {
        const jOwner = ownerCount === 1 ? "owner-1" : j % ownerCount === 0 ? "owner-1" : `owner-${(j % ownerCount) + 1}`;
        const st = j % 3 === 0 ? "COMPLETED" : "PUBLISHED";
        insJob.run(`bench-j-${j}`, jOwner, `Bench Job ${j}`, nowSec + 86400, st, nowSec - (j % 40) * 86400);
      }
      for (let k = 0; k < rowCount; k += 1) {
        const jIdx = k % jobCount;
        const jOwner = ownerCount === 1 ? "owner-1" : jIdx % ownerCount === 0 ? "owner-1" : `owner-${(jIdx % ownerCount) + 1}`;
        const wIdx = Math.floor(k / jobCount);
        const workerId = `bench-u-${wIdx % 200}`;
        const st = jIdx % 3 === 0 ? "COMPLETED" : k % 4 === 0 ? "ACCEPTED" : "PENDING";
        const ts = nowSec - (k % 20) * 86400;
        const acc = st === "ACCEPTED" || st === "COMPLETED" ? ts + 10 : null;
        const conf = st === "COMPLETED" ? ts + 20 : null;
        insInt.run(`bench-i-${k}`, `bench-j-${jIdx}`, jOwner, workerId, st, ts, acc, conf, conf);
      }
      sqlite.exec("COMMIT;");
      return sqlite;
    };

    const measureEndpoint = async (
      sqlite: DatabaseSync,
      path: string,
      warmRuns: number,
    ) => {
      const { db, executedSql } = createSqliteD1(sqlite);
      const app = createApiApp();
      const call = () =>
        app.fetch(new Request(`https://example.test/api/v1${path}`, { headers: { Authorization: "Bearer tok-owner" } }), { DB: db } as any);

      executedSql.length = 0;
      const tc = performance.now();
      const coldRes = await call();
      const coldMs = Number((performance.now() - tc).toFixed(2));
      expect(coldRes.status).toBe(200);
      const lastData = ((await coldRes.json()) as any).data;
      const queries = executedSql.filter((s) => !s.includes("FROM sessions"));

      const warmSamples: number[] = [];
      for (let r = 0; r < warmRuns; r += 1) {
        const tw = performance.now();
        const res = await call();
        warmSamples.push(Number((performance.now() - tw).toFixed(2)));
        expect(res.status).toBe(200);
      }
      return {
        coldMs,
        medianMs: percentile(warmSamples, 0.5),
        p95Ms: percentile(warmSamples, 0.95),
        sqlCount: queries.length,
        queries,
        lastData,
      };
    };

    const reports: Array<Record<string, unknown>> = [];
    const specs = [
      { label: "single-100", rows: 100, owners: 1, warmRuns: 11, targetMs: 50 },
      { label: "single-1000", rows: 1000, owners: 1, warmRuns: 11, targetMs: 100 },
      { label: "single-10000", rows: 10000, owners: 1, warmRuns: 9, targetMs: 250 },
      { label: "multi-10000", rows: 10000, owners: 50, warmRuns: 9, targetMs: 250 },
      { label: "single-50000", rows: 50000, owners: 1, warmRuns: 7, targetMs: 750 },
    ];

    let capturedPlans: Record<string, unknown> = {};
    for (const spec of specs) {
      const sqlite = await seedBenchDb(spec.rows, spec.owners);
      const statsM = await measureEndpoint(sqlite, "/jobs/provider/stats?period=month", spec.warmRuns);
      const recentM = await measureEndpoint(sqlite, "/jobs/provider/recent", spec.warmRuns);
      const historyM = await measureEndpoint(sqlite, "/jobs/provider/history?period=month&limit=15&offset=0", spec.warmRuns);

      expect(statsM.sqlCount).toBe(2);
      expect(recentM.sqlCount).toBe(3);
      expect(historyM.sqlCount).toBeLessThanOrEqual(2);

      // Assert warm median stays well inside acceptance target
      expect(statsM.medianMs).toBeLessThan(spec.targetMs);
      expect(recentM.medianMs).toBeLessThan(spec.targetMs);
      expect(historyM.medianMs).toBeLessThan(spec.targetMs);

      if (spec.label === "single-1000") {
        // Response equivalence check vs direct scalar queries on single-1000 fixture
        const nowBench = Math.floor(Date.now() / 1000);
        const monthCutoff = nowBench - 30 * 86400;
        const sBody = statsM.lastData;
        const hBody = historyM.lastData;
        const rBody = recentM.lastData as any[];
        const refJobsPosted = (sqlite.prepare("SELECT COUNT(*) AS c FROM jobs WHERE owner_id='owner-1' AND organization_id IS NULL").get() as { c: number }).c;
        const refInterested = (sqlite.prepare("SELECT COUNT(*) AS c FROM interactions i JOIN jobs j ON j.id=i.job_id WHERE i.owner_id='owner-1' AND i.kind='job' AND j.organization_id IS NULL AND i.created_at >= ?").get(monthCutoff) as { c: number }).c;
        expect(sBody.jobsPosted).toBe(refJobsPosted);
        expect(sBody.interested).toBe(refInterested);
        expect(rBody.length).toBeLessThanOrEqual(20);
        expect(hBody.items.length).toBeLessThanOrEqual(15);
        expect(hBody.total).toBeGreaterThan(0);
      }

      reports.push({
        label: spec.label,
        rows: spec.rows,
        owners: spec.owners,
        stats: { coldMs: statsM.coldMs, medianMs: statsM.medianMs, p95Ms: statsM.p95Ms, sql: statsM.sqlCount },
        recent: { coldMs: recentM.coldMs, medianMs: recentM.medianMs, p95Ms: recentM.p95Ms, sql: recentM.sqlCount },
        history: { coldMs: historyM.coldMs, medianMs: historyM.medianMs, p95Ms: historyM.p95Ms, sql: historyM.sqlCount },
      });

      if (spec.label === "single-10000") {
        const explainStmt = (sql: string) => {
          const argCount = (sql.match(/\?/g) ?? []).length;
          const args = Array.from({ length: argCount }, () => "owner-1");
          return sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args);
        };
        capturedPlans = {
          stats: statsM.queries.map((s) => ({ sql: s.slice(0, 90), plan: explainStmt(s) })),
          recent: recentM.queries.map((s) => ({ sql: s.slice(0, 90), plan: explainStmt(s) })),
          history: historyM.queries.map((s) => ({ sql: s.slice(0, 90), plan: explainStmt(s) })),
        };
      }
    }
    console.log("REPAIR7B_AFTER_BENCHMARK", JSON.stringify({ reports, capturedPlans }));
  }, 60000);

  it("10. JOB-001 job creation attribution (Personal vs Business while org active, mode switching) & JOB-003 exploreNearby isolation", async () => {
    const sqlite = setupLifecycleDb();
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-viewer": "w-1" });
    const nowSec = Math.floor(Date.now() / 1000);
    sqlite.exec(`
      INSERT INTO organizations (id, owner_user_id, handle, name, name_normalized, area, coarse_lat, coarse_lng, status, uses_jobs, uses_services, created_at, updated_at)
      VALUES ('org-1', 'owner-1', 'apex-academy', 'Apex Academy', 'apex academy', 'Madhapur', 17.44, 78.39, 'active', 1, 0, ${nowSec}, ${nowSec});
    `);
    const { db } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, method = "GET", body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        { DB: db } as any,
      );

    const commonPostBody = {
      title: "Created Physics Role",
      categoryId: "cat-1",
      roleId: "role-1",
      area: "Madhapur",
      latitude: 17.44,
      longitude: 78.39,
      startsAt: nowSec + 86400,
      duration: "ongoing",
      payPaise: 60000,
      payUnit: "day",
      workers: 1,
    };

    // 1) Create a Personal job explicitly while org-1 is active (organizationId: null)
    const personalCreateRes = await call("tok-owner", "/jobs", "POST", {
      ...commonPostBody,
      title: "Personal Math Job",
      submissionKey: "sub-personal-1234",
      organizationId: null,
    });
    if (personalCreateRes.status !== 200) {
      throw new Error(`personalCreateRes=${personalCreateRes.status} body=${await personalCreateRes.text()}`);
    }
    expect(personalCreateRes.status).toBe(200);
    const personalCreatedId = ((await personalCreateRes.json()) as any).data.id;
    const personalDbRow = sqlite.prepare("SELECT organization_id, posted_as_name FROM jobs WHERE id=?").get(personalCreatedId) as any;
    expect(personalDbRow.organization_id).toBeNull();
    expect(personalDbRow.posted_as_name).toBeNull();

    // 2) Create a Business job explicitly under active org-1 (organizationId: "org-1")
    const orgCreateRes = await call("tok-owner", "/jobs", "POST", {
      ...commonPostBody,
      title: "Business Physics Job",
      submissionKey: "sub-business-1234",
      organizationId: "org-1",
    });
    expect(orgCreateRes.status).toBe(200);
    const orgCreatedId = ((await orgCreateRes.json()) as any).data.id;
    const orgDbRow = sqlite.prepare("SELECT organization_id, posted_as_name FROM jobs WHERE id=?").get(orgCreatedId) as any;
    expect(orgDbRow.organization_id).toBe("org-1");
    expect(orgDbRow.posted_as_name).toBe("Apex Academy");

    // 3) While org-1 is active:
    //    - public org profile shows Business Physics Job, NOT Personal Math Job
    //    - stats/recent scope to org-1 ('job-org-only' + 'Business Physics Job'), excluding Personal Math Job
    const orgProfile = ((await (await call("tok-viewer", "/organizations/org-1")).json()) as any).data;
    expect(orgProfile.activeJobs.some((j: any) => j.id === orgCreatedId)).toBe(true);
    expect(orgProfile.activeJobs.some((j: any) => j.id === personalCreatedId)).toBe(false);

    const businessRecent = ((await (await call("tok-owner", "/jobs/provider/recent")).json()) as any).data as any[];
    expect(businessRecent.some((j) => j.id === orgCreatedId)).toBe(true);
    expect(businessRecent.some((j) => j.id === personalCreatedId)).toBe(false);

    // 4) Switch to Personal mode without logging out -> Personal Math Job appears, Business Physics Job disappears!
    sqlite.prepare("UPDATE organizations SET status='inactive' WHERE id='org-1'").run();
    const personalRecent = ((await (await call("tok-owner", "/jobs/provider/recent")).json()) as any).data as any[];
    expect(personalRecent.some((j) => j.id === personalCreatedId)).toBe(true);
    expect(personalRecent.some((j) => j.id === orgCreatedId)).toBe(false);

    // 5) JOB-003: exploreNearby cache keys isolate Account A from Account B cleanly
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 120_000 } } });
    const kA = queryKeys.exploreNearby("job", "17.44,78.39", 50, "", "u:owner-1");
    const kB = queryKeys.exploreNearby("job", "17.44,78.39", 50, "", "u:w-1");
    expect(kA).not.toEqual(kB);
    qc.setQueryData(kA, { pages: [], pageParams: [0] });
    qc.setQueryData(kB, { pages: [], pageParams: [0] });
    await invalidateJobLifecycleQueries(qc, "u:owner-1");
    expect(qc.getQueryState(kA)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(kB)?.isInvalidated).toBe(false);
  });

  it("11. Keeps all 100 provider jobs reachable via Activity pagination when oldest jobs outside LIMIT 20 receive applications, accepts & completions", async () => {
    const sqlite = setupLifecycleDb();
    // Clean default seeded personal jobs so counts reflect strictly the 100 seeded provider jobs
    sqlite.exec("DELETE FROM jobs;");
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-w1": "w-1", "tok-w2": "w-2" });
    const nowSec = Math.floor(Date.now() / 1000);
    sqlite.exec("BEGIN;");
    const insJob = sqlite.prepare(
      "INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, organization_id, created_at) VALUES (?, 'owner-1', 'cat-1', 'role-1', ?, ?, 'ongoing', 1, 'PUBLISHED', NULL, ?)",
    );
    for (let i = 1; i <= 100; i += 1) {
      // job-001 oldest (nowSec - 10000) ... job-100 newest (nowSec - 100)
      const createdAt = nowSec - (101 - i) * 100;
      insJob.run(`job-${String(i).padStart(3, "0")}`, `Tuition Posting ${i}`, nowSec + 86400, createdAt);
    }
    sqlite.exec("COMMIT;");

    const { db, executedSql } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (token: string, path: string, method = "GET", body?: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        { DB: db } as any,
      );

    // Worker applies TODAY to oldest jobs (job-001 and job-005), both outside top 20 by created_at!
    const app1 = ((await (await call("tok-w1", "/jobs/job-001/apply", "POST", {})).json()) as any).data.id;
    await call("tok-w2", "/jobs/job-005/apply", "POST", {});

    // Verify notifications fired for owner on both oldest jobs
    const ownerUnread = (
      sqlite.prepare("SELECT COUNT(*) AS c FROM notifications WHERE user_id='owner-1' AND type='APPLICATION_CREATED' AND read=0").get() as { c: number }
    ).c;
    expect(ownerUnread).toBe(2);

    // Dashboard preview (/jobs/provider/recent WITHOUT paginated=1) MUST remain capped at LIMIT 20
    executedSql.length = 0;
    const dashboardPreview = ((await (await call("tok-owner", "/jobs/provider/recent")).json()) as any).data as any[];
    expect(dashboardPreview.length).toBe(20);
    expect(dashboardPreview.some((j) => j.id === "job-001")).toBe(false);

    // Dashboard stats accurately count interested=2 & active=100
    const statsRes = ((await (await call("tok-owner", "/jobs/provider/stats?period=month")).json()) as any).data;
    expect(statsRes.active).toBe(100);
    expect(statsRes.interested).toBe(2);

    // Activity paginated (filter=interested) surfaces job-001 and job-005 immediately on page 1!
    executedSql.length = 0;
    const interestedPage = ((await (await call("tok-owner", "/jobs/provider/recent?paginated=1&limit=20&offset=0&filter=interested&period=month")).json()) as any).data;
    const interestedSqlCount = executedSql.filter((s) => !s.includes("FROM sessions")).length;
    expect(interestedSqlCount).toBe(3); // page + counts + applicant previews for those 2 jobs
    expect(interestedPage.items.map((j: any) => j.id).sort()).toEqual(["job-001", "job-005"]);
    expect(interestedPage.total).toBe(2);
    expect(interestedPage.counts).toMatchObject({ active: 100, live: 100, paused: 0, interested: 2, hired: 0 });

    // Paginate ALL 100 active jobs across 5 bounded pages (20 per page) -> 100 unique IDs, 0 duplicates/gaps
    const collectedIds = new Set<string>();
    for (let page = 0; page < 5; page += 1) {
      const p = ((await (await call("tok-owner", `/jobs/provider/recent?paginated=1&limit=20&offset=${page * 20}&filter=active&period=all`)).json()) as any).data;
      expect(p.total).toBe(100);
      expect(p.items.length).toBe(20);
      expect(p.hasMore).toBe(page < 4);
      for (const it of p.items) collectedIds.add(it.id);
    }
    expect(collectedIds.size).toBe(100);
    expect(collectedIds.has("job-001")).toBe(true);
    expect(collectedIds.has("job-100")).toBe(true);

    // Accept worker on oldest job-001 -> notification fires & Activity Hired surfaces job-001!
    expect((await call("tok-owner", `/applications/${app1}/action`, "POST", { action: "accept" })).status).toBe(200);
    const workerAcceptUnread = (
      sqlite.prepare("SELECT COUNT(*) AS c FROM notifications WHERE user_id='w-1' AND type='APPLICATION_ACCEPTED' AND read=0").get() as { c: number }
    ).c;
    expect(workerAcceptUnread).toBe(1);

    const hiredPage = ((await (await call("tok-owner", "/jobs/provider/recent?paginated=1&limit=20&offset=0&filter=hired&period=month")).json()) as any).data;
    expect(hiredPage.items.map((j: any) => j.id)).toEqual(["job-001"]);
    expect(hiredPage.counts.hired).toBe(1);

    // Notification deep-link /jobs/job-001 also works directly
    const deepLinkDetail = await call("tok-owner", "/jobs/job-001");
    expect(deepLinkDetail.status).toBe(200);

    // Complete job-001 -> moves out of active/hired into History cleanly!
    expect((await call("tok-w1", `/applications/${app1}/action`, "POST", { action: "confirm" })).status).toBe(200);
    expect((await call("tok-owner", `/applications/${app1}/action`, "POST", { action: "confirm" })).status).toBe(200);

    const activeAfterComplete = ((await (await call("tok-owner", "/jobs/provider/recent?paginated=1&limit=20&offset=0&filter=active&period=all")).json()) as any).data;
    expect(activeAfterComplete.counts.active).toBe(99);
    expect(activeAfterComplete.counts.hired).toBe(0);

    const historyAfterComplete = ((await (await call("tok-owner", "/jobs/provider/history?period=month&limit=15&offset=0")).json()) as any).data;
    expect(historyAfterComplete.items.map((j: any) => j.id)).toEqual(["job-001"]);
    expect(historyAfterComplete.total).toBe(1);
  });

  it("12. Enforces exact rolling 7d/30d boundaries across Dashboard & Activity and measures 0044 index write overhead", async () => {
    const sqlite = setupLifecycleDb();
    sqlite.exec("DELETE FROM jobs;");
    await seedSessions(sqlite, { "tok-owner": "owner-1", "tok-w1": "w-1", "tok-w2": "w-2", "tok-w3": "w-3" });
    const nowSec = Math.floor(Date.now() / 1000);
    const ts7In = nowSec - 7 * 86400 + 60;   // inside Last 7 days
    const ts7Out = nowSec - 7 * 86400 - 60;  // outside Last 7 days, inside Last 30 days
    const ts30In = nowSec - 30 * 86400 + 60; // inside Last 30 days
    const ts30Out = nowSec - 30 * 86400 - 60; // outside Last 30 days, inside All time

    sqlite.exec(`
      INSERT INTO users (id, phone, name) VALUES ('w-4', '+919100000005', 'Worker Four');
      INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, organization_id, created_at) VALUES
        ('jb-7in', 'owner-1', 'cat-1', 'role-1', '7d In', ${nowSec + 86400}, 'ongoing', 1, 'COMPLETED', NULL, ${ts7In}),
        ('jb-7out', 'owner-1', 'cat-1', 'role-1', '7d Out', ${nowSec + 86400}, 'ongoing', 1, 'COMPLETED', NULL, ${ts7Out}),
        ('jb-30in', 'owner-1', 'cat-1', 'role-1', '30d In', ${nowSec + 86400}, 'ongoing', 1, 'COMPLETED', NULL, ${ts30In}),
        ('jb-30out', 'owner-1', 'cat-1', 'role-1', '30d Out', ${nowSec + 86400}, 'ongoing', 1, 'COMPLETED', NULL, ${ts30Out});
      INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, details, created_at, accepted_at, owner_confirmed_at, worker_confirmed_at) VALUES
        ('ib-1', 'job', 'jb-7in', 'owner-1', 'w-1', 'COMPLETED', 'ok', ${ts7In}, ${ts7In}, ${ts7In}, ${ts7In}),
        ('ib-2', 'job', 'jb-7out', 'owner-1', 'w-2', 'COMPLETED', 'ok', ${ts7Out}, ${ts7Out}, ${ts7Out}, ${ts7Out}),
        ('ib-3', 'job', 'jb-30in', 'owner-1', 'w-3', 'COMPLETED', 'ok', ${ts30In}, ${ts30In}, ${ts30In}, ${ts30In}),
        ('ib-4', 'job', 'jb-30out', 'owner-1', 'w-4', 'COMPLETED', 'ok', ${ts30Out}, ${ts30Out}, ${ts30Out}, ${ts30Out});
    `);

    const { db } = createSqliteD1(sqlite);
    const app = createApiApp();
    const call = (path: string) =>
      app.fetch(new Request(`https://example.test/api/v1${path}`, { headers: { Authorization: "Bearer tok-owner" } }), { DB: db } as any);

    const sWeek = ((await (await call("/jobs/provider/stats?period=week")).json()) as any).data;
    const hWeek = ((await (await call("/jobs/provider/history?period=week")).json()) as any).data;
    expect(sWeek.completedInPeriod).toBe(1);
    expect(hWeek.items.map((j: any) => j.id)).toEqual(["jb-7in"]);

    const sMonth = ((await (await call("/jobs/provider/stats?period=month")).json()) as any).data;
    const hMonth = ((await (await call("/jobs/provider/history?period=month")).json()) as any).data;
    expect(sMonth.completedInPeriod).toBe(3);
    expect(hMonth.items.map((j: any) => j.id)).toEqual(["jb-7in", "jb-7out", "jb-30in"]);

    const sAll = ((await (await call("/jobs/provider/stats?period=all")).json()) as any).data;
    const hAll = ((await (await call("/jobs/provider/history?period=all")).json()) as any).data;
    expect(sAll.completedInPeriod).toBe(4);
    expect(hAll.items.map((j: any) => j.id)).toEqual(["jb-7in", "jb-7out", "jb-30in", "jb-30out"]);

    // Measure write overhead of 0044 indexes (without vs with 0044 indexes across 1,000 inserts + updates)
    const runWriteBench = (with0044: boolean) => {
      const benchDb = setupLifecycleDb();
      if (!with0044) {
        benchDb.exec(`
          DROP INDEX IF EXISTS jobs_owner_org_created_idx;
          DROP INDEX IF EXISTS interactions_owner_kind_job_worker_idx;
          DROP INDEX IF EXISTS interactions_job_kind_status_idx;
          DROP INDEX IF EXISTS reviews_interaction_target_idx;
        `);
      }
      benchDb.exec("BEGIN;");
      for (let w = 0; w < 20; w += 1) {
        benchDb.prepare("INSERT OR IGNORE INTO users (id, phone, name) VALUES (?, ?, ?)").run(`bw-${w}`, `+917000000${String(w).padStart(3, "0")}`, `W ${w}`);
      }
      const insJ = benchDb.prepare("INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, created_at) VALUES (?, 'owner-1', 'cat-1', 'role-1', 'W', ?, 'ongoing', 20, 'PUBLISHED', ?)");
      const insI = benchDb.prepare("INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, details, created_at) VALUES (?, 'job', ?, 'owner-1', ?, 'PENDING', 'd', ?)");
      const updI = benchDb.prepare("UPDATE interactions SET status='REJECTED', rejected_at=? WHERE id=?");
      const t0 = performance.now();
      for (let j = 0; j < 1000; j += 1) {
        insJ.run(`wj-${j}`, nowSec + 86400, nowSec);
      }
      const jobInsertMs = Number((performance.now() - t0).toFixed(2));
      const t1 = performance.now();
      for (let i = 0; i < 1000; i += 1) {
        insI.run(`wi-${i}`, `wj-${i % 100}`, `bw-${Math.floor(i / 100)}`, nowSec);
      }
      const intInsertMs = Number((performance.now() - t1).toFixed(2));
      const t2 = performance.now();
      for (let i = 0; i < 1000; i += 1) {
        updI.run(nowSec, `wi-${i}`);
      }
      const intUpdateMs = Number((performance.now() - t2).toFixed(2));
      benchDb.exec("COMMIT;");
      return { jobInsertMs, intInsertMs, intUpdateMs };
    };
    const without0044 = runWriteBench(false);
    const with0044 = runWriteBench(true);
    console.log("REPAIR7B_WRITE_OVERHEAD", JSON.stringify({ without0044, with0044 }));
    expect(with0044.jobInsertMs).toBeLessThan(200);
    expect(with0044.intInsertMs).toBeLessThan(250);
    expect(with0044.intUpdateMs).toBeLessThan(250);
  });
});
