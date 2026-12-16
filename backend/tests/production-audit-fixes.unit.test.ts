import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { hash } from "../src/modules/auth/session";

const repo = vi.hoisted(() => ({
  createUserSession: vi.fn(),
  findActiveSession: vi.fn(),
  consumeRollingRateLimits: vi.fn(),
  findPhoneOwners: vi.fn(async () => []),
  areSamePhoneNumber: vi.fn(() => false),
  revokeSession: vi.fn(),
  extendSessionExpiry: vi.fn(),
  upsertOtpDevice: vi.fn(),
  writeAuthEvent: vi.fn(),
  cleanupExpiredOtpRecords: vi.fn(),
}));

vi.mock("../src/modules/auth/repository", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/modules/auth/repository")>();
  return { ...actual, ...repo };
});

function makeMockDb(handlers: {
  first?: (sql: string, args: unknown[]) => unknown;
  all?: (sql: string, args: unknown[]) => { results: unknown[]; success?: boolean };
  run?: (sql: string, args: unknown[]) => { success: boolean; meta: { changes: number } };
}) {
  const executed: Array<{ sql: string; args: unknown[] }> = [];
  const prepare = vi.fn((sql: string) => {
    const stmt = {
      sql,
      args: [] as unknown[],
      bind(...args: unknown[]) {
        stmt.args = args;
        return stmt;
      },
      async first() {
        executed.push({ sql, args: stmt.args });
        if (sql.includes("INSERT INTO rate_limits")) return { count: 1 };
        return handlers.first ? handlers.first(sql, stmt.args) : null;
      },
      async all() {
        executed.push({ sql, args: stmt.args });
        return handlers.all ? handlers.all(sql, stmt.args) : { results: [], success: true };
      },
      async run() {
        executed.push({ sql, args: stmt.args });
        return handlers.run ? handlers.run(sql, stmt.args) : { success: true, meta: { changes: 1 } };
      },
    };
    return stmt;
  });

  const batch = vi.fn(async (stmts: Array<{ sql: string; args: unknown[]; all: () => Promise<unknown> }>) => {
    const out: unknown[] = [];
    for (const s of stmts) {
      executed.push({ sql: s.sql, args: s.args });
      out.push(handlers.all ? handlers.all(s.sql, s.args) : { results: [], success: true });
    }
    return out;
  });

  return { DB: { prepare, batch } as any, executed };
}

let env: any;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  repo.consumeRollingRateLimits.mockResolvedValue({ allowed: true });
  repo.findActiveSession.mockResolvedValue({ id: "user-1", name: "Test User", area: "Madhapur", expiresAt: Math.floor(Date.now() / 1000) + 3600 });
});

describe("production audit security & privacy fixes", () => {
  it("blocks unauthenticated and non-admin writes to /categories and /roles", async () => {
    const mock = makeMockDb({});
    env = { DB: mock.DB, APP_ENV: "production", ADMIN_USER_IDS: "admin-1", ALLOWED_ORIGIN: "https://bulao.in" };

    const anonCat = await app.request("https://example.test/api/v1/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "hacked", name: "Hacked" }),
    }, env);
    expect(anonCat.status).toBe(401);

    const userRole = await app.request("https://example.test/api/v1/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({ id: "hacked", categoryId: "food", name: "Hacked" }),
    }, env);
    expect(userRole.status).toBe(403);
  });

  it("blocks staging rating bypass when user has no completed interaction", async () => {
    const mock = makeMockDb({
      first: (sql) => {
        if (sql.includes("FROM service_profiles")) return { providerId: "provider-2" };
        if (sql.includes("FROM users WHERE id IN")) return { count: 2 };
        if (sql.includes("FROM blocks")) return null;
        if (sql.includes("FROM interactions")) return null;
        return null;
      },
    });
    env = { DB: mock.DB, APP_ENV: "staging", ALLOWED_ORIGIN: "https://bulao.in" };

    const res = await app.request("https://example.test/api/v1/services/svc-1/ratings", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({ stars: 5, feedback: "Fake staging review", images: [] }),
    }, env);
    expect(res.status).toBe(403);
    const body = await res.json() as any;
    expect(body.error.code).toBe("RATING_NOT_ALLOWED");
  });

  it("masks exact job coordinates on public profile and provider active-jobs endpoints", async () => {
    const mock = makeMockDb({
      first: (sql) => {
        if (sql.includes("FROM users WHERE id=?")) {
          return {
            id: "owner-1",
            name: "Owner",
            area: "Secret Home Area",
            photoUrl: null,
            phone: "+919876543210",
            phoneVerified: 1,
            createdAt: 1700000000,
            completed: 1,
            acceptedJobs: 1,
            currentHires: 0,
            jobsPosted: 1,
            activeJobsPosted: 1,
            lateCancellations: 0,
            preAcceptanceWithdrawals: 0,
          };
        }
        return null;
      },
      all: (sql) => {
        if (sql.includes("FROM jobs j")) {
          return {
            results: [{
              id: "job-1",
              ownerId: "owner-1",
              roleId: "cook",
              categoryId: "food",
              title: "Home Cook",
              area: "Madhapur",
              latitude: 17.448123,
              longitude: 78.391456,
              details: "Daily cooking",
              workers: 1,
              payPaise: 50000,
              payUnit: "day",
              status: "PUBLISHED",
              createdAt: 1700000000,
            }],
            success: true,
          };
        }
        return { results: [], success: true };
      },
    });
    env = { DB: mock.DB, APP_ENV: "production", ALLOWED_ORIGIN: "https://bulao.in" };

    const profileRes = await app.request("https://example.test/api/v1/profiles/owner-1", {}, env);
    expect(profileRes.status).toBe(200);
    const profileBody = await profileRes.json() as any;
    expect(profileBody.data.activeJobs[0].latitude).toBeNull();
    expect(profileBody.data.activeJobs[0].longitude).toBeNull();
    expect(profileBody.data.activeJobs[0].mapLatitude).toBe(17.4);
    expect(profileBody.data.activeJobs[0].mapLongitude).toBe(78.4);

    const activeJobsRes = await app.request("https://example.test/api/v1/jobs/provider/owner-1/active", {}, env);
    expect(activeJobsRes.status).toBe(200);
    const activeJobsBody = await activeJobsRes.json() as any;
    expect(activeJobsBody.data[0].latitude).toBeNull();
    expect(activeJobsBody.data[0].longitude).toBeNull();
    expect(activeJobsBody.data[0].mapLatitude).toBe(17.4);
  });

  it("uses SQL column check in reject_completion and rejects replayed widget tokens", async () => {
    const mock = makeMockDb({
      first: (sql) => {
        if (sql.includes("SELECT * FROM interactions WHERE id=?")) {
          return {
            id: "inter-1",
            job_id: "job-1",
            service_id: null,
            owner_id: "user-1",
            worker_id: "worker-2",
            status: "IN_PROGRESS",
            owner_confirmed_at: null,
            worker_confirmed_at: 1700000100,
            kind: "job",
          };
        }
        if (sql.includes("UPDATE interactions")) {
          return { id: "inter-1", status: "IN_PROGRESS", completionRejectedAt: 1700000200, completionRejectedBy: "user-1" };
        }
        return null;
      },
    });
    env = {
      DB: mock.DB,
      APP_ENV: "production",
      AUTH_HASH_KEY: "test-only-fingerprint-secret-00000000",
      MSG91_AUTH_KEY: "test-provider-key",
      AUTH_EVENTS: { send: async () => {} },
      ALLOWED_ORIGIN: "https://bulao.in",
    };

    const rejectRes = await app.request("https://example.test/api/v1/interactions/inter-1/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({ action: "reject_completion", reason: "Work incomplete" }),
    }, env);
    expect(rejectRes.status).toBe(200);
    const updateSql = mock.executed.find((e) => e.sql.includes("UPDATE interactions"))?.sql || "";
    expect(updateSql).toContain("owner_confirmed_at IS NULL");
    expect(updateSql).not.toContain("AND null IS NULL");

    repo.consumeRollingRateLimits
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ allowed: false, violatedKey: `rl:wt:${await hash("used-proof")}`, retryAfter: 3600 });
    const replayRes = await app.request("https://example.test/api/v1/auth/verify-widget-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
      body: JSON.stringify({ identifier: "+919999999991", accessToken: "used-proof" }),
    }, env, { waitUntil() {}, passThroughOnException() {} } as never);
    expect(replayRes.status).toBe(400);
    expect(((await replayRes.json()) as any).error.code).toBe("WIDGET_TOKEN_INVALID");
  });

  it("sets expires_at on rateLimit writes and handles 200 concurrent Hono requests cleanly", async () => {
    const mock = makeMockDb({});
    env = { DB: mock.DB, APP_ENV: "production", ALLOWED_ORIGIN: "https://bulao.in" };

    await app.request("https://example.test/api/v1/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({ id: "test", name: "Test" }),
    }, { ...env, ADMIN_USER_IDS: "user-1" });
    const rlSql = mock.executed.find((e) => e.sql.includes("INSERT INTO rate_limits"))?.sql || "";
    expect(rlSql).toContain("expires_at");

    const started = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 200 }, () =>
        app.request("https://example.test/api/v1/health", {}, env),
      ),
    );
    const elapsedMs = performance.now() - started;
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(elapsedMs).toBeLessThan(5000);
  });

  it("enforces suspended=0 and blocks check on applicant phone numbers in GET /jobs/:id", async () => {
    const mock = makeMockDb({
      first: (sql) => {
        if (sql.includes("FROM jobs j")) {
          return {
            id: "job-1",
            ownerId: "user-1",
            categoryId: "tuition",
            roleId: "school-tuition",
            title: "Maths Tutor",
            customTitle: "Maths Tutor",
            categoryName: "Tuition",
            categoryIcon: "📚",
            roleName: "School tuition",
            roleIcon: "📖",
            area: "Madhapur",
            address: "123 Main St",
            latitude: 17.448,
            longitude: 78.391,
            startsAt: 1700000000,
            duration: "ongoing",
            endsAt: null,
            hours: "full",
            startTime: "09:00",
            endTime: "17:00",
            workers: 1,
            acceptedCount: 1,
            completedCount: 0,
            experience: "any",
            payPaise: 500000,
            payUnit: "month",
            paidWhen: "monthly",
            extras: "[]",
            details: "Home tuition",
            formData: null,
            repostedFromJobId: null,
            status: "PUBLISHED",
            createdAt: 1700000000,
            ownerName: "Owner",
            ownerPhone: "9876543210",
            ownerPhotoUrl: null,
            ownerVerified: 1,
            ownerRating: null,
            ownerReviewsCount: 0,
          };
        }
        if (sql.includes("COUNT(DISTINCT worker_id)")) return { count: 1 };
        return null;
      },
      all: (sql) => {
        if (sql.includes("FROM interactions i")) {
          return {
            results: [{
              applicationId: "app-1",
              id: "worker-blocked",
              name: "Blocked Worker",
              phone: null,
              area: "Kondapur",
              photoUrl: null,
              appliedAt: 1700000000,
              rating: null,
              totalReviews: 0,
              reviewedByProvider: 0,
              ownerConfirmedAt: null,
              workerConfirmedAt: null,
              completionRejectedAt: null,
              completionRejectedBy: null,
              completionRejectionReason: null,
              cancellationReason: null,
              status: "ACCEPTED",
            }],
            success: true,
          };
        }
        return { results: [], success: true };
      },
    });
    env = { DB: mock.DB, APP_ENV: "production", ALLOWED_ORIGIN: "https://bulao.in" };

    const res = await app.request("https://example.test/api/v1/jobs/job-1", {
      headers: { Authorization: "Bearer valid-user-token" },
    }, env);
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data.applicants[0].phone).toBeNull();
    const applicantSql = mock.executed.find((e) => e.sql.includes("FROM interactions i") && e.sql.includes("as phone"))?.sql || "";
    expect(applicantSql).toContain("u.suspended=0");
    expect(applicantSql).toContain("FROM blocks");
  });

  it("consolidates GET /jobs/provider/stats into 2 D1 aggregation queries", async () => {
    const mock = makeMockDb({
      first: (sql) => {
        if (sql.includes("FROM jobs") && sql.includes("currentJobsCount")) {
          return { total: 4, active: 2, currentJobsCount: 3, previousJobsCount: 1 };
        }
        if (sql.includes("FROM interactions") && sql.includes("pendingResponses")) {
          return {
            allResponses: 10,
            pendingResponses: 3,
            allAccepted: 5,
            allCompleted: 2,
            currentHires: 3,
            currentResponses: 6,
            previousResponses: 3,
            currentAccepted: 4,
            previousAccepted: 2,
            currentCompleted: 2,
          };
        }
        return null;
      },
    });
    env = { DB: mock.DB, APP_ENV: "production", ALLOWED_ORIGIN: "https://bulao.in" };

    const res = await app.request("https://example.test/api/v1/jobs/provider/stats?period=month", {
      headers: { Authorization: "Bearer valid-user-token" },
    }, env);
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data).toMatchObject({
      jobsPosted: 4,
      active: 2,
      interested: 6,
      hired: 5,
      currentHires: 3,
      completed: 2,
      pendingResponses: 3,
      trends: {
        jobsPosted: 200,
        interested: 100,
        hired: 100,
        active: null,
      },
    });
    const statsQueries = mock.executed.filter((e) => !e.sql.includes("FROM sessions"));
    expect(statsQueries).toHaveLength(2);
  });

  it("formats providerPhone and ownerPhone on GET /services discovery", async () => {
    const mock = makeMockDb({
      all: (sql) => {
        if (sql.includes("FROM service_profiles p")) {
          return {
            results: [{
              id: "svc-1",
              userId: "provider-1",
              title: "AC Repair",
              providerName: "Ravi",
              providerPhoto: null,
              shopPhotoUrl: null,
              categoryIcon: "❄️",
              providerPhone: "+919876543210",
              ownerPhone: null,
              providerVerified: 1,
              category: "AC",
              categoryId: "ac",
              area: "Madhapur",
              latitude: 17.448,
              longitude: 78.391,
              radiusKm: 10,
              experienceYears: 5,
              experience: 5,
              available: 1,
              serviceMode: "doorstep",
              pricingModel: "fixed",
              basePricePaise: 50000,
              operatingHours: null,
              portfolioUrls: "[]",
              offeredServices: "[]",
              phoneVisible: 1,
              rating: 4.8,
              totalReviews: 10,
              ownerRating: 4.8,
              ownerReviewsCount: 10,
            }],
            success: true,
          };
        }
        return { results: [], success: true };
      },
    });
    env = { DB: mock.DB, APP_ENV: "production", ALLOWED_ORIGIN: "https://bulao.in" };

    const res = await app.request("https://example.test/api/v1/services?latitude=17.448&longitude=78.391&radiusKm=5", {}, env);
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data.items[0].providerPhone).toBe("9876543210");
  });

  it("enforces atomic rolling >= 1000ms Nominatim spacing across second boundaries while bypassing limit on cache hits", async () => {
    const rollingRows = new Map<string, number>();
    const geoCache = new Map<string, string>();
    const mockDb = {
      prepare(sql: string) {
        let bound: unknown[] = [];
        return {
          bind(...args: unknown[]) { bound = args; return this; },
          async first() {
            if (sql.includes("INSERT INTO rate_limits") && sql.includes("geo-global:nominatim-ms")) {
              const nowMs = Number(bound[0]);
              const prevMs = rollingRows.get("geo-global:nominatim-ms");
              if (prevMs === undefined || nowMs - prevMs >= 1000) {
                rollingRows.set("geo-global:nominatim-ms", nowMs);
                return { count: nowMs };
              }
              return null;
            }
            if (sql.includes("INSERT INTO rate_limits")) {
              return { count: 1 };
            }
            if (sql.includes("FROM geo_cache")) {
              const payload = geoCache.get(String(bound[0]));
              return payload ? { payload } : null;
            }
            return null;
          },
          async run() {
            if (sql.includes("INSERT INTO geo_cache")) {
              geoCache.set(String(bound[0]), String(bound[1]));
            }
            return { success: true, meta: { changes: 1 } };
          },
          async all() { return { results: [], success: true }; },
        };
      },
    } as unknown as D1Database;

    const fetchMock = vi.fn(async () => new Response(JSON.stringify([
      { name: "Madhapur", display_name: "Madhapur, Hyderabad", lat: "17.448", lon: "78.391", osm_type: "node", osm_id: 1 },
    ]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    let fakeNow = 1_700_000_000_950; // .950s
    const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => fakeNow);
    try {
      env = { DB: mockDb, APP_ENV: "production", ALLOWED_ORIGIN: "https://bulao.in" };
      // 1. First /search at .950s succeeds and populates geo_cache
      const s1 = await app.request("https://example.test/api/v1/search?q=Madhapur", {
        headers: { Authorization: "Bearer valid-user-token" },
      }, env);
      expect(s1.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // 2. Cache hit 50ms later does NOT consume external capacity
      fakeNow = 1_700_000_001_000;
      const s1Cached = await app.request("https://example.test/api/v1/search?q=Madhapur", {
        headers: { Authorization: "Bearer valid-user-token" },
      }, env);
      expect(s1Cached.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // 3. Uncached /reverse-geocode at 1001.050s (only 100ms after s1, across second boundary!) is rejected
      fakeNow = 1_700_000_001_050;
      const revBlocked = await app.request("https://example.test/api/v1/reverse-geocode?lat=17.448&lon=78.391", {
        headers: { Authorization: "Bearer valid-user-token" },
      }, env);
      expect(revBlocked.status).toBe(429);
      expect(revBlocked.headers.get("Retry-After")).toBe("1");

      // 4. Uncached /reverse-geocode at 1001.950s (1,000ms after s1) succeeds
      fakeNow = 1_700_000_001_950;
      const revAllowed = await app.request("https://example.test/api/v1/reverse-geocode?lat=17.448&lon=78.391", {
        headers: { Authorization: "Bearer valid-user-token" },
      }, env);
      expect(revAllowed.status).toBe(200);
    } finally {
      dateSpy.mockRestore();
    }
  });
});
