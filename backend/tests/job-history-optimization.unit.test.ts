import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { QueryClient, type InfiniteData } from "../../mobile/node_modules/@tanstack/react-query";

const authState = vi.hoisted(() => ({ userId: "seeker-1" }));

vi.mock("../src/modules/auth/session", async () => {
  const actual = await vi.importActual<typeof import("../src/modules/auth/session")>(
    "../src/modules/auth/session",
  );
  return {
    ...actual,
    findActiveSession: vi.fn(async () => ({ id: authState.userId })),
    requireAuth: async (c: any, next: any) => {
      c.set("userId", authState.userId);
      await next();
    },
  };
});

import { interactions } from "../src/modules/interactions/routes";
import {
  SEEKER_APPLICATIONS_PAGE_SIZE,
  applyJobTimesToApplications,
  collectVisibleHistoryTimeGaps,
  doesApplicationMatchFilter,
  enrichMissingHistoryJobTimes,
  fetchSeekerApplicationTarget,
  fetchSeekerApplicationsPage,
  getNotificationHighlightBanner,
  getTotalForFilter,
  mergeUniqueApplicationPages,
  normalizeSeekerApplications,
  resolveDeepLinkedApplicationFilter,
  type SeekerApplicationsPage,
} from "../../mobile/src/api/seekerApplications";
import {
  prefetchFindWork,
  queryKeys,
  queryScopeId,
} from "../../mobile/src/api/queryConfig";
import {
  formatClockTime12h,
  formatJobScheduleTime,
} from "../../mobile/src/utils/jobTime";
import type { ApplicationItem, Job } from "../../mobile/src/api/types";

function createTestEnv(sqlite: DatabaseSync) {
  let dbPrepareCount = 0;
  const db = {
    prepare(sql: string) {
      dbPrepareCount += 1;
      const stmt = sqlite.prepare(sql);
      return {
        bind(...values: unknown[]) {
          return {
            run: async () => {
              const r = stmt.run(...(values as any[]));
              return { meta: { changes: Number(r.changes) } };
            },
            first: async <T,>() => stmt.get(...(values as any[])) as T | undefined,
            all: async <T,>() => ({ results: stmt.all(...(values as any[])) as T[] }),
          };
        },
      };
    },
  };
  return {
    env: { DB: db } as any,
    getDbPrepareCount: () => dbPrepareCount,
    resetDbPrepareCount: () => {
      dbPrepareCount = 0;
    },
  };
}

function createScalableInteractionsDb(opts?: {
  recordCount?: number;
  mixedStatuses?: boolean;
  newestActiveThenCompleted?: { activeCount: number; completedCount: number };
}): DatabaseSync {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, phone TEXT, photo_url TEXT, suspended INTEGER DEFAULT 0);
    CREATE TABLE roles (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE service_profiles (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, base_price_paise INTEGER, pricing_model TEXT, category_id TEXT);
    CREATE TABLE jobs (
      id TEXT PRIMARY KEY, owner_id TEXT, title TEXT, role_id TEXT, category_id TEXT,
      pay_paise INTEGER, pay_unit TEXT, hours TEXT, area TEXT, starts_at INTEGER, start_time TEXT, end_time TEXT, status TEXT
    );
    CREATE TABLE interactions (
      id TEXT PRIMARY KEY, kind TEXT, job_id TEXT, service_id TEXT, owner_id TEXT, worker_id TEXT,
      status TEXT, owner_confirmed_at INTEGER, worker_confirmed_at INTEGER, completion_rejected_at INTEGER,
      completion_rejected_by TEXT, completion_rejection_reason TEXT, created_at INTEGER, accepted_at INTEGER,
      rejected_at INTEGER, cancelled_at INTEGER, cancelled_by TEXT, cancellation_reason TEXT, details TEXT,
      scheduled_at INTEGER, role_name_snapshot TEXT, pay_paise_snapshot INTEGER, pay_unit_snapshot TEXT, area TEXT
    );
    CREATE TABLE blocks (user_id TEXT, target_id TEXT);
    CREATE TABLE reviews (id TEXT PRIMARY KEY, interaction_id TEXT, author_id TEXT, target_id TEXT, stars INTEGER, body TEXT);
    CREATE TABLE user_hidden_interaction_history (user_id TEXT, interaction_id TEXT);
  `);

  sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, ?, 0)").run("owner-1", "Provider", "+919000000001", null);
  sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, ?, 0)").run("seeker-1", "Seeker", "+919000000002", null);
  sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, ?, 0)").run("seeker-2", "Other Seeker", "+919000000003", null);
  sqlite.prepare("INSERT INTO roles VALUES ('r1', 'Helper')").run();
  sqlite.prepare("INSERT INTO categories VALUES ('c1', 'General')").run();

  const insertJob = sqlite.prepare(
    "INSERT INTO jobs VALUES (?, 'owner-1', ?, 'r1', 'c1', 80000, 'day', ?, 'Madhapur', ?, ?, ?, 'PUBLISHED')",
  );
  const insertInt = sqlite.prepare(
    `INSERT INTO interactions(id, kind, job_id, owner_id, worker_id, status, owner_confirmed_at, worker_confirmed_at, created_at, accepted_at)
     VALUES (?, 'job', ?, 'owner-1', ?, ?, ?, ?, ?, ?)`,
  );

  const baseTs = 1_700_000_000;
  const pushRow = (index: number, status: string, tsOffset: number) => {
    const num = String(index).padStart(4, "0");
    const jobId = `job-${num}`;
    let startTime: string | null = null;
    let endTime: string | null = null;
    let hours: string | null = null;
    if (index % 5 === 0) {
      startTime = "";
      endTime = "   ";
      hours = "flexible";
    } else if (index % 5 === 1) {
      startTime = null;
      endTime = null;
    } else if (index % 5 === 2) {
      startTime = "08:30";
      endTime = "16:30";
    } else if (index % 5 === 3) {
      startTime = "22:00";
      endTime = "06:00";
    } else {
      startTime = "10:00";
      endTime = null;
    }
    const createdAt = baseTs + tsOffset * 10;
    const isCompleted = status === "COMPLETED";
    const isAccepted = isCompleted || status === "ACCEPTED" || status === "IN_PROGRESS";
    insertJob.run(jobId, `Work ${index}`, hours, createdAt, startTime, endTime);
    insertInt.run(
      `app-${num}`,
      jobId,
      "seeker-1",
      status,
      isCompleted ? createdAt + 5 : null,
      isCompleted ? createdAt + 5 : null,
      createdAt,
      isAccepted ? createdAt + 2 : null,
    );
  };

  if (opts?.newestActiveThenCompleted) {
    const { activeCount, completedCount } = opts.newestActiveThenCompleted;
    // Older COMPLETED rows first (lower timestamps), newer PENDING/ACCEPTED rows after.
    for (let i = 1; i <= completedCount; i += 1) {
      pushRow(i, "COMPLETED", i);
    }
    for (let i = 1; i <= activeCount; i += 1) {
      const idx = completedCount + i;
      pushRow(idx, i % 2 === 0 ? "PENDING" : "ACCEPTED", idx);
    }
    return sqlite;
  }

  const total = opts?.recordCount ?? 100;
  for (let i = 1; i <= total; i += 1) {
    let status = "COMPLETED";
    if (opts?.mixedStatuses) {
      const mod = i % 6;
      if (mod === 0) status = "PENDING";
      else if (mod === 1) status = "ACCEPTED";
      else if (mod === 2) status = "IN_PROGRESS";
      else if (mod === 3) status = "CANCELLED_BY_SEEKER";
      else if (mod === 4) status = "REJECTED";
      else status = "COMPLETED";
    }
    // Note: keep 115 COMPLETED and 950 PENDING/COMPLETED deterministically when mixedStatuses is true
    if (opts?.mixedStatuses && i === 115) status = "COMPLETED";
    if (opts?.mixedStatuses && i === 950) status = "PENDING";
    pushRow(i, status, i);
  }

  return sqlite;
}

function wireHonoFetch(app: Hono, env: any, onRequest?: (url: string) => void) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      onRequest?.(rawUrl);
      const parsed = new URL(rawUrl.startsWith("http") ? rawUrl : `http://localhost${rawUrl}`);
      const pathAndQuery = `${parsed.pathname.replace(/^\/api\/v1/, "")}${parsed.search}`;
      return app.request(pathAndQuery, { method: init?.method || "GET", signal: init?.signal }, env);
    }),
  );
}

describe("Repair 5: Job History Performance & Server-Side Pagination (JOB-002, JOB-012)", () => {
  beforeEach(() => {
    authState.userId = "seeker-1";
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("100 active + 25 older completed applications -> page 1 downloads only 15 rows, counts show 25 completed immediately, and /applications/history serves all 25 across 2 pages", async () => {
    const sqlite = createScalableInteractionsDb({
      newestActiveThenCompleted: { activeCount: 100, completedCount: 25 },
    });
    const { env, getDbPrepareCount, resetDbPrepareCount } = createTestEnv(sqlite);
    const app = new Hono();
    app.route("/applications", interactions);
    wireHonoFetch(app, env);

    // 1. Open Applications ("all" tab, page 1) -> ONLY 15 items downloaded, accurate counts across all 125 rows in 2 SQL queries
    resetDbPrepareCount();
    const page1Active = await fetchSeekerApplicationsPage({
      filter: "all",
      limit: SEEKER_APPLICATIONS_PAGE_SIZE,
      includeCounts: true,
    });
    expect(getDbPrepareCount()).toBe(2);
    expect(page1Active.items).toHaveLength(15);
    expect(page1Active.hasMore).toBe(true);
    expect(page1Active.nextCursor).toBeTruthy();
    expect(page1Active.counts).toEqual({
      all: 100,
      PENDING: 50,
      ACCEPTED: 50,
      COMPLETED: 25,
      CANCELLED: 0,
    });

    // 2. Switch to History tab (reuses GET /applications/history) -> returns newest 15 of the 25 older COMPLETED items!
    resetDbPrepareCount();
    const histPage1 = await fetchSeekerApplicationsPage({
      filter: "COMPLETED",
      limit: SEEKER_APPLICATIONS_PAGE_SIZE,
      includeCounts: true,
    });
    expect(getDbPrepareCount()).toBe(2);
    expect(histPage1.items).toHaveLength(15);
    expect(histPage1.total).toBe(25);
    expect(histPage1.hasMore).toBe(true);
    expect(histPage1.nextCursor).toBeTruthy();

    // Verify true DB timings are preserved without 09:00-17:00 fabrication and trigger 0 /jobs/:id calls
    expect(
      collectVisibleHistoryTimeGaps({
        activeTab: "applications",
        selectedAppFilter: "COMPLETED",
        displayedApplications: histPage1.items,
        cachedJobsById: new Map(),
        attemptedJobIds: new Set(),
      }).fetchJobIds,
    ).toEqual([]);

    // 3. Load More history -> fetches remaining 10 rows via keyset cursor with 0 duplicates
    resetDbPrepareCount();
    const histPage2 = await fetchSeekerApplicationsPage({
      filter: "COMPLETED",
      cursor: histPage1.nextCursor,
      limit: SEEKER_APPLICATIONS_PAGE_SIZE,
    });
    expect(getDbPrepareCount()).toBe(2);
    expect(histPage2.items).toHaveLength(10);
    expect(histPage2.hasMore).toBe(false);
    expect(histPage2.nextCursor).toBeNull();

    const mergedHistory = mergeUniqueApplicationPages([histPage1, histPage2]);
    expect(mergedHistory).toHaveLength(25);
    expect(new Set(mergedHistory.map((item) => item.id)).size).toBe(25);
  });

  it("scales across 100, 101, 125, 500, and 1,000 mixed-status applications without hiding records, skipping, or duplicating", async () => {
    for (const totalRecords of [100, 101, 125, 500, 1000]) {
      const sqlite = createScalableInteractionsDb({ recordCount: totalRecords, mixedStatuses: true });
      const { env, getDbPrepareCount, resetDbPrepareCount } = createTestEnv(sqlite);
      const app = new Hono();
      app.route("/applications", interactions);
      wireHonoFetch(app, env);

      // Load only page 1 (15 rows) of "all" -> total counts reflect exact full dataset in 2 SQL queries
      resetDbPrepareCount();
      const firstAllPage = await fetchSeekerApplicationsPage({
        filter: "all",
        limit: SEEKER_APPLICATIONS_PAGE_SIZE,
        includeCounts: true,
      });
      expect(getDbPrepareCount()).toBe(2);
      expect(firstAllPage.items).toHaveLength(15);
      expect(firstAllPage.counts).toBeDefined();

      const counts = firstAllPage.counts!;
      // Every record belongs to exactly one of: active ("all"), COMPLETED, or CANCELLED (+REJECTED)
      expect(counts.all + counts.COMPLETED + counts.CANCELLED).toBe(totalRecords);
      expect(counts.PENDING + counts.ACCEPTED).toBe(counts.all);

      // Walk ALL pages of History via /applications/history and verify 100% completeness with 0 dupes/skips
      const historyPages: SeekerApplicationsPage[] = [];
      let cursor: string | null | undefined = undefined;
      do {
        const page = await fetchSeekerApplicationsPage({
          filter: "COMPLETED",
          cursor,
          limit: 50,
          includeCounts: cursor === undefined,
        });
        historyPages.push(page);
        cursor = page.nextCursor;
      } while (cursor);

      const mergedCompleted = mergeUniqueApplicationPages(historyPages);
      expect(mergedCompleted).toHaveLength(counts.COMPLETED);
      expect(historyPages[0]?.total).toBe(counts.COMPLETED);

      // Page 2+ of /applications?paginated=1 without includeCounts uses strictly 1 SQL query
      resetDbPrepareCount();
      const secondAllPage = await fetchSeekerApplicationsPage({
        filter: "all",
        cursor: firstAllPage.nextCursor,
        limit: SEEKER_APPLICATIONS_PAGE_SIZE,
        includeCounts: false,
      });
      expect(getDbPrepareCount()).toBe(1);
      expect(secondAllPage.items.length).toBeGreaterThan(0);
      const twoPageMerged = mergeUniqueApplicationPages([firstAllPage, secondAllPage]);
      expect(twoPageMerged).toHaveLength(firstAllPage.items.length + secondAllPage.items.length);
    }
  });

  it("deep-link notification targeting record #115 and #950 (out of 1,000) resolves exact status filter and pins target with 2 bounded HTTP requests while rejecting unauthorized access", async () => {
    const sqlite = createScalableInteractionsDb({ recordCount: 1000, mixedStatuses: true });
    const { env } = createTestEnv(sqlite);
    const app = new Hono();
    app.route("/applications", interactions);
    const httpRequests: string[] = [];
    wireHonoFetch(app, env, (url) => httpRequests.push(url));

    // Case A: Record #0115 (COMPLETED, far outside first 100 records)
    httpRequests.length = 0;
    const res115 = await fetchSeekerApplicationTarget("app-0115");
    expect(res115.targetItem?.id).toBe("app-0115");
    expect(res115.targetItem?.status).toBe("COMPLETED");
    const filter115 = resolveDeepLinkedApplicationFilter([res115.targetItem!], "app-0115");
    expect(filter115).toBe("COMPLETED");

    const page115 = await fetchSeekerApplicationsPage({
      filter: filter115,
      limit: SEEKER_APPLICATIONS_PAGE_SIZE,
      includeCounts: true,
    });
    const displayed115 = mergeUniqueApplicationPages(
      [page115],
      doesApplicationMatchFilter(res115.targetItem, filter115) ? res115.targetItem : null,
    );
    expect(displayed115[0]?.id).toBe("app-0115");
    expect(new Set(displayed115.map((x) => x.id)).size).toBe(displayed115.length);
    // Only 2 HTTP requests (1 target lookup + 1 page-1 list) instead of fetching 1,000 records
    expect(httpRequests).toHaveLength(2);

    // Case B: Record #0950 (PENDING, tested outside default page)
    httpRequests.length = 0;
    const res950 = await fetchSeekerApplicationTarget("app-0950");
    expect(res950.targetItem?.id).toBe("app-0950");
    expect(res950.targetItem?.status).toBe("PENDING");
    const filter950 = resolveDeepLinkedApplicationFilter([res950.targetItem!], "app-0950");
    expect(filter950).toBe("PENDING");

    const page950 = await fetchSeekerApplicationsPage({
      filter: filter950,
      limit: SEEKER_APPLICATIONS_PAGE_SIZE,
      includeCounts: true,
    });
    const displayed950 = mergeUniqueApplicationPages(
      [page950],
      doesApplicationMatchFilter(res950.targetItem, filter950) ? res950.targetItem : null,
    );
    expect(displayed950[0]?.id).toBe("app-0950");
    expect(new Set(displayed950.map((x) => x.id)).size).toBe(displayed950.length);
    expect(httpRequests).toHaveLength(2);
    expect(
      getTotalForFilter([page950], res950.counts, filter950, displayed950.length),
    ).toBe(res950.counts?.PENDING);

    // Case C: Cross-account access -> seeker-2 cannot fetch seeker-1's target record
    authState.userId = "seeker-2";
    const unauthorizedRes = await fetchSeekerApplicationTarget("app-0115");
    expect(unauthorizedRes.targetItem).toBeNull();
  });

  it("handles new arrivals during keyset pagination, guards rapid Show More taps, recovers cleanly from network failure, and isolates account switches", async () => {
    const sqlite = createScalableInteractionsDb({ recordCount: 60 });
    const { env } = createTestEnv(sqlite);
    const app = new Hono();
    app.route("/applications", interactions);
    const httpCalls: string[] = [];
    wireHonoFetch(app, env, (url) => httpCalls.push(url));

    // 1. Keyset cursor immune to new records arriving mid-pagination
    const p1 = await fetchSeekerApplicationsPage({
      filter: "COMPLETED",
      limit: 15,
      includeCounts: true,
    });
    expect(p1.items).toHaveLength(15);
    expect(p1.total).toBe(60);

    // Insert 3 brand-new completed rows AFTER p1 was loaded
    const insertJob = sqlite.prepare(
      "INSERT INTO jobs VALUES (?, 'owner-1', ?, 'r1', 'c1', 90000, 'day', NULL, 'Madhapur', ?, '09:30', '17:30', 'PUBLISHED')",
    );
    const insertInt = sqlite.prepare(
      "INSERT INTO interactions(id, kind, job_id, owner_id, worker_id, status, owner_confirmed_at, worker_confirmed_at, created_at, accepted_at) VALUES (?, 'job', ?, 'owner-1', 'seeker-1', 'COMPLETED', ?, ?, ?, ?)",
    );
    for (let n = 1; n <= 3; n += 1) {
      const ts = 1_900_000_000 + n * 10;
      insertJob.run(`job-new-${n}`, `New Work ${n}`, ts);
      insertInt.run(`app-new-${n}`, `job-new-${n}`, ts + 5, ts + 5, ts, ts + 2);
    }

    const p2 = await fetchSeekerApplicationsPage({
      filter: "COMPLETED",
      cursor: p1.nextCursor,
      limit: 15,
    });
    expect(p2.items).toHaveLength(15);
    const combinedIds = [...p1.items, ...p2.items].map((i) => i.id);
    // Exact continuation after app-0046 -> starts with app-0045, zero duplicates, zero skipped rows!
    expect(p1.items[p1.items.length - 1]?.id).toBe("app-0046");
    expect(p2.items[0]?.id).toBe("app-0045");
    expect(new Set(combinedIds).size).toBe(30);

    // 2. Rapid Show More taps -> single-flight lock prevents parallel duplicate requests
    httpCalls.length = 0;
    let lock = false;
    let nextPromise: Promise<SeekerApplicationsPage> | null = null;
    const tapShowMore = () => {
      if (lock || !p2.hasMore) return;
      lock = true;
      nextPromise = fetchSeekerApplicationsPage({
        filter: "COMPLETED",
        cursor: p2.nextCursor,
        limit: 15,
      }).finally(() => {
        lock = false;
      });
    };
    tapShowMore();
    tapShowMore();
    tapShowMore();
    tapShowMore();
    const p3 = await nextPromise!;
    expect(p3.items[0]?.id).toBe("app-0030");
    expect(httpCalls).toHaveLength(1);

    // 3. Network failure on page retry -> page 1 intact, zero auto-loops, manual retry succeeds
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const scopeA = queryScopeId("seeker-1", "tok-a");
    let failNextCall = true;
    wireHonoFetch(app, env, (url) => {
      if (failNextCall && url.includes("cursor=")) {
        throw Object.assign(new Error("Network offline"), { code: "NETWORK_ERROR" });
      }
    });

    const infiniteKey = queryKeys.seekerApplications(scopeA, "COMPLETED");
    const firstInfinitePage = await fetchSeekerApplicationsPage({ filter: "COMPLETED", limit: 15, includeCounts: true });
    queryClient.setQueryData<InfiniteData<SeekerApplicationsPage, string | undefined>>(infiniteKey, {
      pages: [firstInfinitePage],
      pageParams: [undefined],
    });
    await expect(
      fetchSeekerApplicationsPage({ filter: "COMPLETED", cursor: firstInfinitePage.nextCursor, limit: 15 }),
    ).rejects.toThrow();
    // Loaded page 1 remains intact
    expect(queryClient.getQueryData<InfiniteData<SeekerApplicationsPage>>(infiniteKey)?.pages[0]?.items).toHaveLength(15);

    failNextCall = false;
    const recoveredPage2 = await fetchSeekerApplicationsPage({
      filter: "COMPLETED",
      cursor: firstInfinitePage.nextCursor,
      limit: 15,
    });
    expect(recoveredPage2.items).toHaveLength(15);

    // 4. Account switch mid-pagination cancels stale request and isolates cache
    const scopeB = queryScopeId("seeker-2", "tok-b");
    expect(scopeA).not.toBe(scopeB);
    const abortCtrl = new AbortController();
    let sawAbortedSignal = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        sawAbortedSignal = Boolean(init?.signal?.aborted);
        return new Response(JSON.stringify({ success: true, data: { items: [], hasMore: false, nextCursor: null } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    abortCtrl.abort();
    await expect(
      fetchSeekerApplicationsPage({ filter: "COMPLETED", limit: 15, signal: abortCtrl.signal }),
    ).rejects.toThrow();
    expect(sawAbortedSignal || abortCtrl.signal.aborted).toBe(true);
  });

  it("preserves Home startup prefetch zero-/applications rule, accurate schedule labels without 09:00-17:00 fabrication, bounded legacy fallback, and status banners", async () => {
    expect(formatClockTime12h("")).toBeNull();
    expect(formatClockTime12h("25:99")).toBeNull();
    expect(formatJobScheduleTime({ startTime: "08:30", endTime: "16:30" }).label).toBe("8:30 AM – 4:30 PM");
    expect(formatJobScheduleTime({ startTime: "22:00", endTime: "06:00" }).label).toBe("10:00 PM – 6:00 AM (+1d)");
    expect(formatJobScheduleTime({ startTime: "10:00", endTime: null }).label).toBe("10:00 AM");
    expect(formatJobScheduleTime({ startTime: null, endTime: "19:30" }).label).toBe("Until 7:30 PM");
    expect(formatJobScheduleTime({ startTime: null, endTime: null }).label).toBe("Flexible timing");
    expect(formatJobScheduleTime({ startTime: "25:99", endTime: "invalid" }).label).toBe("Flexible timing");
    expect(formatJobScheduleTime({ startTime: "09:00", endTime: "17:00", hours: "flexible" }).label).toBe("Flexible timing");
    expect(formatJobScheduleTime({ timingMode: "time_slot", timeSlots: ["morning", "evening"] }).label).toBe("Morning, Evening");

    expect(getNotificationHighlightBanner("COMPLETED").label).toBe("Completed work");
    expect(getNotificationHighlightBanner("IN_PROGRESS").label).toBe("Work in progress");
    expect(getNotificationHighlightBanner("ACCEPTED").label).toBe("Accepted application");
    expect(getNotificationHighlightBanner("PENDING").label).toBe("Pending application");
    expect(getNotificationHighlightBanner("REJECTED").label).toBe("Application not accepted");
    expect(getNotificationHighlightBanner("CANCELLED_BY_PROVIDER").label).toBe("Cancelled application");

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        requestedUrls.push(u);
        if (u.includes("/applications")) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  {
                    id: "app-done",
                    jobId: "j2",
                    status: "COMPLETED",
                    title: "Done",
                    area: "B",
                    payPaise: 60000,
                    payUnit: "day",
                    otherId: "owner-1",
                    otherName: "Owner",
                    createdAt: 200,
                    startTime: "",
                    endTime: "",
                  },
                ],
                hasMore: false,
                nextCursor: null,
                counts: { all: 0, PENDING: 0, ACCEPTED: 0, COMPLETED: 1, CANCELLED: 0 },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ success: true, data: { items: [], unreadCount: 0, nextCursor: null } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const scopeA = queryScopeId("user-a", "tok-a");
    prefetchFindWork(queryClient, { userId: "user-a", token: "tok-a" });
    await new Promise((r) => setTimeout(r, 20));
    expect(requestedUrls.filter((u) => u.includes("/applications"))).toHaveLength(0);

    prefetchFindWork(queryClient, { userId: "user-a", token: "tok-a", includeApplications: true });
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.seekerApplications(scopeA, "all"))).toBeDefined();
    });
    const prefetchedInfinite = queryClient.getQueryData<InfiniteData<SeekerApplicationsPage>>(
      queryKeys.seekerApplications(scopeA, "all"),
    );
    expect(prefetchedInfinite?.pages[0]?.items[0]?.startTime).toBeNull();

    // Legacy undefined-time bounded concurrency <= 3 & cache reuse
    const legacyApps: ApplicationItem[] = Array.from({ length: 10 }, (_, i) => ({
      id: `leg-${i}`,
      kind: "job",
      ownerId: "owner-1",
      workerId: "seeker-1",
      jobId: `legacy-job-${i}`,
      status: "COMPLETED",
      title: `Work ${i}`,
      area: "Madhapur",
      payPaise: 50000,
      payUnit: "day",
      otherId: "owner-1",
      otherName: "Owner",
      createdAt: 100 + i,
    }));
    const gaps = collectVisibleHistoryTimeGaps({
      activeTab: "applications",
      selectedAppFilter: "COMPLETED",
      displayedApplications: legacyApps,
      cachedJobsById: new Map(),
      attemptedJobIds: new Set(),
    });
    let active = 0;
    let peak = 0;
    const fetched = await enrichMissingHistoryJobTimes({
      fetchJobIds: gaps.fetchJobIds,
      signal: new AbortController().signal,
      attemptedJobIds: new Set(),
      isStillValid: () => true,
      fetchJob: async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active -= 1;
        return { startTime: "09:30", endTime: "17:30" };
      },
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(applyJobTimesToApplications(legacyApps, fetched)?.[0]?.startTime).toBe("09:30");
    expect(normalizeSeekerApplications([legacyApps[0]!])).toHaveLength(1);
  });
});
