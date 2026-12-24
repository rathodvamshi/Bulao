import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import type { Env } from "../src/config/env";
import { hash as sha256 } from "../src/modules/auth/session";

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
      for (const s of stmts) {
        if (/^\s*SELECT\b/i.test(s.sql)) {
          out.push(await s.all());
        } else {
          out.push(await s.run());
        }
      }
      return out;
    },
  } as unknown as D1Database;

  return { sqlite, db };
}

let fixture: ReturnType<typeof createMigratedSqliteD1>;
let env: Env;

beforeEach(() => {
  fixture = createMigratedSqliteD1();
  env = {
    DB: fixture.db,
    APP_ENV: "development",
    OTP_PROVIDER: "development",
    DEV_OTP: "123456",
    DEV_PHONES: "+919999999991,+919999999992,+919999999993,+919999999994",
    ALLOWED_ORIGIN: "http://localhost:8081",
  };
});

afterEach(() => fixture.sqlite.close());

const dummyCtx = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;

async function call(pathUrl: string, body?: unknown, token?: string, method?: string) {
  const response = await app.fetch(
    new Request(`http://localhost/api/v1${pathUrl}`, {
      method: method ?? (body !== undefined ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
    env,
    dummyCtx,
  );
  return {
    status: response.status,
    ...((await response.json()) as { data: any; error: any; success: boolean }),
  };
}

async function register(phone: string, name: string) {
  const userId = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const token = `tok_${crypto.randomUUID().replace(/-/g, "")}`;
  const tokenHash = await sha256(token);
  const ts = Math.floor(Date.now() / 1000);
  fixture.sqlite
    .prepare(
      `INSERT INTO users (id, phone, name, area, suspended, created_at, phone_verified)
       VALUES (?, ?, ?, 'Madhapur', 0, ?, 1)`,
    )
    .run(userId, phone, name, ts);
  fixture.sqlite
    .prepare(
      `INSERT INTO sessions (hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(tokenHash, userId, ts + 86400, ts);
  return { token, userId };
}

describe("organizations end-to-end", () => {
  it("creates an organization without mutating personal users.name and rounds coordinates", async () => {
    const owner = await register("+919999999991", "Ramesh");

    const created = await call(
      "/organizations",
      {
        name: "Ramesh Home Tuitions",
        orgType: "education_tuition",
        area: "Madhapur",
        latitude: 17.4483,
        longitude: 78.3915,
        about: "Home and online tuitions for class 6-10",
        usesJobs: true,
        usesServices: true,
      },
      owner.token,
    );

    expect(created.status).toBe(200);
    expect(created.data.name).toBe("Ramesh Home Tuitions");
    expect(created.data.handle).toContain("ramesh-home-tuitions");
    expect(created.data.coarseLat).toBe(17.4);
    expect(created.data.coarseLng).toBe(78.4);
    expect(created.data.verificationStatus).toBe("unverified");

    const userRow = fixture.sqlite
      .prepare("SELECT name FROM users WHERE id = ?")
      .get(owner.userId) as { name: string };
    expect(userRow.name).toBe("Ramesh");
  });

  it("locks verified brand names and prevents duplicate registrationId", async () => {
    const u1 = await register("+919999999991", "DMart HR");
    const u2 = await register("+919999999992", "Copycat");

    const org1 = await call(
      "/organizations",
      {
        name: "DMart",
        orgType: "retail",
        area: "Madhapur",
        latitude: 17.45,
        longitude: 78.39,
        registrationId: "GST36AABCA1234F1Z5",
        usesJobs: true,
      },
      u1.token,
    );
    expect(org1.status).toBe(200);

    fixture.sqlite
      .prepare("UPDATE organizations SET verification_status = 'verified' WHERE id = ?")
      .run(org1.data.id);

    const copycatName = await call(
      "/organizations",
      {
        name: "DMart",
        orgType: "retail",
        area: "Kukatpally",
        latitude: 17.49,
        longitude: 78.4,
        usesJobs: true,
      },
      u2.token,
    );
    expect(copycatName.status).toBe(409);
    expect(copycatName.error.code).toBe("BRAND_NAME_LOCKED");

    const copycatReg = await call(
      "/organizations",
      {
        name: "Other Store",
        orgType: "retail",
        area: "Kukatpally",
        latitude: 17.49,
        longitude: 78.4,
        registrationId: "GST36AABCA1234F1Z5",
        usesJobs: true,
      },
      u2.token,
    );
    expect(copycatReg.status).toBe(409);
    expect(copycatReg.error.code).toBe("REGISTRATION_ID_TAKEN");
  });

  it("searches nearby orgs, supports nearest/farthest/highest_rated without hiding unrated orgs", async () => {
    const u1 = await register("+919999999991", "Owner 1");
    const u2 = await register("+919999999992", "Owner 2");
    const u3 = await register("+919999999993", "Worker");

    const nearUnrated = await call(
      "/organizations",
      {
        name: "New Local Tuition",
        orgType: "education_tuition",
        area: "Madhapur",
        latitude: 17.44,
        longitude: 78.39,
        usesJobs: true,
      },
      u1.token,
    );
    expect(nearUnrated.status).toBe(200);

    const farRated = await call(
      "/organizations",
      {
        name: "DMart",
        orgType: "retail",
        area: "Secunderabad",
        latitude: 17.44,
        longitude: 78.5,
        usesJobs: true,
      },
      u2.token,
    );
    expect(farRated.status).toBe(200);

    const ts = Math.floor(Date.now() / 1000);
    const catRole = fixture.sqlite
      .prepare("SELECT category_id, id FROM roles LIMIT 1")
      .get() as { category_id: string; id: string };
    fixture.sqlite
      .prepare(
        `INSERT INTO jobs (id, owner_id, category_id, role_id, area, latitude, longitude, starts_at, workers, pay_paise, pay_unit, details, status, organization_id, created_at)
         VALUES ('job_hist_1', ?, ?, ?, 'Secunderabad', 17.44, 78.5, ?, 1, 50000, 'day', 'Done', 'PUBLISHED', ?, ?)`,
      )
      .run(u2.userId, catRole.category_id, catRole.id, ts - 1000, farRated.data.id, ts - 2000);
    fixture.sqlite
      .prepare(
        `INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, owner_confirmed_at, worker_confirmed_at, created_at)
         VALUES ('int_hist_1', 'job', 'job_hist_1', ?, ?, 'COMPLETED', ?, ?, ?)`,
      )
      .run(u2.userId, u3.userId, ts - 1000, ts - 1000, ts - 1000);
    fixture.sqlite
      .prepare("UPDATE jobs SET status = 'COMPLETED' WHERE id = 'job_hist_1'")
      .run();
    fixture.sqlite
      .prepare(
        `INSERT INTO reviews (id, interaction_id, author_id, target_id, stars, body, created_at)
         VALUES ('rev_1', 'int_hist_1', ?, ?, 5, 'Great!', ?)`,
      )
      .run(u3.userId, u2.userId, ts - 500);

    const nearestRes = await call("/organizations/search?lat=17.44&lng=78.39&sort=nearest");
    expect(nearestRes.status).toBe(200);
    expect(nearestRes.data.items.map((i: any) => i.name)).toEqual([
      "New Local Tuition",
      "DMart",
    ]);

    const farthestRes = await call("/organizations/search?lat=17.44&lng=78.39&sort=farthest");
    expect(farthestRes.data.items.map((i: any) => i.name)).toEqual([
      "DMart",
      "New Local Tuition",
    ]);

    const ratedRes = await call("/organizations/search?lat=17.44&lng=78.39&sort=highest_rated");
    expect(ratedRes.data.items.map((i: any) => i.name)).toEqual([
      "DMart",
      "New Local Tuition",
    ]);
    expect(ratedRes.data.items[1].isNew).toBe(true);
    expect(ratedRes.data.items[1].rating).toBeNull();
  });

  it("links posted jobs to org, notifies followers, and reverts cleanly on org delete", async () => {
    const owner = await register("+919999999991", "Ramesh");
    const follower = await register("+919999999992", "Sita");

    const org = await call(
      "/organizations",
      {
        name: "Ramesh Tuitions",
        orgType: "education_tuition",
        area: "Madhapur",
        latitude: 17.45,
        longitude: 78.39,
        usesJobs: true,
      },
      owner.token,
    );
    expect(org.status).toBe(200);

    const followRes = await call(`/organizations/${org.data.id}/follow`, {}, follower.token, "POST");
    expect(followRes.status).toBe(200);
    expect(followRes.data.following).toBe(true);

    const startsAt = Math.floor(Date.now() / 1000) + 86400;
    const catRole = fixture.sqlite
      .prepare("SELECT category_id, id FROM roles LIMIT 1")
      .get() as { category_id: string; id: string };
    const jobRes = await call(
      "/jobs",
      {
        categoryId: catRole.category_id,
        roleId: catRole.id,
        area: "Madhapur",
        latitude: 17.45,
        longitude: 78.39,
        startsAt,
        workers: 2,
        payPaise: 50000,
        payUnit: "day",
        title: "Need Delivery Helper",
        details: "Morning shift delivery helper needed",
        submissionKey: "org-test-sub-key-1234",
        organizationId: org.data.id,
      },
      owner.token,
    );
    expect(jobRes.status).toBe(200);

    const pub = await call(`/organizations/${org.data.id}`, undefined, follower.token);
    expect(pub.status).toBe(200);
    expect(pub.data.activeJobsCount).toBe(1);
    expect(pub.data.activeJobs.length).toBe(1);
    expect(pub.data.isFollowing).toBe(true);

    // Unified Provider Public Profile shows Business name & public area tag when active
    const unifiedPub = await call(`/profiles/${owner.userId}?role=provider`, undefined, follower.token);
    expect(unifiedPub.status).toBe(200);
    expect(unifiedPub.data.isBusiness).toBe(true);
    expect(unifiedPub.data.name).toBe("Ramesh Tuitions");
    expect(unifiedPub.data.area).toBe("Madhapur");

    // Pausing Business Mode reverts Provider Public Profile back to personal name
    const paused = await call(`/organizations/${org.data.id}`, { status: "inactive" }, owner.token, "PATCH");
    expect(paused.status).toBe(200);
    const unifiedPaused = await call(`/profiles/${owner.userId}?role=provider`, undefined, follower.token);
    expect(unifiedPaused.status).toBe(200);
    expect(unifiedPaused.data.isBusiness).toBe(false);
    expect(unifiedPaused.data.name).toBe("Ramesh");

    // Resume Business Mode for remaining assertions
    await call(`/organizations/${org.data.id}`, { status: "active" }, owner.token, "PATCH");

    // Normal job feed & job detail show the Organization Name ("Ramesh Tuitions")
    const nearbyJobs = await call("/jobs?latitude=17.45&longitude=78.39&radiusKm=5", undefined, follower.token);
    expect(nearbyJobs.status).toBe(200);
    const postedJobInFeed = nearbyJobs.data.items.find((j: any) => j.id === jobRes.data.id);
    expect(postedJobInFeed?.ownerName).toBe("Ramesh Tuitions");
    expect(postedJobInFeed?.organizationId).toBe(org.data.id);

    const jobDetail = await call(`/jobs/${jobRes.data.id}`, undefined, follower.token);
    expect(jobDetail.status).toBe(200);
    expect(jobDetail.data.ownerName).toBe("Ramesh Tuitions");

    const outbox = fixture.sqlite
      .prepare("SELECT event_type, recipient_user_id FROM job_notification_outbox WHERE job_id = ?")
      .get(jobRes.data.id) as { event_type: string; recipient_user_id: string } | undefined;
    expect(outbox?.event_type).toBe("ORG_JOB_POSTED");
    expect(outbox?.recipient_user_id).toBe(follower.userId);

    const del = await call(
      `/organizations/${org.data.id}`,
      { activeJobsAction: "revert_to_personal" },
      owner.token,
      "DELETE",
    );
    expect(del.status).toBe(200);

    const jobRow = fixture.sqlite
      .prepare("SELECT organization_id, posted_as_name, status FROM jobs WHERE id = ?")
      .get(jobRes.data.id) as { organization_id: string | null; posted_as_name: string | null; status: string };
    expect(jobRow.organization_id).toBeNull();
    expect(jobRow.posted_as_name).toBeNull();
    expect(jobRow.status).toBe("PUBLISHED");

    const userRow = fixture.sqlite
      .prepare("SELECT name FROM users WHERE id = ?")
      .get(owner.userId) as { name: string };
    expect(userRow.name).toBe("Ramesh");
  });

  it("auto-hides an organization after 3 unique user reports", async () => {
    const owner = await register("+919999999991", "Fake Owner");
    const r1 = await register("+919999999992", "Reporter 1");
    const r2 = await register("+919999999993", "Reporter 2");
    const r3 = await register("+919999999994", "Reporter 3");

    const org = await call(
      "/organizations",
      {
        name: "Fake Brand",
        orgType: "retail",
        area: "Madhapur",
        latitude: 17.45,
        longitude: 78.39,
        usesJobs: true,
      },
      owner.token,
    );
    expect(org.status).toBe(200);

    expect((await call(`/organizations/${org.data.id}/report`, { reason: "fake_impersonation" }, r1.token)).status).toBe(200);
    expect((await call(`/organizations/${org.data.id}/report`, { reason: "fake_impersonation" }, r2.token)).status).toBe(200);
    expect((await call(`/organizations/${org.data.id}/report`, { reason: "fake_impersonation" }, r3.token)).status).toBe(200);

    const searchAfter = await call("/organizations/search?q=Fake");
    expect(searchAfter.status).toBe(200);
    expect(searchAfter.data.items.length).toBe(0);
  });

  it("separates business ratings from personal ratings and switches cleanly on pause/resume", async () => {
    const owner = await register("+919999999991", "Ramesh");
    const worker = await register("+919999999992", "Worker");
    const catRole = fixture.sqlite
      .prepare("SELECT category_id, id FROM roles LIMIT 1")
      .get() as { category_id: string; id: string };
    const ts = Math.floor(Date.now() / 1000);

    // 1. Personal completed job + 4-star review
    fixture.sqlite
      .prepare(
        `INSERT INTO jobs (id, owner_id, category_id, role_id, area, latitude, longitude, starts_at, workers, pay_paise, pay_unit, details, status, created_at)
         VALUES ('job_personal_1', ?, ?, ?, 'Madhapur', 17.44, 78.39, ?, 1, 50000, 'day', 'Personal job', 'PUBLISHED', ?)`,
      )
      .run(owner.userId, catRole.category_id, catRole.id, ts - 1000, ts - 2000);
    fixture.sqlite
      .prepare(
        `INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, owner_confirmed_at, worker_confirmed_at, created_at)
         VALUES ('int_personal_1', 'job', 'job_personal_1', ?, ?, 'COMPLETED', ?, ?, ?)`,
      )
      .run(owner.userId, worker.userId, ts - 1000, ts - 1000, ts - 1000);
    fixture.sqlite
      .prepare("UPDATE jobs SET status = 'COMPLETED' WHERE id = 'job_personal_1'")
      .run();
    fixture.sqlite
      .prepare(
        `INSERT INTO reviews (id, interaction_id, author_id, target_id, stars, body, created_at)
         VALUES ('rev_personal_1', 'int_personal_1', ?, ?, 4, 'Good personal hirer', ?)`,
      )
      .run(worker.userId, owner.userId, ts - 500);

    // 2. Create Business -> initially 0 business reviews, but ownerPersonalRating = 4.0
    const org = await call(
      "/organizations",
      {
        name: "Ramesh Enterprises",
        orgType: "retail",
        area: "Madhapur",
        latitude: 17.44,
        longitude: 78.39,
        usesJobs: true,
      },
      owner.token,
    );
    expect(org.status).toBe(200);

    const bizProfileBefore = await call(`/profiles/${owner.userId}?role=provider`, undefined, worker.token);
    expect(bizProfileBefore.status).toBe(200);
    expect(bizProfileBefore.data.isBusiness).toBe(true);
    expect(bizProfileBefore.data.totalReviews).toBe(0);
    expect(bizProfileBefore.data.ownerPersonalRating).toBe(4);
    expect(bizProfileBefore.data.ownerPersonalReviewsCount).toBe(1);

    // 3. Business completed job + 5-star review
    fixture.sqlite
      .prepare(
        `INSERT INTO jobs (id, owner_id, category_id, role_id, area, latitude, longitude, starts_at, workers, pay_paise, pay_unit, details, status, organization_id, created_at)
         VALUES ('job_biz_1', ?, ?, ?, 'Madhapur', 17.44, 78.39, ?, 1, 50000, 'day', 'Biz job', 'PUBLISHED', ?, ?)`,
      )
      .run(owner.userId, catRole.category_id, catRole.id, ts - 800, org.data.id, ts - 1500);
    fixture.sqlite
      .prepare(
        `INSERT INTO interactions (id, kind, job_id, owner_id, worker_id, status, owner_confirmed_at, worker_confirmed_at, created_at)
         VALUES ('int_biz_1', 'job', 'job_biz_1', ?, ?, 'COMPLETED', ?, ?, ?)`,
      )
      .run(owner.userId, worker.userId, ts - 800, ts - 800, ts - 800);
    fixture.sqlite
      .prepare("UPDATE jobs SET status = 'COMPLETED' WHERE id = 'job_biz_1'")
      .run();
    fixture.sqlite
      .prepare(
        `INSERT INTO reviews (id, interaction_id, author_id, target_id, stars, body, created_at)
         VALUES ('rev_biz_1', 'int_biz_1', ?, ?, 5, 'Great business', ?)`,
      )
      .run(worker.userId, owner.userId, ts - 300);

    // Active Business Mode shows only the 5-star business review and business hiring overview (1 job, 1 completed)
    const bizProfileAfter = await call(`/profiles/${owner.userId}?role=provider`, undefined, worker.token);
    expect(bizProfileAfter.data.rating).toBe(5);
    expect(bizProfileAfter.data.totalReviews).toBe(1);
    expect(bizProfileAfter.data.jobsPosted).toBe(1);
    expect(bizProfileAfter.data.completed).toBe(1);
    expect(bizProfileAfter.data.reviews[0].body).toBe("Great business");

    const bizStats = await call("/jobs/provider/stats?period=all", undefined, owner.token);
    expect(bizStats.status).toBe(200);
    expect(bizStats.data.jobsPosted).toBe(1);
    expect(bizStats.data.completed).toBe(1);

    // Owner can still query All Reviews if needed
    const ownerAll = await call(`/profiles/${owner.userId}?role=provider&reviewScope=all`, undefined, owner.token);
    expect(ownerAll.data.totalReviews).toBe(2);
    expect(ownerAll.data.rating).toBe(4.5);

    // Pause Business Mode -> profile & stats show only the 4-star personal review & personal hiring overview (1 job, 1 completed)
    await call(`/organizations/${org.data.id}`, { status: "inactive" }, owner.token, "PATCH");
    const pausedProfile = await call(`/profiles/${owner.userId}?role=provider`, undefined, worker.token);
    expect(pausedProfile.data.isBusiness).toBe(false);
    expect(pausedProfile.data.rating).toBe(4);
    expect(pausedProfile.data.totalReviews).toBe(1);
    expect(pausedProfile.data.jobsPosted).toBe(1);
    expect(pausedProfile.data.completed).toBe(1);
    expect(pausedProfile.data.reviews[0].body).toBe("Good personal hirer");
  });

  it("supports up to 3 organizations per user with separate wallpapers, stats, and switching", async () => {
    const owner = await register("+919999999991", "Ramesh");
    const viewer = await register("+919999999992", "Viewer");

    const o1 = await call(
      "/organizations",
      {
        name: "Biz One",
        orgType: "retail",
        area: "Madhapur",
        latitude: 17.44,
        longitude: 78.39,
        coverUrl: "https://example.com/wall1.jpg",
        usesJobs: true,
      },
      owner.token,
    );
    const o2 = await call(
      "/organizations",
      {
        name: "Biz Two",
        orgType: "education_tuition",
        area: "Kukatpally",
        latitude: 17.49,
        longitude: 78.4,
        coverUrl: "https://example.com/wall2.jpg",
        usesJobs: true,
      },
      owner.token,
    );
    const o3 = await call(
      "/organizations",
      {
        name: "Biz Three",
        orgType: "food_hospitality",
        area: "Banjara Hills",
        latitude: 17.41,
        longitude: 78.44,
        coverUrl: "https://example.com/wall3.jpg",
        usesJobs: true,
      },
      owner.token,
    );
    expect(o1.status).toBe(200);
    expect(o2.status).toBe(200);
    expect(o3.status).toBe(200);

    // 4th organization is blocked at limit 3
    const o4 = await call(
      "/organizations",
      {
        name: "Biz Four",
        orgType: "other",
        customOrgType: "General Store",
        area: "Ameerpet",
        latitude: 17.43,
        longitude: 78.44,
        usesJobs: true,
      },
      owner.token,
    );
    expect(o4.status).toBe(409);
    expect(o4.error.code).toBe("ORG_LIMIT_REACHED");

    // GET /mine lists all 3, with Biz Three active
    const mine = await call("/organizations/mine", undefined, owner.token);
    expect(mine.status).toBe(200);
    expect(mine.data.items.length).toBe(3);
    expect(mine.data.maxOrgs).toBe(3);
    expect(mine.data.active.id).toBe(o3.data.id);
    expect(mine.data.active.coverUrl).toBe("https://example.com/wall3.jpg");

    // Activate Biz One
    const act = await call(`/organizations/${o1.data.id}/activate`, {}, owner.token, "POST");
    expect(act.status).toBe(200);
    expect(act.data.status).toBe("active");

    const p1 = await call(`/profiles/${owner.userId}?role=provider`, undefined, viewer.token);
    expect(p1.data.name).toBe("Biz One");
    expect(p1.data.coverUrl).toBe("https://example.com/wall1.jpg");

    // Can also view Biz Two independently via ?orgId=
    const p2 = await call(`/profiles/${owner.userId}?role=provider&orgId=${o2.data.id}`, undefined, viewer.token);
    expect(p2.data.name).toBe("Biz Two");
    expect(p2.data.coverUrl).toBe("https://example.com/wall2.jpg");
  });
});
