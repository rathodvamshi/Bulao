import { createDefaultJobDraftV2 } from "@bulao/domain";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";
import { ApiError } from "../../mobile/src/api/client";
import {
  clearJobApplicationPipelineState,
  cancelJobApplication,
  submitJobApplication,
} from "../../mobile/src/api/jobApplications";
import { queryKeys } from "../../mobile/src/api/queryConfig";
import type { SeekerApplicationCounts } from "../../mobile/src/api/seekerApplications";
import { interactions } from "../src/modules/interactions/routes";
import { fetchPublicActiveJobsForProvider, jobRoutes } from "../src/modules/jobs/routes";
import { applyToJobV2Workflow } from "../src/modules/jobs/service";
import { hash } from "../src/modules/auth/session";
import { ApiError as BackendApiError } from "../src/middleware/errors";
import { Hono } from "hono";

function createCountingSqliteD1(sqlite: DatabaseSync) {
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

function setupJobAppSqlite(): DatabaseSync {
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
      phone_verified INTEGER NOT NULL DEFAULT 0,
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
      name TEXT NOT NULL,
      logo_url TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      uses_jobs INTEGER NOT NULL DEFAULT 1,
      deleted_at INTEGER
    );
    CREATE TABLE blocks (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, target_id TEXT NOT NULL);
    CREATE TABLE reviews (
      id TEXT PRIMARY KEY,
      interaction_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      stars INTEGER NOT NULL,
      body TEXT NOT NULL DEFAULT ''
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
    CREATE TABLE job_demos (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      interaction_id TEXT NOT NULL UNIQUE,
      owner_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      status TEXT NOT NULL,
      fee_mode TEXT NOT NULL,
      fee_paise INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      mode TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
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
    CREATE TABLE user_hidden_interaction_history (
      user_id TEXT NOT NULL,
      interaction_id TEXT NOT NULL,
      PRIMARY KEY (user_id, interaction_id)
    );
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
    CREATE TRIGGER notify_application_created AFTER INSERT ON interactions
    WHEN NEW.kind='job'
    BEGIN
      INSERT INTO notifications(id, user_id, type, title, message, data, read, created_at)
      VALUES(
        lower(hex(randomblob(16))),
        NEW.owner_id,
        'APPLICATION_CREATED',
        'New Job Application',
        'Someone applied to your job',
        json_object('jobId', NEW.job_id, 'interactionId', NEW.id, 'recipientRole', 'provider'),
        0,
        NEW.created_at
      );
    END;
    CREATE TRIGGER interaction_validate BEFORE INSERT ON interactions BEGIN
      SELECT CASE WHEN NEW.kind='job' AND NOT EXISTS(
        SELECT 1 FROM jobs WHERE id=NEW.job_id AND owner_id=NEW.owner_id AND status='PUBLISHED'
          AND (duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30)
          AND (SELECT COUNT(*) FROM interactions WHERE job_id=NEW.job_id AND kind='job' AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')) < workers
      ) THEN RAISE(ABORT,'JOB_UNAVAILABLE') END;
    END;
  `);

  const futureStart = Math.floor(Date.now() / 1000) + 86400;
  db.exec(`
    INSERT INTO users (id, phone, name, phone_verified) VALUES
      ('owner-1', '+919000000001', 'Owner One', 1),
      ('seeker-1', '+919000000002', 'Seeker One', 1),
      ('seeker-2', '+919000000003', 'Seeker Two', 1),
      ('blocked-1', '+919000000004', 'Blocked User', 1);
    INSERT INTO categories (id, kind, name, icon) VALUES ('cat-1', 'job', 'Home Tutors', '📚');
    INSERT INTO roles (id, category_id, name, icon) VALUES ('role-1', 'cat-1', 'Math Tutor', '📘');
    INSERT INTO blocks (id, user_id, target_id) VALUES ('blk-1', 'owner-1', 'blocked-1');
    INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, moderation_status)
      VALUES
        ('job-open', 'owner-1', 'cat-1', 'role-1', 'Class 10 Math Tutor', ${futureStart}, 'ongoing', 2, 'PUBLISHED', 'approved'),
        ('job-full', 'owner-1', 'cat-1', 'role-1', 'Filled Position', ${futureStart}, 'ongoing', 1, 'PUBLISHED', 'approved'),
        ('job-cancelled', 'owner-1', 'cat-1', 'role-1', 'Cancelled Job', ${futureStart}, 'ongoing', 1, 'CANCELLED', 'approved'),
        ('job-paused', 'owner-1', 'cat-1', 'role-1', 'Paused Job', ${futureStart}, 'ongoing', 1, 'PAUSED', 'approved'),
        ('job-expired', 'owner-1', 'cat-1', 'role-1', 'Expired Job', 1000, 'one', 1, 'PUBLISHED', 'approved'),
        ('job-assign', 'owner-1', 'cat-1', 'role-1', 'Multi Slot Tuition', ${futureStart}, 'ongoing', 2, 'PUBLISHED', 'approved');
    INSERT INTO job_assignments (id, job_id, assignment_key, title, required_tutors, hired_tutors, status)
      VALUES
        ('a-1', 'job-assign', 'slot-a', 'Physics', 1, 0, 'OPEN'),
        ('a-2', 'job-assign', 'slot-b', 'Chemistry', 1, 0, 'OPEN');
    INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, created_at)
      VALUES ('hire-existing', 'job', 'job-full', 'owner-1', 'seeker-2', 'ACCEPTED', 1700000010);
  `);
  const demoDraft = createDefaultJobDraftV2({
    subcategoryId: "school-tuition",
    location: { area: "Madhapur", address: "Road 12", city: "Hyderabad", isOnlineOnly: false },
  });
  demoDraft.requirementGroups[0]!.classId = "class-10";
  demoDraft.requirementGroups[0]!.boardId = "state-board";
  demoDraft.requirementGroups[0]!.subjectIds = ["mathematics"];
  demoDraft.demo = {
    offered: true,
    feeMode: "free",
    feePaise: 0,
    durationMinutes: 30,
    mode: "same_as_job",
    notes: "",
  };
  db.prepare("UPDATE jobs SET canonical_payload = ? WHERE id = 'job-assign'").run(JSON.stringify(demoDraft));
  return db;
}

function createTestApp(db: D1Database, authTokenMap: Record<string, string>) {
  const apiApp = new Hono<any>();
  apiApp.onError((err, c) => {
    if (err instanceof BackendApiError) {
      return c.json({ ok: false, error: { code: err.code, message: err.message } }, err.status as any);
    }
    if (err instanceof ZodError) {
      return c.json(
        { ok: false, error: { code: "VALIDATION_ERROR", message: err.issues[0]?.message || "Invalid input." } },
        400,
      );
    }
    return c.json({ ok: false, error: { code: "INTERNAL", message: String(err) } }, 500);
  });
  apiApp.route("/api/v1/jobs", jobRoutes);
  apiApp.route("/api/v1/applications", interactions);
  return {
    db,
    authTokenMap,
    app: apiApp,
  };
}

async function seedTokens(sqlite: DatabaseSync, tokens: Record<string, string>) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  for (const [token, userId] of Object.entries(tokens)) {
    const tokenHash = await hash(token);
    sqlite
      .prepare("INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)")
      .run(tokenHash, userId, exp);
  }
}

function createSeededQueryClient(scopeId: string, jobId: string, ownerId = "owner-1") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 120_000 } },
  });
  const baseJob: any = {
    id: jobId,
    ownerId,
    title: "Class 10 Math Tutor",
    area: "Madhapur",
    startsAt: Math.floor(Date.now() / 1000) + 86400,
    workers: 2,
    acceptedCount: 0,
    remainingWorkers: 2,
    applicantCount: 0,
    payPaise: 50000,
    payUnit: "day",
    details: "",
    status: "PUBLISHED",
    myApplication: null,
  };
  qc.setQueryData(queryKeys.nearbyJobs(scopeId, "17.44:78.39", 5, null, ""), {
    pages: [{ items: [baseJob], nextCursor: null }],
    pageParams: [undefined],
  });
  qc.setQueryData(queryKeys.jobDetail(jobId, scopeId), { ...baseJob });
  qc.setQueryData(["profile", ownerId, scopeId, "", "", "", "", ""], {
    id: ownerId,
    name: "Owner One",
    activeJobs: [
      {
        id: jobId,
        ownerId,
        title: "Class 10 Math Tutor",
        area: "Madhapur",
        startsAt: baseJob.startsAt,
        workers: 2,
        acceptedCount: 0,
        remainingWorkers: 2,
        applicantCount: 0,
        payPaise: 50000,
        payUnit: "day",
        status: "PUBLISHED",
        myApplicationId: null,
        myApplicationStatus: null,
      },
    ],
  });
  qc.setQueryData<SeekerApplicationCounts>(queryKeys.seekerApplicationCounts(scopeId), {
    all: 0,
    PENDING: 0,
    ACCEPTED: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  });
  return qc;
}

describe("Repair 7A: Unified Job Application Pipeline & Cache Consistency", () => {
  beforeEach(() => {
    clearJobApplicationPipelineState();
  });

  afterEach(() => {
    clearJobApplicationPipelineState();
    vi.restoreAllMocks();
  });

  it("1 & 2. Deduplicates rapid double-apply and simultaneous cross-screen apply into 1 HTTP call and 1 DB row", async () => {
    const sqlite = setupJobAppSqlite();
    await seedTokens(sqlite, { "tok-seeker-1": "seeker-1" });
    const { db } = createCountingSqliteD1(sqlite);
    const { app } = createTestApp(db, { "tok-seeker-1": "seeker-1" });

    const scopeA = "u:seeker-1";
    const qc = createSeededQueryClient(scopeA, "job-open");
    let httpApplyCalls = 0;

    const postApply = async (jobId: string, body?: any) => {
      httpApplyCalls += 1;
      const res = await app.fetch(
        new Request(`https://example.test/api/v1/jobs/${jobId}/apply`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer tok-seeker-1",
          },
          body: JSON.stringify(body ?? {}),
        }),
        { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
      );
      const json = (await res.json()) as any;
      if (!res.ok) throw new ApiError(json.error?.message || "Failed", json.error?.code || "ERR", undefined, undefined, res.status);
      return json.data;
    };

    // Simulate rapid double-tap + simultaneous apply across Find Work, Job Details, and Public Profile
    const [r1, r2, r3] = await Promise.all([
      submitJobApplication({ queryClient: qc, scopeId: scopeA, expectedUserId: "seeker-1", jobId: "job-open", ownerId: "owner-1", postApply }),
      submitJobApplication({ queryClient: qc, scopeId: scopeA, expectedUserId: "seeker-1", jobId: "job-open", ownerId: "owner-1", postApply }),
      submitJobApplication({ queryClient: qc, scopeId: scopeA, expectedUserId: "seeker-1", jobId: "job-open", ownerId: "owner-1", postApply }),
    ]);

    expect(httpApplyCalls).toBe(1);
    expect(r1.id).toBe(r2.id);
    expect(r2.id).toBe(r3.id);

    const dbCount = sqlite.prepare("SELECT COUNT(*) AS cnt FROM interactions WHERE job_id='job-open' AND worker_id='seeker-1'").get() as { cnt: number };
    expect(dbCount.cnt).toBe(1);

    // Verify all cached screens hold the real server ID (no temp/optimistic placeholder left) and applicantCount = 1
    const detail = qc.getQueryData<any>(queryKeys.jobDetail("job-open", scopeA));
    expect(detail?.myApplication).toEqual({ id: r1.id, status: "PENDING", assignmentKey: null });
    expect(detail?.applicantCount).toBe(1);

    const nearby = qc.getQueryData<any>(queryKeys.nearbyJobs(scopeA, "17.44:78.39", 5, null, ""));
    expect(nearby?.pages?.[0]?.items?.[0]?.myApplication).toEqual({ id: r1.id, status: "PENDING", assignmentKey: null });
    expect(nearby?.pages?.[0]?.items?.[0]?.applicantCount).toBe(1);

    const profile = qc.getQueryData<any>(["profile", "owner-1", scopeA, "", "", "", "", ""]);
    expect(profile?.activeJobs?.[0]?.myApplicationId).toBe(r1.id);
    expect(profile?.activeJobs?.[0]?.myApplicationStatus).toBe("PENDING");
    expect(profile?.activeJobs?.[0]?.applicantCount).toBe(1);
  });

  it("3 & 4 & 5. Saves selected assignmentKey + demo row, blocks owner/full/cancelled/paused/expired/blocked jobs with minimal SQL queries", async () => {
    const sqlite = setupJobAppSqlite();
    const { db, executedSql } = createCountingSqliteD1(sqlite);

    // Assignment + demo offer saves exact slot-b + creates REQUESTED job_demos
    executedSql.length = 0;
    const assignRes = await applyToJobV2Workflow(db, "job-assign", "seeker-1", {
      assignmentIds: ["slot-b"],
      acknowledgedDemoTerms: true,
    });
    expect(assignRes).toMatchObject({
      status: "PENDING",
      jobId: "job-assign",
      assignmentKey: "slot-b",
      demoOffered: true,
    });
    const row = sqlite.prepare("SELECT assignment_key, demo_status FROM interactions WHERE id=?").get(assignRes.id) as any;
    expect(row.assignment_key).toBe("slot-b");
    expect(row.demo_status).toBe("REQUESTED");
    // Consolidated single SELECT for job+moderation+role+block+capacity, plus assignments, insert, and 2 demo queries = 5 SQL queries total
    const selectJobsCount = executedSql.filter((s) => s.includes("FROM jobs")).length;
    expect(selectJobsCount).toBe(1);

    // Owner self-application blocked both locally (0 HTTP) and server-side (400 SELF_APPLICATION)
    const qc = createSeededQueryClient("u:owner-1", "job-open", "owner-1");
    let selfPostCalls = 0;
    await expect(
      submitJobApplication({
        queryClient: qc,
        scopeId: "u:owner-1",
        expectedUserId: "owner-1",
        jobId: "job-open",
        ownerId: "owner-1",
        postApply: async () => {
          selfPostCalls += 1;
          return { id: "x" };
        },
      }),
    ).rejects.toThrow(/owner/i);
    expect(selfPostCalls).toBe(0);
    await expect(applyToJobV2Workflow(db, "job-open", "owner-1", {})).rejects.toMatchObject({
      code: "SELF_APPLICATION",
      status: 400,
    });

    // Blocked user cleanly gets 403 INTERACTION_UNAVAILABLE before insert
    await expect(applyToJobV2Workflow(db, "job-open", "blocked-1", {})).rejects.toMatchObject({
      code: "INTERACTION_UNAVAILABLE",
      status: 403,
    });

    // Full / Cancelled / Paused / Expired jobs all cleanly reject 409 JOB_NOT_AVAILABLE
    for (const closedJobId of ["job-full", "job-cancelled", "job-paused", "job-expired"]) {
      await expect(applyToJobV2Workflow(db, closedJobId, "seeker-1", {})).rejects.toMatchObject({
        code: "JOB_NOT_AVAILABLE",
        status: 409,
      });
    }
  });

  it("6 & 7. Recovers cleanly from timeout-after-commit without duplicating, and rolls back cleanly on real failure", async () => {
    const sqlite = setupJobAppSqlite();
    await seedTokens(sqlite, { "tok-seeker-1": "seeker-1" });
    const { db } = createCountingSqliteD1(sqlite);
    const { app } = createTestApp(db, { "tok-seeker-1": "seeker-1" });

    const scopeA = "u:seeker-1";
    const qc = createSeededQueryClient(scopeA, "job-open");
    let getJobCalls = 0;

    // Timeout AFTER server committed row in SQLite
    const timeoutAfterCommit = await submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-open",
      ownerId: "owner-1",
      postApply: async (jobId) => {
        await app.fetch(
          new Request(`https://example.test/api/v1/jobs/${jobId}/apply`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer tok-seeker-1" },
            body: "{}",
          }),
          { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
        );
        throw new ApiError("Request timed out", "REQUEST_TIMEOUT");
      },
      fetchJobDetail: async (jobId) => {
        getJobCalls += 1;
        const res = await app.fetch(
          new Request(`https://example.test/api/v1/jobs/${jobId}`, {
            headers: { Authorization: "Bearer tok-seeker-1" },
          }),
          { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
        );
        const json = (await res.json()) as any;
        return json.data;
      },
    });

    expect(timeoutAfterCommit.recoveredFromTimeout).toBe(true);
    expect(timeoutAfterCommit.status).toBe("PENDING");
    expect(getJobCalls).toBe(1);
    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-open", scopeA))?.myApplication).toEqual({
      id: timeoutAfterCommit.id,
      status: "PENDING",
      assignmentKey: null,
    });
    expect(qc.getQueryData<SeekerApplicationCounts>(queryKeys.seekerApplicationCounts(scopeA))?.PENDING).toBe(1);

    // Retry after recovery must be blocked locally cleanly without hitting server
    let retryPostCalls = 0;
    await expect(
      submitJobApplication({
        queryClient: qc,
        scopeId: scopeA,
        expectedUserId: "seeker-1",
        jobId: "job-open",
        ownerId: "owner-1",
        postApply: async () => {
          retryPostCalls += 1;
          return { id: "dup" };
        },
      }),
    ).rejects.toThrow(/already applied/i);
    expect(retryPostCalls).toBe(0);

    // Genuine failure on fresh job rolls back all caches identically
    const qcFail = createSeededQueryClient(scopeA, "job-assign");
    await expect(
      submitJobApplication({
        queryClient: qcFail,
        scopeId: scopeA,
        expectedUserId: "seeker-1",
        jobId: "job-assign",
        ownerId: "owner-1",
        postApply: async () => {
          throw new ApiError("Server unavailable", "SERVER_ERROR", undefined, undefined, 500);
        },
      }),
    ).rejects.toThrow(/unavailable/i);

    expect(qcFail.getQueryData<any>(queryKeys.jobDetail("job-assign", scopeA))?.myApplication).toBeNull();
    expect(qcFail.getQueryData<any>(queryKeys.jobDetail("job-assign", scopeA))?.applicantCount).toBe(0);
    expect(qcFail.getQueryData<any>(queryKeys.nearbyJobs(scopeA, "17.44:78.39", 5, null, ""))?.pages?.[0]?.items?.[0]?.myApplication).toBeNull();
    expect(qcFail.getQueryData<SeekerApplicationCounts>(queryKeys.seekerApplicationCounts(scopeA))?.PENDING).toBe(0);
  });

  it("8 & 10 & 11. Cancel -> reapply updates all screens consistently, uses real myApplicationId, and produces zero extra refetches", async () => {
    const sqlite = setupJobAppSqlite();
    await seedTokens(sqlite, { "tok-seeker-1": "seeker-1" });
    const { db } = createCountingSqliteD1(sqlite);
    const { app } = createTestApp(db, { "tok-seeker-1": "seeker-1" });

    // Worker tries Job A twice (cancel + reapply) and Job B once -> 3 rows, 1 unique worker, 2 unique (job_id, worker_id) pairs
    await db.prepare(
      "INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, moderation_status) VALUES ('job-b', 'owner-1', 'cat-1', 'role-1', 'Science Tutor', ?, 'ongoing', 1, 'PUBLISHED', 'approved')",
    ).bind(Math.floor(Date.now() / 1000) + 86400).run();

    const scopeA = "u:seeker-1";
    const qc = createSeededQueryClient(scopeA, "job-open");

    let nearbyFetchCount = 0;
    let detailFetchCount = 0;
    let profileFetchCount = 0;
    let hiddenAppsFetchCount = 0;

    // Simulate active observers for nearby, detail, profile; hidden inactive observer for seeker-applications
    const unsubNearby = qc.getQueryCache().subscribe((ev) => {
      if (ev.type === "updated" && ev.action.type === "fetch") {
        const head = String(ev.query.queryKey[0]);
        if (head === "jobs-nearby") nearbyFetchCount += 1;
        if (head === "job") detailFetchCount += 1;
        if (head === "profile") profileFetchCount += 1;
        if (head === "seeker-applications") hiddenAppsFetchCount += 1;
      }
    });

    const postApply = async (jobId: string, body?: any) => {
      const res = await app.fetch(
        new Request(`https://example.test/api/v1/jobs/${jobId}/apply`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok-seeker-1" },
          body: JSON.stringify(body ?? {}),
        }),
        { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
      );
      return ((await res.json()) as any).data;
    };
    const postCancel = async (interactionId: string, reason: string) => {
      const res = await app.fetch(
        new Request(`https://example.test/api/v1/applications/${interactionId}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok-seeker-1" },
          body: JSON.stringify({ action: "cancel", reason }),
        }),
        { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
      );
      return ((await res.json()) as any).data;
    };

    const firstApply = await submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-open",
      ownerId: "owner-1",
      postApply,
    });

    // Public profile endpoint returns the real interaction ID, never synthetic app-${jobId}
    const activeProviderJobs = await fetchPublicActiveJobsForProvider(db, "owner-1", "seeker-1");
    const matchingPublicJob = activeProviderJobs.find((j: any) => j.id === "job-open");
    expect(matchingPublicJob?.myApplicationId).toBe(firstApply.id);
    expect(matchingPublicJob?.myApplicationStatus).toBe("PENDING");

    // Cancel application via unified pipeline
    await cancelJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      interactionId: firstApply.id,
      jobId: "job-open",
      previousStatus: "PENDING",
      reason: "Schedule conflict",
      postCancel,
    });

    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-open", scopeA))?.myApplication).toEqual({
      id: firstApply.id,
      status: "CANCELLED_BY_SEEKER",
    });
    expect(qc.getQueryData<any>(["profile", "owner-1", scopeA, "", "", "", "", ""])?.activeJobs?.[0]?.myApplicationStatus).toBe("CANCELLED_BY_SEEKER");
    expect(qc.getQueryData<SeekerApplicationCounts>(queryKeys.seekerApplicationCounts(scopeA))?.CANCELLED).toBe(1);

    // Reapply cleanly succeeds with a new real interaction ID and syncs every cache
    const secondApply = await submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-open",
      ownerId: "owner-1",
      postApply,
    });
    expect(secondApply.id).not.toBe(firstApply.id);

    // Worker 1 also applies once to Job B
    await submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-b",
      ownerId: "owner-1",
      postApply,
    });

    // Total interaction rows = 3 (historical row preserved), distinct workers = 1, unique (job_id, worker_id) = 2
    const rowCount = sqlite.prepare("SELECT COUNT(*) AS cnt FROM interactions WHERE worker_id='seeker-1' AND owner_id='owner-1'").get() as { cnt: number };
    expect(rowCount.cnt).toBe(3);

    // /jobs/provider/stats counts 2 unique (job_id, worker_id) responses, NOT 3
    await seedTokens(sqlite, { "tok-owner-1": "owner-1" });
    const statsRes = await app.fetch(
      new Request("https://example.test/api/v1/jobs/provider/stats?period=month", {
        headers: { Authorization: "Bearer tok-owner-1" },
      }),
      { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
    );
    const statsBody = (await statsRes.json()) as any;
    expect(statsBody.data.interested).toBe(2);
    expect(statsBody.data.pendingResponses).toBe(2);

    const activeProviderAfterReapply = await fetchPublicActiveJobsForProvider(db, "owner-1", "seeker-1");
    const openPublic = activeProviderAfterReapply.find((j: any) => j.id === "job-open");
    expect(openPublic?.myApplicationId).toBe(secondApply.id);
    expect(openPublic?.applicantCount).toBe(1);
    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-open", scopeA))?.myApplication?.id).toBe(secondApply.id);
    expect(qc.getQueryData<any>(queryKeys.nearbyJobs(scopeA, "17.44:78.39", 5, null, ""))?.pages?.[0]?.items?.[0]?.myApplication?.id).toBe(secondApply.id);

    // Zero redundant refetches on cached nearby/detail/profile & zero inactive seeker-applications fetches
    expect(nearbyFetchCount).toBe(0);
    expect(detailFetchCount).toBe(0);
    expect(profileFetchCount).toBe(0);
    expect(hiddenAppsFetchCount).toBe(0);
    unsubNearby();
  });

  it("12. Surgical concurrent rollback: Job A fails after Job B succeeds without clobbering Job B across any screen or counts", async () => {
    const scopeA = "u:seeker-1";
    const qc = createSeededQueryClient(scopeA, "job-a");
    const jobB = {
      id: "job-b",
      ownerId: "owner-1",
      title: "Science Tutor",
      area: "Madhapur",
      startsAt: Math.floor(Date.now() / 1000) + 86400,
      workers: 2,
      acceptedCount: 0,
      remainingWorkers: 2,
      applicantCount: 0,
      payPaise: 50000,
      payUnit: "day",
      details: "",
      status: "PUBLISHED",
      myApplication: null,
    } as any;
    qc.setQueryData(queryKeys.nearbyJobs(scopeA, "17.44:78.39", 5, null, ""), (old: any) => ({
      ...old,
      pages: [{ items: [...old.pages[0].items, jobB], nextCursor: null }],
    }));
    qc.setQueryData(queryKeys.jobDetail("job-b", scopeA), { ...jobB });
    qc.setQueryData(["profile", "owner-1", scopeA, "", "", "", "", ""], (old: any) => ({
      ...old,
      activeJobs: [...old.activeJobs, { ...jobB, myApplicationId: null, myApplicationStatus: null }],
    }));

    let rejectJobA!: (err: unknown) => void;
    const jobAPromise = new Promise<any>((_res, rej) => {
      rejectJobA = rej;
    });

    const pA = submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-a",
      ownerId: "owner-1",
      postApply: () => jobAPromise,
    });

    // Immediately apply to Job B -> Job B succeeds first
    const resB = await submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-b",
      ownerId: "owner-1",
      postApply: async () => ({ id: "app-b-real", status: "PENDING" }),
    });
    expect(resB.id).toBe("app-b-real");

    // Job A fails afterward -> must roll back ONLY Job A and preserve Job B + count=1
    rejectJobA(new ApiError("This job is no longer accepting applications.", "JOB_NOT_AVAILABLE", undefined, undefined, 409));
    await expect(pA).rejects.toThrow(/no longer accepting/i);

    const nearbyItems = qc.getQueryData<any>(queryKeys.nearbyJobs(scopeA, "17.44:78.39", 5, null, ""))?.pages?.[0]?.items;
    expect(nearbyItems?.find((j: any) => j.id === "job-a")?.myApplication).toBeNull();
    expect(nearbyItems?.find((j: any) => j.id === "job-a")?.applicantCount).toBe(0);
    expect(nearbyItems?.find((j: any) => j.id === "job-b")?.myApplication).toMatchObject({ id: "app-b-real", status: "PENDING" });
    expect(nearbyItems?.find((j: any) => j.id === "job-b")?.applicantCount).toBe(1);

    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-a", scopeA))?.myApplication).toBeNull();
    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-b", scopeA))?.myApplication).toMatchObject({ id: "app-b-real", status: "PENDING" });

    const profileJobs = qc.getQueryData<any>(["profile", "owner-1", scopeA, "", "", "", "", ""])?.activeJobs;
    expect(profileJobs?.find((j: any) => j.id === "job-a")?.myApplicationStatus).toBeNull();
    expect(profileJobs?.find((j: any) => j.id === "job-b")?.myApplicationId).toBe("app-b-real");
    expect(qc.getQueryData<SeekerApplicationCounts>(queryKeys.seekerApplicationCounts(scopeA))).toMatchObject({
      all: 1,
      PENDING: 1,
    });
  });

  it("13. Enforces assignment integrity, distinguishes 409 errors, verifies timeout assignment match, and handles 2 concurrent independent clients", async () => {
    const sqlite = setupJobAppSqlite();
    await seedTokens(sqlite, {
      "tok-seeker-1": "seeker-1",
      "tok-seeker-2": "seeker-2",
      "tok-owner-1": "owner-1",
    });
    const { db } = createCountingSqliteD1(sqlite);
    const { app } = createTestApp(db, {});
    const scopeA = "u:seeker-1";

    // A) Backend rejects missing assignment on multi-slot job (422 ASSIGNMENT_REQUIRED) and demo refusal (422 DEMO_ACKNOWLEDGEMENT_REQUIRED)
    await expect(applyToJobV2Workflow(db, "job-assign", "seeker-1", {})).rejects.toMatchObject({
      code: "ASSIGNMENT_REQUIRED",
      status: 422,
    });
    await expect(
      applyToJobV2Workflow(db, "job-assign", "seeker-1", {
        assignmentIds: ["slot-a"],
        acknowledgedDemoTerms: false,
      }),
    ).rejects.toMatchObject({
      code: "DEMO_ACKNOWLEDGEMENT_REQUIRED",
      status: 422,
    });

    // B) Concurrent same-user calls for slot-a and slot-b do not silently substitute slot-a for slot-b
    const qcAssign = createSeededQueryClient(scopeA, "job-assign");
    let resolveSlotA!: (v: any) => void;
    let slotAPostCalls = 0;
    const pSlotA = submitJobApplication({
      queryClient: qcAssign,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      jobId: "job-assign",
      ownerId: "owner-1",
      input: { assignmentIds: ["slot-a"], acknowledgedDemoTerms: true },
      postApply: () => {
        slotAPostCalls += 1;
        return new Promise((r) => {
          resolveSlotA = r;
        });
      },
    });
    await expect(
      submitJobApplication({
        queryClient: qcAssign,
        scopeId: scopeA,
        expectedUserId: "seeker-1",
        jobId: "job-assign",
        ownerId: "owner-1",
        input: { assignmentIds: ["slot-b"], acknowledgedDemoTerms: true },
      }),
    ).rejects.toMatchObject({ code: "CONCURRENT_APPLICATION_CONFLICT" });
    resolveSlotA({ id: "app-slot-a", status: "PENDING", assignmentKey: "slot-a", demoOffered: true });
    await pSlotA;
    expect(slotAPostCalls).toBe(1);

    // C) JOB_NOT_AVAILABLE (409) does NOT trigger verification GET /jobs/:id; rolls back immediately
    const qcClosed = createSeededQueryClient(scopeA, "job-cancelled");
    let verifyGetCalls = 0;
    await expect(
      submitJobApplication({
        queryClient: qcClosed,
        scopeId: scopeA,
        expectedUserId: "seeker-1",
        jobId: "job-cancelled",
        ownerId: "owner-1",
        postApply: async () => {
          throw new ApiError("This job is no longer accepting applications.", "JOB_NOT_AVAILABLE", undefined, undefined, 409);
        },
        fetchJobDetail: async () => {
          verifyGetCalls += 1;
          return {} as any;
        },
      }),
    ).rejects.toMatchObject({ code: "JOB_NOT_AVAILABLE" });
    expect(verifyGetCalls).toBe(0);

    // D) Two independent clients simultaneously applying on different slots + Reject -> Reapply -> Complete flow
    const callAs = (token: string, path: string, body: any) =>
      app.fetch(
        new Request(`https://example.test/api/v1${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
      );

    const [c1, c2] = await Promise.all([
      callAs("tok-seeker-1", "/jobs/job-assign/apply", { assignmentIds: ["slot-a"], acknowledgedDemoTerms: true }),
      callAs("tok-seeker-2", "/jobs/job-assign/apply", { assignmentIds: ["slot-b"], acknowledgedDemoTerms: true }),
    ]);
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);
    const b1 = (await c1.json()) as any;
    const b2 = (await c2.json()) as any;
    expect(b1.data.assignmentKey).toBe("slot-a");
    expect(b2.data.assignmentKey).toBe("slot-b");

    // E) Timeout recovery detects assignment mismatch: seeker-1 already has active slot-a, tries slot-b & times out
    const qcMismatch = createSeededQueryClient(scopeA, "job-assign");
    await expect(
      submitJobApplication({
        queryClient: qcMismatch,
        scopeId: scopeA,
        expectedUserId: "seeker-1",
        jobId: "job-assign",
        ownerId: "owner-1",
        input: { assignmentIds: ["slot-b"], acknowledgedDemoTerms: true },
        postApply: async () => {
          throw new ApiError("Request timed out", "REQUEST_TIMEOUT");
        },
        fetchJobDetail: async (jobId) => {
          const res = await app.fetch(
            new Request(`https://example.test/api/v1/jobs/${jobId}`, {
              headers: { Authorization: "Bearer tok-seeker-1" },
            }),
            { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
          );
          return ((await res.json()) as any).data;
        },
      }),
    ).rejects.toMatchObject({ code: "APPLICATION_EXISTS" });

    // F) Same user hitting backend simultaneously from two independent devices/clients -> 1 succeeds (200), 1 blocked (409 APPLICATION_EXISTS)
    const [dupClient1, dupClient2] = await Promise.all([
      callAs("tok-seeker-1", "/jobs/job-open/apply", {}),
      callAs("tok-seeker-1", "/jobs/job-open/apply", {}),
    ]);
    expect([dupClient1.status, dupClient2.status].sort()).toEqual([200, 409]);

    // G) Reject -> Reapply -> Accept -> Two-Party Confirm -> COMPLETED lifecycle
    const rej = await callAs("tok-owner-1", `/applications/${b1.data.id}/action`, { action: "reject" });
    expect(rej.status).toBe(200);
    const reapplyAfterReject = await callAs("tok-seeker-1", "/jobs/job-assign/apply", {
      assignmentIds: ["slot-b"],
      acknowledgedDemoTerms: true,
    });
    expect(reapplyAfterReject.status).toBe(200);
    const reapplyJson = (await reapplyAfterReject.json()) as any;
    const newAppId = reapplyJson.data.id;

    // Cancel slot-b hire from seeker-2 first so slot-b is open, or accept seeker-1 on open slot-a via new app:
    // Note: seeker-2 holds slot-b (PENDING only, not hired yet!), so accepting seeker-1 on slot-b succeeds cleanly
    const acc = await callAs("tok-owner-1", `/applications/${newAppId}/action`, { action: "accept" });
    expect(acc.status).toBe(200);
    const confW = await callAs("tok-seeker-1", `/applications/${newAppId}/action`, { action: "confirm" });
    expect(confW.status).toBe(200);
    const confO = await callAs("tok-owner-1", `/applications/${newAppId}/action`, { action: "confirm" });
    expect(confO.status).toBe(200);
    const finalRow = sqlite.prepare("SELECT status FROM interactions WHERE id=?").get(newAppId) as { status: string };
    expect(finalRow.status).toBe("COMPLETED");
  });

  it("9. Prevents stale cache corruption when account switches during an in-flight apply request", async () => {
    const scopeA = "u:seeker-1";
    const scopeB = "u:seeker-2";
    const qc = createSeededQueryClient(scopeA, "job-open");
    qc.setQueryData(queryKeys.jobDetail("job-open", scopeB), {
      id: "job-open",
      ownerId: "owner-1",
      status: "PUBLISHED",
      applicantCount: 0,
      myApplication: null,
    });

    let activeScope = scopeA;
    let activeUser: string | null = "seeker-1";
    let resolveServer!: (v: { id: string; status: string }) => void;
    const serverPromise = new Promise<{ id: string; status: string }>((r) => {
      resolveServer = r;
    });

    const pendingReq = submitJobApplication({
      queryClient: qc,
      scopeId: scopeA,
      expectedUserId: "seeker-1",
      getCurrentScopeId: () => activeScope,
      getCurrentUserId: () => activeUser,
      jobId: "job-open",
      ownerId: "owner-1",
      postApply: () => serverPromise,
    });

    // Switch account mid-flight (just like _layout.tsx on logout/login)
    activeScope = scopeB;
    activeUser = "seeker-2";
    clearJobApplicationPipelineState();
    resolveServer({ id: "app-user-a-delayed", status: "PENDING" });

    await expect(pendingReq).rejects.toThrow();

    // User B's cache must remain completely untouched
    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-open", scopeB))?.myApplication).toBeNull();
    // User A's cache still only had pre-switch optimistic write or nothing from delayed resolution
    expect(qc.getQueryData<any>(queryKeys.jobDetail("job-open", scopeA))?.myApplication?.id).not.toBe("app-user-a-delayed");
  });

  it("14. Demo acknowledgement integrity: rejects omitted/null/false/invalid values, requires explicit true only when demo is offered, and exposes demo terms on all public endpoints", async () => {
    const sqlite = setupJobAppSqlite();
    await seedTokens(sqlite, { "tok-seeker-1": "seeker-1", "tok-seeker-2": "seeker-2" });
    const { db } = createCountingSqliteD1(sqlite);
    const { app } = createTestApp(db, {});

    const callApply = (token: string, jobId: string, body: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1/jobs/${jobId}/apply`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
      );

    // Public profile endpoint & job detail endpoint both project demo terms so all 3 UI entry points show demo notice before confirmation
    const profileJobs = await fetchPublicActiveJobsForProvider(db, "owner-1", "seeker-1");
    const assignPublic = profileJobs.find((j: any) => j.id === "job-assign");
    expect(assignPublic?.v2?.demo?.offered).toBe(true);
    expect(assignPublic?.v2?.presentation?.demoLabel).toBeTruthy();

    const detailRes = await app.fetch(
      new Request("https://example.test/api/v1/jobs/job-assign", {
        headers: { Authorization: "Bearer tok-seeker-1" },
      }),
      { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
    );
    const detailJson = (await detailRes.json()) as any;
    expect(detailJson.data?.v2?.demo?.offered).toBe(true);

    // For demo-offered job (`job-assign`), omitted / false / null / invalid must all be rejected with zero DB side effects
    const omittedRes = await callApply("tok-seeker-1", "job-assign", { assignmentIds: ["slot-a"] });
    expect(omittedRes.status).toBe(422);
    expect(((await omittedRes.json()) as any).error.code).toBe("DEMO_ACKNOWLEDGEMENT_REQUIRED");

    const falseRes = await callApply("tok-seeker-1", "job-assign", {
      assignmentIds: ["slot-a"],
      acknowledgedDemoTerms: false,
    });
    expect(falseRes.status).toBe(422);
    expect(((await falseRes.json()) as any).error.code).toBe("DEMO_ACKNOWLEDGEMENT_REQUIRED");

    const nullRes = await callApply("tok-seeker-1", "job-assign", {
      assignmentIds: ["slot-a"],
      acknowledgedDemoTerms: null,
    });
    expect(nullRes.status).toBe(400);
    expect(((await nullRes.json()) as any).error.code).toBe("VALIDATION_ERROR");

    const invalidTypeRes = await callApply("tok-seeker-1", "job-assign", {
      assignmentIds: ["slot-a"],
      acknowledgedDemoTerms: "true",
    });
    expect(invalidTypeRes.status).toBe(400);
    expect(((await invalidTypeRes.json()) as any).error.code).toBe("VALIDATION_ERROR");

    // Zero interactions / demos / notifications created before explicit acknowledgement
    expect(
      (sqlite.prepare("SELECT COUNT(*) AS cnt FROM interactions WHERE job_id='job-assign'").get() as { cnt: number }).cnt,
    ).toBe(0);
    expect(
      (sqlite.prepare("SELECT COUNT(*) AS cnt FROM job_demos WHERE job_id='job-assign'").get() as { cnt: number }).cnt,
    ).toBe(0);

    // Explicit acknowledgedDemoTerms: true succeeds cleanly and writes 1 interaction + 1 demo + 1 notification
    const okRes = await callApply("tok-seeker-1", "job-assign", {
      assignmentIds: ["slot-a"],
      acknowledgedDemoTerms: true,
    });
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as any;
    expect(okBody.data.demoOffered).toBe(true);
    expect(okBody.data.assignmentKey).toBe("slot-a");

    // Normal non-demo job (`job-open`) succeeds normally with omitted OR false OR true acknowledgement
    const nonDemoOmitted = await callApply("tok-seeker-1", "job-open", {});
    expect(nonDemoOmitted.status).toBe(200);
    const nonDemoFalse = await callApply("tok-seeker-2", "job-open", { acknowledgedDemoTerms: false });
    expect(nonDemoFalse.status).toBe(200);
  });

  it("15. Independent client concurrency (bypassing mobile lock): verifies same-assignment, different-assignment, notification/demo uniqueness & exact SQL query counts", async () => {
    const sqlite = setupJobAppSqlite();
    const futureStart = Math.floor(Date.now() / 1000) + 86400;
    const demoDraft = JSON.parse(
      (sqlite.prepare("SELECT canonical_payload FROM jobs WHERE id='job-assign'").get() as any).canonical_payload,
    );
    sqlite.exec(`
      INSERT INTO jobs (id, owner_id, category_id, role_id, title, starts_at, duration, workers, status, moderation_status)
        VALUES ('job-assign-diff', 'owner-1', 'cat-1', 'role-1', 'Dual Slot Demo Job', ${futureStart}, 'ongoing', 2, 'PUBLISHED', 'approved');
      INSERT INTO job_assignments (id, job_id, assignment_key, title, required_tutors, hired_tutors, status)
        VALUES
          ('d-1', 'job-assign-diff', 'slot-a', 'Physics', 1, 0, 'OPEN'),
          ('d-2', 'job-assign-diff', 'slot-b', 'Chemistry', 1, 0, 'OPEN');
    `);
    sqlite.prepare("UPDATE jobs SET canonical_payload = ? WHERE id = 'job-assign-diff'").run(JSON.stringify(demoDraft));

    // Seed two independent session tokens for seeker-1 (Device A & Device B), plus seeker-2 & owner-1
    await seedTokens(sqlite, {
      "tok-s1-devA": "seeker-1",
      "tok-s1-devB": "seeker-1",
      "tok-s2": "seeker-2",
      "tok-owner": "owner-1",
    });
    const { db, executedSql } = createCountingSqliteD1(sqlite);
    const { app } = createTestApp(db, {});

    const rawPost = (token: string, jobId: string, body: unknown) =>
      app.fetch(
        new Request(`https://example.test/api/v1/jobs/${jobId}/apply`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
      );

    // Measure exact total SQL queries on a clean non-demo application
    executedSql.length = 0;
    const singleNormalRes = await rawPost("tok-s2", "job-open", {});
    expect(singleNormalRes.status).toBe(200);
    // Auth identify (1) + rateLimit (1) + consolidated job/mod/role/block/capacity check (1) + fetchJobAssignments (1) + INSERT interactions (1) = 5 SQL queries
    expect(executedSql).toHaveLength(5);

    // A) Same user on 2 independent devices applying simultaneously to the SAME assignment (`slot-a`)
    const [sameA, sameB] = await Promise.all([
      rawPost("tok-s1-devA", "job-assign", { assignmentIds: ["slot-a"], acknowledgedDemoTerms: true }),
      rawPost("tok-s1-devB", "job-assign", { assignmentIds: ["slot-a"], acknowledgedDemoTerms: true }),
    ]);
    expect([sameA.status, sameB.status].sort()).toEqual([200, 409]);
    const sameAppCount = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM interactions WHERE job_id='job-assign' AND worker_id='seeker-1'").get() as { cnt: number }).cnt;
    const sameDemoCount = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM job_demos WHERE job_id='job-assign' AND worker_id='seeker-1'").get() as { cnt: number }).cnt;
    const sameNotifCount = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE type='APPLICATION_CREATED' AND json_extract(data, '$.jobId')='job-assign'").get() as { cnt: number }).cnt;
    expect(sameAppCount).toBe(1);
    expect(sameDemoCount).toBe(1);
    expect(sameNotifCount).toBe(1);

    // B) Same user on 2 independent devices applying simultaneously to DIFFERENT assignments (`slot-a` vs `slot-b`) on `job-assign-diff`
    const [diffSlot1, diffSlot2] = await Promise.all([
      rawPost("tok-s1-devA", "job-assign-diff", { assignmentIds: ["slot-a"], acknowledgedDemoTerms: true }),
      rawPost("tok-s1-devB", "job-assign-diff", { assignmentIds: ["slot-b"], acknowledgedDemoTerms: true }),
    ]);
    expect([diffSlot1.status, diffSlot2.status].sort()).toEqual([200, 409]);
    const diffWorkerRows = sqlite.prepare("SELECT assignment_key AS assignmentKey FROM interactions WHERE job_id='job-assign-diff' AND worker_id='seeker-1'").all() as Array<{ assignmentKey: string }>;
    expect(diffWorkerRows).toHaveLength(1);
    expect(["slot-a", "slot-b"]).toContain(diffWorkerRows[0]!.assignmentKey);
    expect(
      (sqlite.prepare("SELECT COUNT(*) AS cnt FROM job_demos WHERE job_id='job-assign-diff' AND worker_id='seeker-1'").get() as { cnt: number }).cnt,
    ).toBe(1);
    expect(
      (sqlite.prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE type='APPLICATION_CREATED' AND json_extract(data, '$.jobId')='job-assign-diff'").get() as { cnt: number }).cnt,
    ).toBe(1);

    // C) Independent worker seeker-2 applies concurrently to the remaining open assignment -> total 2 unique applicants on job-assign
    executedSql.length = 0;
    const worker2Res = await rawPost("tok-s2", "job-assign", { assignmentIds: ["slot-b"], acknowledgedDemoTerms: true });
    expect(worker2Res.status).toBe(200);
    // For demo-offered job: identify (1) + rateLimit (1) + consolidated SELECT (1) + fetchJobAssignments (1) + INSERT interactions (1) + INSERT job_demos (1) + UPDATE interactions.demo_status (1) = 7 SQL queries
    expect(executedSql).toHaveLength(7);

    const assignTotalApps = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM interactions WHERE job_id='job-assign'").get() as { cnt: number }).cnt;
    const assignTotalDemos = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM job_demos WHERE job_id='job-assign'").get() as { cnt: number }).cnt;
    const assignTotalNotifs = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE type='APPLICATION_CREATED' AND json_extract(data, '$.jobId')='job-assign'").get() as { cnt: number }).cnt;
    expect(assignTotalApps).toBe(2);
    expect(assignTotalDemos).toBe(2);
    expect(assignTotalNotifs).toBe(2);

    // Check accurate provider stats across current month (4 new pending responses, 1 lifetime hire) and all-time (5 unique job-worker combos)
    const monthStatsRes = await app.fetch(
      new Request("https://example.test/api/v1/jobs/provider/stats?period=month", {
        headers: { Authorization: "Bearer tok-owner" },
      }),
      { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
    );
    const monthStatsJson = (await monthStatsRes.json()) as any;
    expect(monthStatsJson.data.interested).toBe(4);
    expect(monthStatsJson.data.pendingResponses).toBe(4);
    expect(monthStatsJson.data.hired).toBe(1);

    const allStatsRes = await app.fetch(
      new Request("https://example.test/api/v1/jobs/provider/stats?period=all", {
        headers: { Authorization: "Bearer tok-owner" },
      }),
      { DB: db, AUTH_HASH_KEY: "test-auth-key" } as any,
    );
    const allStatsJson = (await allStatsRes.json()) as any;
    expect(allStatsJson.data.interested).toBe(5);
    expect(allStatsJson.data.pendingResponses).toBe(4);
    expect(allStatsJson.data.hired).toBe(1);
  });
});
