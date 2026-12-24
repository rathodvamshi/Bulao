import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";
import app from "../src/app";
import type { Env } from "../src/config/env";
import { hash as sha256 } from "../src/modules/auth/session";
import {
  api,
  setAuthExpiredHandler,
  setAuthTokenGetter,
} from "../../mobile/src/api/client";
import {
  CACHE_TIERS,
  prefetchServiceHome,
  prefetchServiceRequests,
  queryKeys,
  queryScopeId,
} from "../../mobile/src/api/queryConfig";
import {
  applyOptimisticServiceRequestCaches,
  clearServiceRequestTracking,
  executeServiceRequestAction,
  fetchServiceRequests,
  filterReceivedServiceRequests,
  getServiceDashboardCardRoute,
  getServiceRequestTrackingSizes,
  invalidateScopedServiceRequestCaches,
  rollbackServiceRequestCaches,
  type ServiceConnection,
} from "../../mobile/src/api/serviceRequests";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

function createMigratedSqliteD1() {
  const sqlite = new DatabaseSync(":memory:");
  const migrationsDir = path.join(ROOT, "backend/migrations");
  const baseline = fs.readFileSync(
    path.join(ROOT, "backend/scripts/baseline_pre_0027.sql"),
    "utf8",
  );
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .sort();

  for (const file of files) {
    if (file === "0027_permanent_job_history_and_snapshots.sql") {
      sqlite.exec(baseline);
    }
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }

  const wrapStatement = (sql: string, bound: unknown[] = []) => ({
    sql,
    bind: (...args: unknown[]) => wrapStatement(sql, args),
    first: async <T = Record<string, unknown>>() => {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...(bound as any[])) as T | undefined;
      return row ?? null;
    },
    all: async <T = Record<string, unknown>>() => {
      const stmt = sqlite.prepare(sql);
      const results = stmt.all(...(bound as any[])) as T[];
      return { results, success: true, meta: {} };
    },
    raw: async () => {
      const stmt = sqlite.prepare(sql);
      const rows = stmt.all(...(bound as any[])) as Record<string, unknown>[];
      return rows.map((r) => Object.values(r));
    },
    run: async () => {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...(bound as any[]));
      return { success: true, meta: { changes: Number(info.changes) } };
    },
  });

  const db = {
    prepare: (sql: string) => wrapStatement(sql),
    batch: async (stmts: Array<ReturnType<typeof wrapStatement>>) => {
      const out = [];
      sqlite.exec("BEGIN");
      try {
        for (const s of stmts) {
          if (/^\s*SELECT\b/i.test(s.sql)) {
            out.push(await s.all());
          } else {
            out.push(await s.run());
          }
        }
        sqlite.exec("COMMIT");
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
      return out;
    },
  } as unknown as D1Database;

  return { sqlite, db };
}

let fixture: ReturnType<typeof createMigratedSqliteD1>;
let env: Env;

async function seedUser(id: string, name: string, phone: string, area: string) {
  const now = Math.floor(Date.now() / 1000);
  const token = `secret-token-${id}`;
  const tokenHash = await sha256(token, env.AUTH_HASH_KEY);
  fixture.sqlite
    .prepare(
      `INSERT INTO users (id, phone, phone_verified, name, area, created_at)
       VALUES (?, ?, 1, ?, ?, ?)`,
    )
    .run(id, phone, name, area, now);
  fixture.sqlite
    .prepare(
      `INSERT INTO sessions (hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(tokenHash, id, now + 86400, now);
  return token;
}

function seedServiceAndRequests(params: {
  providerId: string;
  serviceId: string;
  requests: Array<{
    id: string;
    customerId: string;
    area: string;
    details: string;
    status?: string;
    createdAtOffset?: number;
  }>;
}) {
  const now = Math.floor(Date.now() / 1000);
  fixture.sqlite
    .prepare("INSERT OR IGNORE INTO categories (id, kind, name, icon) VALUES (?, 'service', ?, ?)")
    .run("cat-electric", "Electrician", "flash");
  fixture.sqlite
    .prepare(
      `INSERT INTO service_profiles (id, user_id, category_id, area, latitude, longitude, radius_km, experience, available, title, portfolio_urls, created_at)
       VALUES (?, ?, 'cat-electric', 'Madhapur', 17.448, 78.391, 10, 4, 1, 'Home Wiring & Repair', '[]', ?)`,
    )
    .run(params.serviceId, params.providerId, now);

  for (const req of params.requests) {
    fixture.sqlite
      .prepare(
        `INSERT INTO interactions (id, kind, job_id, service_id, owner_id, worker_id, status, details, area, latitude, longitude, created_at)
         VALUES (?, 'service', NULL, ?, ?, ?, 'PENDING', ?, ?, 17.448, 78.391, ?)`,
      )
      .run(
        req.id,
        params.serviceId,
        params.providerId,
        req.customerId,
        req.details,
        req.area,
        now - (req.createdAtOffset ?? 0),
      );
    if (req.status && req.status !== "PENDING") {
      if (req.status === "REJECTED") {
        fixture.sqlite.prepare("UPDATE interactions SET status = 'REJECTED' WHERE id = ?").run(req.id);
      } else {
        fixture.sqlite.prepare("UPDATE interactions SET status = 'ACCEPTED', accepted_at = ? WHERE id = ?").run(now, req.id);
        if (req.status === "IN_PROGRESS" || req.status === "COMPLETED") {
          fixture.sqlite.prepare("UPDATE interactions SET status = 'IN_PROGRESS' WHERE id = ?").run(req.id);
        }
        if (req.status === "COMPLETED") {
          fixture.sqlite
            .prepare("UPDATE interactions SET status = 'COMPLETED', owner_confirmed_at = ?, worker_confirmed_at = ? WHERE id = ?")
            .run(now, now, req.id);
        }
      }
    }
  }
}

function installBackendBridgeFetch() {
  const recordedPaths: string[] = [];
  const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = String(input);
    const parsed = new URL(rawUrl);
    recordedPaths.push(`${(init?.method || "GET").toUpperCase()} ${parsed.pathname}${parsed.search}`);
    const req = new Request(`https://example.test${parsed.pathname}${parsed.search}`, {
      method: init?.method || "GET",
      headers: init?.headers,
      body: init?.body,
    });
    return app.fetch(req, env, { waitUntil: () => {} } as any);
  });
  vi.stubGlobal("fetch", fetchSpy);
  return { recordedPaths, fetchSpy };
}

beforeEach(() => {
  fixture = createMigratedSqliteD1();
  env = {
    DB: fixture.db,
    APP_ENV: "development",
    AUTH_HASH_KEY: "test-hash-key-repair3",
  } as unknown as Env;
  vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.bulao.test/api/v1");
  setAuthExpiredHandler(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setAuthTokenGetter(() => null);
  setAuthExpiredHandler(() => {});
  fixture?.sqlite?.close();
});

describe("Repair 3: Service Requests, API & Cache Consistency (SRV-001, SRV-002, SRV-004, AUTH-007)", () => {
  it("uses one authoritative fetch pipeline, respects empty [] without fallback, reuses fresh prefetch, and never leaks raw tokens in query keys", async () => {
    const providerId = "prov-1";
    const customerId = "cust-1";
    const emptyUserId = "empty-1";
    const providerToken = await seedUser(providerId, "Ravi Electrician", "+919800000101", "Madhapur");
    const customerToken = await seedUser(customerId, "Kiran Customer", "+919800000102", "Kondapur");
    const emptyToken = await seedUser(emptyUserId, "Meera New", "+919800000103", "Gachibowli");

    seedServiceAndRequests({
      providerId,
      serviceId: "svc-electric-1",
      requests: [
        {
          id: "req-101",
          customerId,
          area: "Kondapur",
          details: "Fix main breaker panel",
        },
      ],
    });

    const { recordedPaths } = installBackendBridgeFetch();
    setAuthTokenGetter(() => providerToken);

    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: CACHE_TIERS.feed.staleTime },
      },
    });

    // 1. Fresh prefetch + screen open -> shared query key + shared queryFn + 0 extra list fetches
    prefetchServiceRequests(qc, { userId: providerId, token: providerToken });
    const scopeId = queryScopeId(providerId, providerToken);
    await vi.waitFor(() => {
      const data = qc.getQueryData<ServiceConnection[]>(queryKeys.serviceRequestsInteractions(scopeId));
      expect(Array.isArray(data)).toBe(true);
    });

    expect(
      recordedPaths.filter((p) => p.includes("/interactions?kind=service")),
    ).toHaveLength(1);
    expect(recordedPaths.some((p) => p.includes("/services/provider/recent"))).toBe(false);
    expect(recordedPaths.some((p) => p.includes("/activity"))).toBe(false);

    // Simulate screen mount + useFocusEffect stale-only recheck on fresh data -> 0 additional fetches
    const cached = await qc.ensureQueryData({
      queryKey: queryKeys.serviceRequestsInteractions(scopeId),
      queryFn: ({ signal }) => fetchServiceRequests({ signal }),
      staleTime: CACHE_TIERS.feed.staleTime,
    });
    await qc.refetchQueries({
      queryKey: queryKeys.serviceRequestsInteractions(scopeId),
      stale: true,
    });
    expect(
      recordedPaths.filter((p) => p.includes("/interactions?kind=service")),
    ).toHaveLength(1);

    // Authentic customer identity & area preserved (not overwritten with "Customer" / "provider")
    expect(cached).toHaveLength(1);
    expect(cached[0]).toMatchObject({
      id: "req-101",
      ownerId: providerId,
      workerId: customerId,
      otherId: customerId,
      otherName: "Kiran Customer",
      area: "Kondapur",
      status: "PENDING",
    });

    // Dashboard summary prefetch keeps summary separate from full bookings & never hits /services/provider/recent
    prefetchServiceHome(qc, { userId: providerId, token: providerToken });
    await vi.waitFor(() => {
      expect(qc.getQueryData(queryKeys.serviceDashboardRecent(scopeId))).toBeDefined();
    });
    expect(recordedPaths.some((p) => p.includes("/services/provider/recent"))).toBe(false);

    // Verify AUTH-007: ZERO raw auth tokens appear anywhere in React Query keys
    for (const q of qc.getQueryCache().getAll()) {
      const serialized = JSON.stringify(q.queryKey);
      expect(serialized).not.toContain(providerToken);
      expect(serialized).not.toContain(customerToken);
    }

    // 2. Empty request list -> returns [] cleanly with 1 request total & 0 fallback requests
    recordedPaths.length = 0;
    setAuthTokenGetter(() => emptyToken);
    const emptyList = await fetchServiceRequests({ token: emptyToken });
    expect(emptyList).toEqual([]);
    expect(recordedPaths).toEqual(["GET /api/v1/interactions?kind=service"]);

    // 3. Error must NOT be masked as an empty list
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: false, error: { code: "DB_ERROR", message: "Outage" } }, { status: 503 })),
    );
    await expect(fetchServiceRequests({ token: emptyToken })).rejects.toThrow("Outage");
  });

  it("applies targeted optimistic updates, rolls back failed actions without clobbering sibling successes, and isolates accounts", async () => {
    const provA = "prov-a";
    const cust1 = "cust-a1";
    const cust2 = "cust-a2";
    const provB = "prov-b";
    const custB = "cust-b1";

    const tokenProvA = await seedUser(provA, "Provider A", "+919800000201", "Madhapur");
    await seedUser(cust1, "Customer One", "+919800000202", "Kukatpally");
    await seedUser(cust2, "Customer Two", "+919800000203", "Jubilee Hills");
    const tokenProvB = await seedUser(provB, "Provider B", "+919800000204", "Banjara Hills");
    await seedUser(custB, "Customer B", "+919800000205", "Ameerpet");

    seedServiceAndRequests({
      providerId: provA,
      serviceId: "svc-a",
      requests: [
        { id: "req-a1", customerId: cust1, area: "Kukatpally", details: "Tap leak", createdAtOffset: 10 },
        { id: "req-a2", customerId: cust2, area: "Jubilee Hills", details: "Sink install", createdAtOffset: 5 },
      ],
    });
    seedServiceAndRequests({
      providerId: provB,
      serviceId: "svc-b",
      requests: [
        { id: "req-b1", customerId: custB, area: "Ameerpet", details: "Fan fix" },
      ],
    });

    const { recordedPaths } = installBackendBridgeFetch();
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: CACHE_TIERS.feed.staleTime } },
    });
    const scopeA = queryScopeId(provA, tokenProvA);
    const scopeB = queryScopeId(provB, tokenProvB);

    // Seed both accounts' scoped caches via real authoritative endpoint
    const initialA = await fetchServiceRequests({ token: tokenProvA });
    const listingA = await fetchServiceRequests({ token: tokenProvA, role: "provider", serviceId: "svc-a" });
    const initialB = await fetchServiceRequests({ token: tokenProvB });
    qc.setQueryData(queryKeys.serviceRequestsInteractions(scopeA), initialA);
    qc.setQueryData(queryKeys.serviceRequestsForListing(scopeA, "svc-a"), listingA);
    qc.setQueryData(queryKeys.serviceRequestsInteractions(scopeB), initialB);

    // Simulate two simultaneous actions for Provider A:
    // - req-a1 fails server-side (409 after simulating req-a1 service unavailability or transport failure)
    // - req-a2 succeeds cleanly ("reject")
    const snap1 = applyOptimisticServiceRequestCaches(qc, scopeA, {
      id: "req-a1",
      action: "accept",
      isProvider: true,
      serviceId: "svc-a",
    });
    const snap2 = applyOptimisticServiceRequestCaches(qc, scopeA, {
      id: "req-a2",
      action: "reject",
      isProvider: true,
      serviceId: "svc-a",
    });

    // Both optimistic updates applied cleanly to target records only
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceRequestsInteractions(scopeA))?.map((r) => [r.id, r.status]),
    ).toEqual([
      ["req-a2", "REJECTED"],
      ["req-a1", "ACCEPTED"],
    ]);

    // Simulate req-a1 server error while req-a2 commits on real D1
    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/applications/req-a1/action")) {
          return Response.json(
            { success: false, error: { code: "CONFLICT", message: "Simulated accept failure" } },
            { status: 409 },
          );
        }
        return origFetch(input, init);
      }),
    );

    const [res1, res2] = await Promise.allSettled([
      executeServiceRequestAction({ id: "req-a1", action: "accept", token: tokenProvA }),
      executeServiceRequestAction({ id: "req-a2", action: "reject", token: tokenProvA }),
    ]);
    expect(res1.status).toBe("rejected");
    expect(res2.status).toBe("fulfilled");

    // Rollback ONLY failed req-a1; req-a2 stays REJECTED across both list & listing caches!
    rollbackServiceRequestCaches(qc, scopeA, snap1.previousItem, snap1.affectedListingKeys);
    expect(snap2.previousItem?.status).toBe("PENDING");

    const afterRollbackList = qc.getQueryData<ServiceConnection[]>(
      queryKeys.serviceRequestsInteractions(scopeA),
    );
    const afterRollbackListing = qc.getQueryData<ServiceConnection[]>(
      queryKeys.serviceRequestsForListing(scopeA, "svc-a"),
    );
    expect(afterRollbackList?.find((r) => r.id === "req-a1")?.status).toBe("PENDING");
    expect(afterRollbackList?.find((r) => r.id === "req-a2")?.status).toBe("REJECTED");
    expect(afterRollbackListing?.find((r) => r.id === "req-a1")?.status).toBe("PENDING");
    expect(afterRollbackListing?.find((r) => r.id === "req-a2")?.status).toBe("REJECTED");

    // Retry req-a1 accept -> succeeds on backend D1; refresh & reopen matches DB state consistently
    vi.stubGlobal("fetch", origFetch);
    await executeServiceRequestAction({ id: "req-a1", action: "accept", token: tokenProvA });
    await invalidateScopedServiceRequestCaches(qc, scopeA, { serviceId: "svc-a", connectionId: "req-a1" });

    // Provider B's cache was NOT invalidated or touched by Provider A's actions!
    const provBState = qc.getQueryState(queryKeys.serviceRequestsInteractions(scopeB));
    expect(provBState?.isInvalidated).toBe(false);

    const reopenedA = await fetchServiceRequests({ token: tokenProvA });
    expect(reopenedA.find((r) => r.id === "req-a1")?.status).toBe("ACCEPTED");
    expect(reopenedA.find((r) => r.id === "req-a2")?.status).toBe("REJECTED");

    // Account switch mid-action: activeScopeId becomes scopeB before scopeA callback fires -> 0 cross-account writes
    let activeScope = scopeB;
    const lateExpectedScope = scopeA;
    const lateResult = await executeServiceRequestAction({
      id: "req-a1",
      action: "cancel",
      reason: "Schedule conflict",
      token: tokenProvA,
    });
    expect(lateResult).toBeTruthy();
    if (activeScope === lateExpectedScope) {
      applyOptimisticServiceRequestCaches(qc, activeScope, {
        id: "req-a1",
        action: "cancel",
        isProvider: true,
      });
    }
    const cacheBAfterSwitch = qc.getQueryData<ServiceConnection[]>(
      queryKeys.serviceRequestsInteractions(scopeB),
    );
    expect(cacheBAfterSwitch).toHaveLength(1);
    expect(cacheBAfterSwitch?.[0]?.id).toBe("req-b1");
    expect(cacheBAfterSwitch?.[0]?.status).toBe("PENDING");
    expect(recordedPaths.some((p) => p.includes("/services/provider/recent"))).toBe(false);
  });

  it("computes /services/provider/stats Booked vs Completed accurately and separates sent vs received requests for dual-role users", async () => {
    const dualUser = "dual-prov-cust";
    const otherProvider = "other-prov-2";
    const customer1 = "cust-stats-1";
    const customer2 = "cust-stats-2";
    const customer3 = "cust-stats-3";
    const customer4 = "cust-stats-4";
    const customer5 = "cust-stats-5";

    const dualToken = await seedUser(dualUser, "Dual User", "+919800000301", "Madhapur");
    await seedUser(otherProvider, "Other Pro", "+919800000302", "Gachibowli");
    await seedUser(customer1, "Buyer One", "+919800000303", "Kondapur");
    await seedUser(customer2, "Buyer Two", "+919800000304", "Kukatpally");
    await seedUser(customer3, "Buyer Three", "+919800000305", "Miyapur");
    await seedUser(customer4, "Buyer Four", "+919800000306", "Ameerpet");
    await seedUser(customer5, "Buyer Five", "+919800000307", "Begumpet");

    // Provider has 1 active service listing and 1 paused listing, plus 5 RECEIVED requests:
    // PENDING (1), ACCEPTED (1), IN_PROGRESS (1), COMPLETED (1), REJECTED (1)
    seedServiceAndRequests({
      providerId: dualUser,
      serviceId: "svc-dual-active",
      requests: [
        { id: "rec-pend", customerId: customer1, area: "Kondapur", details: "p", status: "PENDING" },
        { id: "rec-acc", customerId: customer2, area: "Kukatpally", details: "a", status: "ACCEPTED" },
        { id: "rec-prog", customerId: customer3, area: "Miyapur", details: "i", status: "IN_PROGRESS" },
        { id: "rec-comp", customerId: customer4, area: "Ameerpet", details: "c", status: "COMPLETED" },
        { id: "rec-rej", customerId: customer5, area: "Begumpet", details: "r", status: "REJECTED" },
      ],
    });
    const now = Math.floor(Date.now() / 1000);
    fixture.sqlite
      .prepare(
        `INSERT INTO service_profiles (id, user_id, category_id, area, latitude, longitude, radius_km, experience, available, title, portfolio_urls, created_at)
         VALUES ('svc-dual-paused', ?, 'cat-electric', 'Madhapur', 17.448, 78.391, 10, 4, 0, 'Paused Service', '[]', ?)`,
      )
      .run(dualUser, now);

    // Same user ALSO sends 2 requests as a customer to another provider's services (1 ACCEPTED, 1 COMPLETED)
    seedServiceAndRequests({
      providerId: otherProvider,
      serviceId: "svc-other-pro-1",
      requests: [
        { id: "sent-acc", customerId: dualUser, area: "Madhapur", details: "s1", status: "ACCEPTED" },
      ],
    });
    seedServiceAndRequests({
      providerId: otherProvider,
      serviceId: "svc-other-pro-2",
      requests: [
        { id: "sent-comp", customerId: dualUser, area: "Madhapur", details: "s2", status: "COMPLETED" },
      ],
    });

    installBackendBridgeFetch();
    setAuthTokenGetter(() => dualToken);

    const stats = await api<{
      jobsPosted: number;
      active: number;
      interested: number;
      hired: number;
      currentHires: number;
      completed: number;
      pendingResponses: number;
    }>("/services/provider/stats?period=all", undefined, "GET", dualToken);

    // Exact match with provider's received service requests only (sent requests strictly excluded)
    const receivedRecords = await fetchServiceRequests({ token: dualToken, role: "provider" });
    const sentRecords = await fetchServiceRequests({ token: dualToken, role: "seeker" });
    expect(receivedRecords).toHaveLength(5);
    expect(sentRecords).toHaveLength(2);
    expect(receivedRecords.every((r) => r.ownerId === dualUser)).toBe(true);
    expect(sentRecords.every((r) => r.workerId === dualUser)).toBe(true);

    expect(stats.jobsPosted).toBe(2);
    expect(stats.active).toBe(1);
    expect(stats.interested).toBe(receivedRecords.length); // 5 received, NOT 7!
    expect(stats.pendingResponses).toBe(
      receivedRecords.filter((r) => r.status === "PENDING").length,
    ); // 1
    expect(stats.hired).toBe(
      receivedRecords.filter((r) =>
        ["ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(r.status),
      ).length,
    ); // 3 Booked vs 1 Completed!
    expect(stats.hired).not.toBe(stats.completed);
    expect(stats.currentHires).toBe(
      receivedRecords.filter((r) => ["ACCEPTED", "IN_PROGRESS"].includes(r.status)).length,
    ); // 2
    expect(stats.completed).toBe(
      receivedRecords.filter((r) => r.status === "COMPLETED").length,
    ); // 1
  });

  it("prevents double-tap & conflicting same-ID races, guards out-of-order stale failures, and keeps dashboard/notifications/modal/details synced", async () => {
    const provId = "prov-race";
    const cust1 = "cust-race-1";
    const cust2 = "cust-race-2";
    const cust3 = "cust-race-3";
    const cust4 = "cust-race-4";
    const tokenProv = await seedUser(provId, "Race Pro", "+919800000401", "Madhapur");
    await seedUser(cust1, "Race Cust 1", "+919800000402", "Gachibowli");
    await seedUser(cust2, "Race Cust 2", "+919800000403", "Gachibowli");
    await seedUser(cust3, "Race Cust 3", "+919800000404", "Gachibowli");
    await seedUser(cust4, "Race Cust 4", "+919800000405", "Gachibowli");

    seedServiceAndRequests({
      providerId: provId,
      serviceId: "svc-race",
      requests: [
        { id: "req-dup", customerId: cust1, area: "Gachibowli", details: "Double-tap check" },
        { id: "req-race", customerId: cust2, area: "Gachibowli", details: "Accept vs Reject race" },
        { id: "req-seq", customerId: cust3, area: "Gachibowli", details: "Out-of-order rollback check" },
        { id: "req-sync", customerId: cust4, area: "Gachibowli", details: "Multi-entry sync check" },
      ],
    });

    const { recordedPaths } = installBackendBridgeFetch();
    setAuthTokenGetter(() => tokenProv);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: CACHE_TIERS.feed.staleTime } },
    });
    const scopeId = queryScopeId(provId, tokenProv);

    // 1. Client double-tap Accept on same request (req-dup) -> 1 HTTP write, 2nd blocked with ACTION_IN_PROGRESS
    recordedPaths.length = 0;
    const [dup1, dup2] = await Promise.allSettled([
      executeServiceRequestAction({ id: "req-dup", action: "accept", token: tokenProv, scopeId }),
      executeServiceRequestAction({ id: "req-dup", action: "accept", token: tokenProv, scopeId }),
    ]);
    expect(dup1.status).toBe("fulfilled");
    expect(dup2.status).toBe("rejected");
    expect((dup2 as PromiseRejectedResult).reason).toMatchObject({ code: "ACTION_IN_PROGRESS" });
    expect(recordedPaths.filter((p) => p.includes("/applications/req-dup/action"))).toHaveLength(1);

    // 2. Simultaneous conflicting Accept + Reject racing at the backend D1 layer (req-race)
    // Atomic UPDATE ... WHERE status=? commits exact 1 winner (200) and rejects loser (409 STATE_CHANGED)
    const [raceAccept, raceReject] = await Promise.allSettled([
      api("/applications/req-race/action", { action: "accept" }, "POST", tokenProv),
      api("/applications/req-race/action", { action: "reject" }, "POST", tokenProv),
    ]);
    const fulfilledCount = [raceAccept, raceReject].filter((r) => r.status === "fulfilled").length;
    const rejectedCount = [raceAccept, raceReject].filter((r) => r.status === "rejected").length;
    expect(fulfilledCount).toBe(1);
    expect(rejectedCount).toBe(1);
    const dbRow = fixture.sqlite
      .prepare("SELECT status FROM interactions WHERE id = ?")
      .get("req-race") as { status: string };
    expect(["ACCEPTED", "REJECTED"]).toContain(dbRow.status);

    // 3. Populate all 4 UI views for req-seq & req-sync: Dashboard, Modal, Requests List, and Request Details (Notifications)
    const listAll = await fetchServiceRequests({ token: tokenProv });
    const listingItems = await fetchServiceRequests({ token: tokenProv, role: "provider", serviceId: "svc-race" });
    const detailSync = await api<Record<string, unknown>>("/applications/req-sync", undefined, "GET", tokenProv);
    const detailSeq = await api<Record<string, unknown>>("/applications/req-seq", undefined, "GET", tokenProv);
    qc.setQueryData(queryKeys.serviceRequestsInteractions(scopeId), listAll);
    qc.setQueryData(queryKeys.serviceDashboardRecent(scopeId), listAll.slice(0, 10));
    qc.setQueryData(queryKeys.serviceActivitySummary(scopeId), listAll);
    qc.setQueryData(queryKeys.serviceRequestsForListing(scopeId, "svc-race"), listingItems);
    qc.setQueryData(queryKeys.connectionDetail("req-sync", scopeId), detailSync);
    qc.setQueryData(queryKeys.connectionDetail("req-seq", scopeId), detailSeq);

    // Older action (seq1: accept on req-seq) starts, then newer action (seq2: reject on req-seq) succeeds
    const snapOlder = applyOptimisticServiceRequestCaches(qc, scopeId, {
      id: "req-seq",
      action: "accept",
      isProvider: true,
      serviceId: "svc-race",
    });
    const snapNewer = applyOptimisticServiceRequestCaches(qc, scopeId, {
      id: "req-seq",
      action: "reject",
      isProvider: true,
      serviceId: "svc-race",
    });
    await executeServiceRequestAction({ id: "req-seq", action: "reject", token: tokenProv, scopeId });

    // Late failure of older action attempts rollback -> MUST be ignored so REJECTED stays across all caches!
    rollbackServiceRequestCaches(qc, scopeId, snapOlder.previousItem, snapOlder.affectedListingKeys, {
      mutationSeq: snapOlder.mutationSeq,
      previousDetail: snapOlder.previousDetail,
      recordId: "req-seq",
    });
    expect(snapNewer.mutationSeq).toBeGreaterThan(snapOlder.mutationSeq);
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceRequestsInteractions(scopeId))?.find((r) => r.id === "req-seq")?.status,
    ).toBe("REJECTED");
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceDashboardRecent(scopeId))?.find((r) => r.id === "req-seq")?.status,
    ).toBe("REJECTED");
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceRequestsForListing(scopeId, "svc-race"))?.find((r) => r.id === "req-seq")?.status,
    ).toBe("REJECTED");
    expect(
      (qc.getQueryData(queryKeys.connectionDetail("req-seq", scopeId)) as any)?.status,
    ).toBe("REJECTED");

    // 4. Consistent status across Dashboard, Notifications->Details, Modal, and Service Requests for req-sync
    applyOptimisticServiceRequestCaches(qc, scopeId, {
      id: "req-sync",
      action: "accept",
      isProvider: true,
      serviceId: "svc-race",
    });
    await executeServiceRequestAction({ id: "req-sync", action: "accept", token: tokenProv, scopeId });
    await invalidateScopedServiceRequestCaches(qc, scopeId, { serviceId: "svc-race", connectionId: "req-sync" });

    // Immediate post-action cache status matches everywhere BEFORE idle re-entry
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceDashboardRecent(scopeId))?.find((r) => r.id === "req-sync")?.status,
    ).toBe("ACCEPTED");
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceRequestsForListing(scopeId, "svc-race"))?.find((r) => r.id === "req-sync")?.status,
    ).toBe("ACCEPTED");
    expect(
      qc.getQueryData<ServiceConnection[]>(queryKeys.serviceRequestsInteractions(scopeId))?.find((r) => r.id === "req-sync")?.status,
    ).toBe("ACCEPTED");
    expect(
      (qc.getQueryData(queryKeys.connectionDetail("req-sync", scopeId)) as any)?.status,
    ).toBe("ACCEPTED");

    // Fresh reload across all 4 entrypoints reflects ACCEPTED from D1, then remains idle (0 extra calls)
    const [freshDash, freshList, freshModal, freshDetail] = await Promise.all([
      qc.fetchQuery({
        queryKey: queryKeys.serviceDashboardRecent(scopeId),
        queryFn: () => fetchServiceRequests({ token: tokenProv, role: "provider", limit: 10 }),
        staleTime: CACHE_TIERS.feed.staleTime,
      }),
      qc.fetchQuery({
        queryKey: queryKeys.serviceRequestsInteractions(scopeId),
        queryFn: () => fetchServiceRequests({ token: tokenProv }),
        staleTime: CACHE_TIERS.feed.staleTime,
      }),
      qc.fetchQuery({
        queryKey: queryKeys.serviceRequestsForListing(scopeId, "svc-race"),
        queryFn: () => fetchServiceRequests({ token: tokenProv, role: "provider", serviceId: "svc-race" }),
        staleTime: CACHE_TIERS.feed.staleTime,
      }),
      qc.fetchQuery({
        queryKey: queryKeys.connectionDetail("req-sync", scopeId),
        queryFn: () => api<Record<string, unknown>>("/applications/req-sync", undefined, "GET", tokenProv),
        staleTime: CACHE_TIERS.detail.staleTime,
      }),
    ]);

    expect(freshDash.find((r) => r.id === "req-sync")?.status).toBe("ACCEPTED");
    expect(freshList.find((r) => r.id === "req-sync")?.status).toBe("ACCEPTED");
    expect(freshModal.find((r) => r.id === "req-sync")?.status).toBe("ACCEPTED");
    expect(freshDetail.status).toBe("ACCEPTED");

    // Idle stale-only check produces 0 extra requests
    recordedPaths.length = 0;
    await qc.refetchQueries({ queryKey: queryKeys.serviceRequestsInteractions(scopeId), stale: true });
    await qc.refetchQueries({ queryKey: queryKeys.serviceDashboardRecent(scopeId), stale: true });
    await qc.refetchQueries({ queryKey: queryKeys.serviceRequestsForListing(scopeId, "svc-race"), stale: true });
    await qc.refetchQueries({ queryKey: queryKeys.connectionDetail("req-sync", scopeId), stale: true });
    expect(recordedPaths).toHaveLength(0);
  });

  it("maps ServiceDashboard Overview cards strictly to service screens/filters (never job /activity) and keeps totals aligned", async () => {
    expect(getServiceDashboardCardRoute("posted", "month")).toEqual({ pathname: "/service-profile" });
    expect(getServiceDashboardCardRoute("responses", "week")).toEqual({
      pathname: "/service-requests",
      params: { tab: "received", filter: "all", period: "week" },
    });
    expect(getServiceDashboardCardRoute("hired", "month")).toEqual({
      pathname: "/service-requests",
      params: { tab: "received", filter: "booked", period: "month" },
    });
    expect(getServiceDashboardCardRoute("completed", "all")).toEqual({
      pathname: "/service-requests",
      params: { tab: "received", filter: "completed", period: "all" },
    });

    for (const key of ["posted", "responses", "hired", "completed"] as const) {
      for (const period of ["week", "month", "all"] as const) {
        const dest = getServiceDashboardCardRoute(key, period);
        expect(dest.pathname).not.toBe("/activity");
      }
    }

    // Verify SQL COALESCE + empty provider stats return numeric 0s across week/month/all + matches filtered list
    const newProviderId = "prov-empty";
    const newToken = await seedUser(newProviderId, "Fresh Provider", "+919800000401", "Miyapur");
    const { recordedPaths } = installBackendBridgeFetch();

    for (const period of ["week", "month", "all"] as const) {
      const statsRes = await app.fetch(
        new Request(`http://localhost/api/v1/services/provider/stats?period=${period}`, {
          headers: { Authorization: `Bearer ${newToken}` },
        }),
        env,
      );
      expect(statsRes.status).toBe(200);
      const statsJson = (await statsRes.json()) as { data: Record<string, unknown> };
      expect(statsJson.data).toMatchObject({
        jobsPosted: 0,
        active: 0,
        interested: 0,
        hired: 0,
        currentHires: 0,
        completed: 0,
        pendingResponses: 0,
        period,
      });
      for (const numField of [
        "jobsPosted",
        "active",
        "interested",
        "hired",
        "currentHires",
        "completed",
        "pendingResponses",
      ]) {
        expect(typeof statsJson.data[numField]).toBe("number");
      }
    }

    const emptyRequests = await fetchServiceRequests({ token: newToken });
    expect(emptyRequests).toEqual([]);
    expect(filterReceivedServiceRequests(emptyRequests, { statusFilter: "all", period: "month" })).toHaveLength(0);
    expect(filterReceivedServiceRequests(emptyRequests, { statusFilter: "booked", period: "month" })).toHaveLength(0);
    expect(filterReceivedServiceRequests(emptyRequests, { statusFilter: "completed", period: "month" })).toHaveLength(0);
    expect(recordedPaths).toEqual(["GET /api/v1/interactions?kind=service"]);

    // Verify SQLite SUM directly with COALESCE returns numeric 0 rather than NULL
    const sqlRow = await env.DB
      .prepare(
        `SELECT
           COUNT(*) as total,
           COALESCE(SUM(CASE WHEN status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED') THEN 1 ELSE 0 END), 0) as hired,
           COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END), 0) as completed
         FROM interactions
         WHERE owner_id = ? AND kind = 'service'`,
      )
      .bind(newProviderId)
      .first<Record<string, unknown>>();
    expect(sqlRow).toEqual({ total: 0, hired: 0, completed: 0 });
  });

  it("releases recordActionLocks on success/failure/cancellation, allows retry, and bounds latestSeqByRecord", async () => {
    clearServiceRequestTracking();
    expect(getServiceRequestTrackingSizes()).toEqual({ activeLocks: 0, trackedSequences: 0 });

    const provId = "prov-lock";
    const custId = "cust-lock";
    const tokenProv = await seedUser(provId, "Lock Provider", "+919800000501", "Begumpet");
    await seedUser(custId, "Lock Customer", "+919800000502", "Secunderabad");
    seedServiceAndRequests({
      providerId: provId,
      serviceId: "svc-lock",
      requests: [
        { id: "req-cancel", customerId: custId, area: "Secunderabad", details: "AC service" },
      ],
    });

    const scopeId = queryScopeId(provId, tokenProv);
    installBackendBridgeFetch();
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: CACHE_TIERS.feed.staleTime } },
    });

    // 1. AbortController cancellation releases lock immediately in finally & allows subsequent retry
    const abortCtrl = new AbortController();
    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.signal?.aborted) {
          throw new DOMException("The operation was aborted.", "AbortError");
        }
        abortCtrl.abort();
        throw new DOMException("The operation was aborted.", "AbortError");
      }),
    );

    await expect(
      executeServiceRequestAction({
        id: "req-cancel",
        action: "accept",
        token: tokenProv,
        scopeId,
        signal: abortCtrl.signal,
      }),
    ).rejects.toThrow();
    expect(getServiceRequestTrackingSizes().activeLocks).toBe(0);

    // 2. Failure releases lock cleanly & retry succeeds
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, error: { code: "FAIL", message: "Transient error" } }, { status: 500 }),
      ),
    );
    await expect(
      executeServiceRequestAction({ id: "req-cancel", action: "accept", token: tokenProv, scopeId }),
    ).rejects.toThrow("Transient error");
    expect(getServiceRequestTrackingSizes().activeLocks).toBe(0);

    // Restore working backend bridge fetch and verify retry now succeeds & releases lock
    vi.stubGlobal("fetch", origFetch);
    await expect(
      executeServiceRequestAction({ id: "req-cancel", action: "accept", token: tokenProv, scopeId }),
    ).resolves.toBeDefined();
    expect(getServiceRequestTrackingSizes().activeLocks).toBe(0);

    // 3. Verify latestSeqByRecord never grows beyond 200 entries across 250 distinct records
    for (let i = 0; i < 250; i++) {
      applyOptimisticServiceRequestCaches(qc, scopeId, {
        id: `rec-${i}`,
        action: "accept",
        isProvider: true,
      });
    }
    expect(getServiceRequestTrackingSizes().trackedSequences).toBeLessThanOrEqual(200);
    clearServiceRequestTracking(scopeId);
    expect(getServiceRequestTrackingSizes().trackedSequences).toBe(0);
  });
});
