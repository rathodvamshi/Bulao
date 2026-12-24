import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { notificationRoutes } from "../src/modules/notifications/routes";
import { findActiveSession } from "../src/modules/auth/repository";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";
import { ApiError } from "../src/middleware/errors";
import { ApiError as MobileApiError } from "../../mobile/src/api/client";
import {
  applyNotificationBulkDeletion,
  bulkDeleteSelectedNotifications,
  mergeNotificationInboxPage,
  validateNotificationInbox,
  type BulkDeletePartialError,
} from "../../mobile/src/api/notifications";
import { CACHE_TIERS, queryKeys } from "../../mobile/src/api/queryConfig";

vi.mock("../src/modules/auth/repository", () => ({
  findActiveSession: vi.fn(),
}));

// Pure in-memory SQL fixtures: no D1 emulator, external database or network.
describe("notification recipient and role isolation", () => {
  let db: DatabaseSync;
  const app = new Hono()
    .route("/", notificationRoutes)
    .onError((error, c) =>
      c.json(
        { error: error.message },
        error instanceof ApiError ? error.status : 500,
      ),
    );
  const request = (path: string, method = "GET", body?: unknown) =>
    app.request(
      path,
      {
        method,
        headers: { Authorization: "Bearer test-session", "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      {
        DB: {
          prepare: (sql: string) => ({
            bind: (...args: (string | number)[]) => ({
              all: async () => ({ results: db.prepare(sql).all(...args) }),
              first: async () => db.prepare(sql).get(...args),
              run: async () => {
                const result = db.prepare(sql).run(...args);
                return { ...result, meta: { changes: Number(result.changes) } };
              },
            }),
          }),
          batch: async (statements: { run: () => Promise<{ meta: { changes: number } }> }[]) =>
            Promise.all(statements.map((statement) => statement.run())),
        },
      },
    );
  const inbox = async (role: string) => {
    const response = await request(`/?role=${role}`);
    expect(response.status).toBe(200);
    const data = (await response.json()).data;
    expect(data.role).toBe(role);
    expect(
      data.items.every(
        (item: { recipientRole: string }) => item.recipientRole === role,
      ),
    ).toBe(true);
    return data as {
      items: { id: string; read: number }[];
      unreadCount: number;
    };
  };
  const ids = async (role: string) =>
    (await inbox(role)).items.map((n) => n.id).sort();

  beforeEach(() => {
    vi.mocked(findActiveSession).mockReset();
    vi.mocked(findActiveSession).mockResolvedValue({ id: "me" } as Awaited<
      ReturnType<typeof findActiveSession>
    >);
    db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE jobs (id TEXT PRIMARY KEY, title TEXT, area TEXT, pay_paise INTEGER, owner_id TEXT);
      CREATE TABLE notifications (id TEXT, user_id TEXT, type TEXT, title TEXT, message TEXT, data TEXT, read INTEGER DEFAULT 0, created_at INTEGER DEFAULT 1);
      CREATE TABLE interactions (id TEXT, owner_id TEXT, worker_id TEXT);
      CREATE TABLE push_devices (
        installation_id TEXT PRIMARY KEY,user_id TEXT NOT NULL,expo_push_token TEXT NOT NULL UNIQUE,
        platform TEXT NOT NULL,active INTEGER NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,last_seen_at INTEGER NOT NULL
      );
      CREATE TABLE rate_limits (key TEXT NOT NULL,bucket INTEGER NOT NULL,count INTEGER NOT NULL,PRIMARY KEY(key,bucket));
      INSERT INTO interactions VALUES ('my-post', 'me', 'worker'), ('my-application', 'owner', 'me');
    `);
    const add = (
      id: string,
      type: string,
      data: string | null = null,
      user = "me",
    ) => {
      db.prepare(
        "INSERT INTO notifications (id, user_id, type, title, message, data) VALUES (?, ?, ?, 'Update', 'Test', ?)",
      ).run(id, user, type, data);
    };
    add("provider-new", "APPLICATION_CREATED", '{"recipientRole":"provider"}');
    add("provider-legacy", "APPLICATION_CANCELLED_BY_SEEKER");
    add("provider-completed", "JOB_COMPLETED", '{"interactionId":"my-post"}');
    add("service-request", "SERVICE_REQUEST", '{"recipientRole":"provider"}');
    add("service-prefix-lookalike", "SERVICEA_REQUEST", '{"recipientRole":"provider"}');
    add("seeker-new", "APPLICATION_ACCEPTED", '{"recipientRole":"seeker"}');
    add("seeker-legacy", "APPLICATION_CANCELLED_BY_PROVIDER");
    add(
      "seeker-completed",
      "JOB_COMPLETED",
      '{"interactionId":"my-application"}',
    );
    add("malformed", "APPLICATION_REJECTED", "not-json");
    add("unknown", "UNKNOWN_EVENT");
    add(
      "other-user",
      "APPLICATION_CREATED",
      '{"recipientRole":"provider"}',
      "someone-else",
    );
  });
  afterEach(() => db.close());

  it("separates both inboxes for one account, including legacy completions and malformed data", async () => {
    expect(await ids("provider")).toEqual([
      "provider-completed",
      "provider-legacy",
      "provider-new",
      "service-prefix-lookalike",
    ]);
    expect(await ids("seeker")).toEqual([
      "malformed",
      "seeker-completed",
      "seeker-legacy",
      "seeker-new",
    ]);
    expect((await inbox("provider")).unreadCount).toBe(4);
    expect((await inbox("seeker")).unreadCount).toBe(4);
  });

  it.each(["provider", "seeker"])(
    "mark-all-read only changes the %s inbox",
    async (role) => {
      expect((await request(`/read-all?role=${role}`, "POST")).status).toBe(
        200,
      );
      expect((await inbox(role)).unreadCount).toBe(0);
      expect(
        (await inbox(role === "provider" ? "seeker" : "provider")).unreadCount,
      ).toBe(4);
      expect(
        db
          .prepare("SELECT read FROM notifications WHERE id = 'other-user'")
          .get()?.read,
      ).toBe(0);
    },
  );

  it("cannot read, unread or delete notifications in the other role or account", async () => {
    for (const id of ["provider-new", "other-user"]) {
      await request(`/${id}/read?role=seeker`, "POST");
      expect(
        db.prepare("SELECT read FROM notifications WHERE id = ?").get(id)?.read,
      ).toBe(0);
      db.prepare("UPDATE notifications SET read = 1 WHERE id = ?").run(id);
      await request(`/${id}/unread?role=seeker`, "POST");
      expect(
        db.prepare("SELECT read FROM notifications WHERE id = ?").get(id)?.read,
      ).toBe(1);
      await request(`/${id}?role=seeker`, "DELETE");
      expect(
        db.prepare("SELECT id FROM notifications WHERE id = ?").get(id)?.id,
      ).toBe(id);
    }
  });

  it("persists read, unread and deletion in the correct inbox", async () => {
    await request("/provider-new/read?role=provider", "POST");
    expect((await inbox("provider")).unreadCount).toBe(3);
    await request("/provider-new/unread?role=provider", "POST");
    expect((await inbox("provider")).unreadCount).toBe(4);
    await request("/provider-new?role=provider", "DELETE");
    expect(await ids("provider")).not.toContain("provider-new");
    expect((await inbox("seeker")).unreadCount).toBe(4);
  });

  it("supports bulk deletion of selected notifications and delete all", async () => {
    const res1 = await request("/bulk-delete?role=provider&scope=work", "POST", {
      ids: ["provider-new", "provider-legacy"],
    });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()).data;
    expect(body1.success).toBe(true);
    expect(body1.count).toBe(2);

    expect(await ids("seeker")).toContain("seeker-new");
    expect(db.prepare("SELECT id FROM notifications WHERE id='service-request'").get()?.id).toBe("service-request");

    const badRes = await request("/bulk-delete?role=provider&scope=work", "POST", {});
    expect(badRes.status).toBe(400);

    const resAll = await request("/bulk-delete?role=provider&scope=work", "POST", {
      all: true,
    });
    expect(resAll.status).toBe(200);
    const bodyAll = (await resAll.json()).data;
    expect(bodyAll.success).toBe(true);
    expect((await inbox("provider")).items.length).toBe(0);

    expect((await inbox("seeker")).items.length).toBeGreaterThan(0);
    const serviceRes = await request("/?role=provider&scope=service");
    expect((await serviceRes.json()).data.items.length).toBe(1);
  });

  it("registers one authenticated Android installation and safely transfers a refreshed token", async () => {
    const token = "ExpoPushToken[abcdefghijklmnopqrstuvwx]";
    const firstId = "11111111-1111-4111-8111-111111111111";
    const secondId = "22222222-2222-4222-8222-222222222222";
    expect((await request("/devices/register", "POST", { installationId: firstId, token, platform: "android" })).status).toBe(200);
    expect(db.prepare("SELECT installation_id,user_id,active FROM push_devices").all()).toEqual([
      { installation_id: firstId, user_id: "me", active: 1 },
    ]);
    vi.mocked(findActiveSession).mockResolvedValue({ id: "second-user" } as Awaited<ReturnType<typeof findActiveSession>>);
    expect((await request("/devices/register", "POST", { installationId: secondId, token, platform: "android" })).status).toBe(200);
    expect(db.prepare("SELECT installation_id,user_id,active FROM push_devices").all()).toEqual([
      { installation_id: secondId, user_id: "second-user", active: 1 },
    ]);
    expect((await request("/devices/unregister", "POST", { installationId: secondId })).status).toBe(200);
    expect(db.prepare("SELECT active FROM push_devices WHERE installation_id=?").get(secondId)?.active).toBe(0);
  });

  it("checks push device status via POST body only and allows legitimate same-token restoration after DeviceNotRegistered", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const sameToken = "ExponentPushToken[same-device-token-after-restore-0001]";

    db.exec(`
      CREATE TABLE push_deliveries (
        id TEXT PRIMARY KEY,
        notification_id TEXT NOT NULL,
        installation_id TEXT NOT NULL,
        state TEXT NOT NULL,
        last_error_code TEXT,
        updated_at INTEGER NOT NULL
      );
    `);

    // Legacy GET /devices/status query URL must not exist
    const getStatusRes = await request(`/devices/status?installationId=${id}&token=${encodeURIComponent(sameToken)}`);
    expect(getStatusRes.status).toBe(404);

    // Register initially -> active=1
    const regRes = await request("/devices/register", "POST", { installationId: id, token: sameToken, platform: "android" });
    expect(regRes.status).toBe(200);
    expect((await regRes.json()).data).toMatchObject({ registered: true, active: true });

    const activeStatusRes = await request("/devices/status", "POST", { installationId: id, token: sameToken });
    expect(activeStatusRes.status).toBe(200);
    expect((await activeStatusRes.json()).data).toEqual({ registered: true, active: true, tokenMatches: true });

    // Simulate Expo returning DeviceNotRegistered and backend disabling the installation
    const ts = Math.floor(Date.now() / 1000) + 10;
    db.prepare("UPDATE push_devices SET active=0, updated_at=? WHERE installation_id=?").run(ts, id);
    db.prepare(
      "INSERT INTO push_deliveries(id, notification_id, installation_id, state, last_error_code, updated_at) VALUES (?, ?, ?, 'disabled', 'DeviceNotRegistered', ?)",
    ).run("d-invalid-1", "provider-new", id, ts);

    const invalidStatusRes = await request("/devices/status", "POST", { installationId: id, token: sameToken });
    expect(invalidStatusRes.status).toBe(200);
    expect((await invalidStatusRes.json()).data).toEqual({
      registered: false,
      active: false,
      tokenMatches: true,
      invalidToken: true,
      reason: "DEVICE_NOT_REGISTERED",
    });

    // Legitimate explicit re-registration (e.g. after permission restore/reinstall returning same token) succeeds
    const restoredRes = await request("/devices/register", "POST", { installationId: id, token: sameToken, platform: "android" });
    expect(restoredRes.status).toBe(200);
    expect((await restoredRes.json()).data).toMatchObject({ registered: true, active: true });
    expect(db.prepare("SELECT active, expo_push_token FROM push_devices WHERE installation_id=?").get(id)).toEqual({
      active: 1,
      expo_push_token: sameToken,
    });

    // Subsequent status check reflects clean active recovery without lingering invalidToken flag
    const recoveredStatusRes = await request("/devices/status", "POST", { installationId: id, token: sameToken });
    expect(recoveredStatusRes.status).toBe(200);
    expect((await recoveredStatusRes.json()).data).toEqual({ registered: true, active: true, tokenMatches: true });
  });

  it("rejects non-Android and malformed token registrations and keeps admin delivery data private", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect((await request("/devices/register", "POST", { installationId: id, token: "not-a-token", platform: "android" })).status).toBe(400);
    expect((await request("/devices/register", "POST", { installationId: id, token: "ExpoPushToken[abcdefghijklmnopqrstuvwx]", platform: "ios" })).status).toBe(400);
    expect((await request("/ops/push-deliveries")).status).toBe(403);
    expect(db.prepare("SELECT COUNT(*) AS count FROM push_devices").get()?.count).toBe(0);
  });

  it("fetches only the authenticated user's exact notification and requires its role and scope", async () => {
    const own = await request("/provider-new?role=provider&scope=work");
    expect(own.status).toBe(200);
    expect((await own.json()).data.id).toBe("provider-new");
    expect((await request("/other-user?role=provider&scope=work")).status).toBe(404);
    expect((await request("/provider-new?role=provider&scope=service")).status).toBe(404);
  });

  it("keeps service events in their own feed and scopes read-all to that feed", async () => {
    const response = await request("/?role=provider&scope=service");
    expect(response.status).toBe(200);
    const data = (await response.json()).data;
    expect(data.items.map((item: { id: string }) => item.id)).toEqual([
      "service-request",
    ]);
    expect(data.unreadCount).toBe(1);

    expect(
      (await request("/read-all?role=provider&scope=service", "POST")).status,
    ).toBe(200);
    expect(
      db.prepare("SELECT read FROM notifications WHERE id = 'service-request'").get()?.read,
    ).toBe(1);
    expect(
      db.prepare("SELECT read FROM notifications WHERE id = 'service-prefix-lookalike'").get()?.read,
    ).toBe(0);
    expect(
      db.prepare("SELECT read FROM notifications WHERE id = 'provider-new'").get()?.read,
    ).toBe(0);
  });

  it("rejects absent or invalid roles instead of returning a combined inbox", async () => {
    for (const suffix of ["", "?role=admin"]) {
      expect((await request(`/${suffix}`)).status).toBe(400);
      expect((await request(`/read-all${suffix}`, "POST")).status).toBe(400);
      expect((await request(`/provider-new${suffix}`, "DELETE")).status).toBe(
        400,
      );
    }
  });

  it("rejects expired sessions", async () => {
    vi.mocked(findActiveSession).mockResolvedValue(null);
    expect((await request("/?role=provider")).status).toBe(401);
    expect(
      (await request("/provider-new?role=provider", "DELETE")).status,
    ).toBe(401);
  });
});

describe("mobile notification response verification", () => {
  it("rejects the old deployed API's combined inbox even when the request had a role", () => {
    const oldResponse = {
      items: [{ id: "provider-item", type: "APPLICATION_CREATED" }],
      unreadCount: 1,
    };
    for (const role of ["provider", "seeker"] as const) {
      expect(() => validateNotificationInbox(oldResponse, role)).toThrow();
    }
  });

  it("rejects cached responses for the other role and mixed notification items", () => {
    expect(() =>
      validateNotificationInbox(
        { role: "provider", items: [], unreadCount: 0 },
        "seeker",
      ),
    ).toThrow();
    expect(() =>
      validateNotificationInbox(
        {
          role: "seeker",
          items: [{ recipientRole: "provider" }],
          unreadCount: 1,
        },
        "seeker",
      ),
    ).toThrow();
  });

  it("filters an older unscoped API response before it reaches a product feed", () => {
    const legacyResponse = {
      role: "provider",
      items: [
        {
          id: "service-request",
          recipientRole: "provider",
          type: "SERVICE_REQUEST",
          title: "New service request",
          message: "Test",
          createdAt: 1,
          read: false,
        },
        {
          id: "job-application",
          recipientRole: "provider",
          type: "APPLICATION_CREATED",
          title: "New application",
          message: "Test",
          createdAt: 2,
          read: false,
        },
      ],
      unreadCount: 2,
    };

    const serviceInbox = validateNotificationInbox(
      legacyResponse,
      "provider",
      "service",
    );
    expect(serviceInbox.scopeVerified).toBe(false);
    expect(serviceInbox.items.map((item) => item.id)).toEqual([
      "service-request",
    ]);
    expect(serviceInbox.unreadCount).toBe(1);
  });

  it.each(["provider", "seeker"] as const)(
    "accepts an explicitly verified %s inbox",
    (role) => {
      const response = {
        role,
        items: [{
          id: "only-this-role",
          recipientRole: role,
          type: "APPLICATION_CREATED",
          title: "Update",
          message: "Test",
          createdAt: 1,
          read: false,
        }],
        unreadCount: 1,
      };
      expect(validateNotificationInbox(response, role)).toMatchObject(response);
    },
  );
});

describe("NOT-005: scoped bulk notification deletion & reconciliation", () => {
  let db: DatabaseSync;
  const app = new Hono()
    .route("/", notificationRoutes)
    .onError((error, c) =>
      c.json(
        { error: error.message },
        error instanceof ApiError ? error.status : 500,
      ),
    );

  const rawRequest = (path: string, method = "GET", body?: unknown) =>
    app.request(
      path,
      {
        method,
        headers: { Authorization: "Bearer test-session", "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      {
        DB: {
          prepare: (sql: string) => ({
            bind: (...args: (string | number)[]) => ({
              all: async () => ({ results: db.prepare(sql).all(...args) }),
              first: async () => db.prepare(sql).get(...args),
              run: async () => {
                const result = db.prepare(sql).run(...args);
                return { ...result, meta: { changes: Number(result.changes) } };
              },
            }),
          }),
          batch: async (statements: { run: () => Promise<{ meta: { changes: number } }> }[]) =>
            Promise.all(statements.map((statement) => statement.run())),
        },
      },
    );

  beforeEach(() => {
    vi.mocked(findActiveSession).mockReset();
    vi.mocked(findActiveSession).mockResolvedValue({ id: "user-a" } as Awaited<
      ReturnType<typeof findActiveSession>
    >);
    db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE jobs (id TEXT PRIMARY KEY, title TEXT, area TEXT, pay_paise INTEGER, owner_id TEXT);
      CREATE TABLE notifications (id TEXT, user_id TEXT, type TEXT, title TEXT, message TEXT, data TEXT, read INTEGER DEFAULT 0, created_at INTEGER DEFAULT 1);
      CREATE TABLE interactions (id TEXT, owner_id TEXT, worker_id TEXT);
    `);
    const insert = db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    // 75 notifications for user-a provider/work: n-001 (newest) .. n-075 (oldest)
    for (let i = 1; i <= 75; i++) {
      const id = `n-${String(i).padStart(3, "0")}`;
      const isUnread = i % 2 === 1 ? 0 : 1; // read column: 0 = unread, 1 = read
      insert.run(
        id,
        "user-a",
        i % 3 === 0 ? "APPLICATION_CREATED" : "JOB_UPDATED",
        `Alert ${i}`,
        `Body ${i}`,
        '{"recipientRole":"provider"}',
        isUnread,
        1700000100 - i,
      );
    }
    // Other role/scope/account records that must stay untouched
    insert.run("seeker-1", "user-a", "APPLICATION_ACCEPTED", "Seeker", "Msg", '{"recipientRole":"seeker"}', 0, 1700000200);
    insert.run("service-1", "user-a", "SERVICE_REQUEST", "Service", "Msg", '{"recipientRole":"provider"}', 0, 1700000200);
    insert.run("user-b-1", "user-b", "APPLICATION_CREATED", "Other", "Msg", '{"recipientRole":"provider"}', 0, 1700000200);
  });

  const makeMockClient = (opts?: {
    failBulk?: boolean | "timeout_after_commit" | "timeout_before_commit" | "expired";
  }) => {
    const calls: { method: string; path: string; body: unknown }[] = [];
    const clientRequest = async <T>(path: string, body?: unknown, method?: string): Promise<T> => {
      const reqMethod = method ?? (body ? "POST" : "GET");
      calls.push({ method: reqMethod, path, body });

      if (path.includes("/bulk-delete")) {
        if (opts?.failBulk === "expired") {
          vi.mocked(findActiveSession).mockResolvedValue(null);
          const res = await rawRequest(path.replace("/notifications", ""), reqMethod, body);
          expect(res.status).toBe(401);
          throw new MobileApiError("Session expired", "AUTH_REQUIRED", undefined, undefined, 401);
        }
        if (opts?.failBulk === true) {
          throw new MobileApiError("Server error", "INTERNAL_ERROR", undefined, undefined, 500);
        }
        if (opts?.failBulk === "timeout_before_commit") {
          throw new MobileApiError("Timed out", "REQUEST_TIMEOUT", undefined, undefined, 408);
        }
        const res = await rawRequest(path.replace("/notifications", ""), reqMethod, body);
        const json = (await res.json()) as { data?: T; error?: string };
        if (opts?.failBulk === "timeout_after_commit") {
          throw new MobileApiError("Timed out", "REQUEST_TIMEOUT", undefined, undefined, 408);
        }
        if (!res.ok) {
          throw new MobileApiError(json.error || "Failed", "API_ERROR", undefined, undefined, res.status);
        }
        return json.data as T;
      }

      const res = await rawRequest(path.replace("/notifications", ""), reqMethod, body);
      const json = (await res.json()) as { data?: T; error?: string };
      if (!res.ok) {
        throw new MobileApiError(json.error || "Failed", "API_ERROR", undefined, undefined, res.status);
      }
      return json.data as T;
    };

    const loadInbox = async (cursor?: string) => {
      const raw = await clientRequest<unknown>(
        `/notifications?role=provider&scope=work${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        undefined,
        "GET",
      );
      return validateNotificationInbox(raw, "provider", "work");
    };

    return { calls, clientRequest: clientRequest as unknown as typeof import("../../mobile/src/api/client").api, loadInbox };
  };

  it("deletes 3 selected or a filtered subset via 1 bulk call and makes zero individual DELETEs on failure", async () => {
    const { calls, clientRequest, loadInbox } = makeMockClient();
    const page1 = await loadInbox();
    expect(page1.items).toHaveLength(50);
    expect(page1.nextCursor).toBeTruthy();

    const filteredUnread3 = page1.items.filter((i) => !i.read).slice(0, 3).map((i) => i.id);
    const res = await bulkDeleteSelectedNotifications({
      role: "provider",
      scope: "work",
      ids: filteredUnread3,
      deletedIdsFromLoadedFirstPageOnly: true,
      request: clientRequest,
      reconcile: () => loadInbox(),
    });
    expect(res.deletedCount).toBe(3);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);

    const updated = applyNotificationBulkDeletion(page1, res.requestedIds);
    expect(updated.items).toHaveLength(47);
    expect(updated.unreadCount).toBe((await loadInbox()).unreadCount);

    // Rejected bulk call: zero individual DELETE fallbacks (total 1 POST attempt)
    const failing = makeMockClient({ failBulk: true });
    await expect(
      bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-002", "n-004", "n-006"],
        request: failing.clientRequest,
        reconcile: () => failing.loadInbox(),
      }),
    ).rejects.toThrow();
    expect(failing.calls).toHaveLength(1);
    expect(failing.calls[0]?.method).toBe("POST");
    expect(failing.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("sends exact 50 IDs (never { all: true }), preserves 25 unseen records and new arrivals, and protects other accounts/scopes", async () => {
    const { calls, clientRequest, loadInbox } = makeMockClient();
    const page1 = await loadInbox();
    const fiftyIds = page1.items.map((item) => item.id);
    expect(fiftyIds).toHaveLength(50);

    // Simulate a new arrival (#76) hitting server after selection freeze
    db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("n-076-new", "user-a", "JOB_UPDATED", "New arrival", "Fresh", '{"recipientRole":"provider"}', 0, 1700000999);

    const res = await bulkDeleteSelectedNotifications({
      role: "provider",
      scope: "work",
      ids: fiftyIds,
      deletedIdsFromLoadedFirstPageOnly: true,
      request: clientRequest,
      reconcile: () => loadInbox(),
    });

    const bulkPost = calls.find((c) => c.path.includes("/bulk-delete"));
    expect(bulkPost?.body).toEqual({ ids: fiftyIds });
    expect((bulkPost?.body as { all?: boolean })?.all).toBeUndefined();
    expect(res.deletedCount).toBe(50);

    // Verify surviving records in DB: 25 unseen (#51..#75) + 1 new arrival = 26
    const reloaded = await loadInbox();
    expect(reloaded.items.map((i) => i.id)).toContain("n-076-new");
    expect(reloaded.items).toHaveLength(26);
    expect(reloaded.items.map((i) => i.id)).toContain("n-051");
    expect(reloaded.items.map((i) => i.id)).toContain("n-075");

    // Verify other roles/scopes/accounts untouched
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE id='seeker-1'").get()?.c).toBe(1);
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE id='service-1'").get()?.c).toBe(1);
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE id='user-b-1'").get()?.c).toBe(1);

    // Rejected 50-ID bulk call: 1 POST call only (never 51 calls)
    const failing50 = makeMockClient({ failBulk: true });
    await expect(
      bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-051", "n-052", "n-053"],
        request: failing50.clientRequest,
      }),
    ).rejects.toThrow();
    expect(failing50.calls).toHaveLength(1);
  });

  it("handles expired session (401), partial success, and timeout before/after server commit safely", async () => {
    // 1. Expired session -> 1 POST call, zero DB deletion
    const expired = makeMockClient({ failBulk: "expired" });
    await expect(
      bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-001", "n-002"],
        request: expired.clientRequest,
        reconcile: () => expired.loadInbox(),
      }),
    ).rejects.toThrow("Session expired");
    expect(expired.calls).toHaveLength(1);
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE id IN ('n-001','n-002')").get()?.c).toBe(2);

    // 2a. Partial count on >50 inbox (nextCursor != null) -> reconciles & throws BULK_DELETE_RECONCILED (never assumes full success)
    vi.mocked(findActiveSession).mockResolvedValue({ id: "user-a" } as Awaited<ReturnType<typeof findActiveSession>>);
    const partial = makeMockClient();
    let partialPageErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-001", "missing-id", "seeker-1"],
        request: partial.clientRequest,
        reconcile: () => partial.loadInbox(),
      });
    } catch (e) {
      partialPageErr = e as BulkDeletePartialError;
    }
    expect(partialPageErr?.code).toBe("BULK_DELETE_RECONCILED");
    expect(partialPageErr?.reconciledInbox?.items.some((i) => i.id === "n-001")).toBe(false);
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE id='seeker-1'").get()?.c).toBe(1);

    // 2b. 3 selected, 2 deleted, 1 remains on full page-1 inbox (!nextCursor) -> MUST NOT report reconciledSuccess: true
    db.prepare("DELETE FROM notifications WHERE user_id='user-a' AND data='{\"recipientRole\":\"provider\"}' AND type != 'SERVICE_REQUEST' AND id > 'n-030'").run();
    let partialRemainErr: BulkDeletePartialError | null = null;
    const partialTwoOfThreeRequest = (async <T>(path: string, body?: unknown, method?: string, tokenOverride?: string | null) => {
      if (path.includes("/bulk-delete")) {
        // Delete only the first 2 IDs on server, leaving the 3rd intact
        return partial.clientRequest<T>(path, { ids: (body as { ids: string[] }).ids.slice(0, 2) }, method, tokenOverride);
      }
      return partial.clientRequest<T>(path, body, method, tokenOverride);
    }) as typeof import("../../mobile/src/api/client").api;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-002", "n-003", "n-004"],
        request: partialTwoOfThreeRequest,
        reconcile: () => partial.loadInbox(),
      });
    } catch (e) {
      partialRemainErr = e as BulkDeletePartialError;
    }
    expect(partialRemainErr?.code).toBe("BULK_DELETE_RECONCILED");
    expect(partialRemainErr?.reconciledInbox?.nextCursor).toBeNull();
    expect(partialRemainErr?.reconciledInbox?.items.some((i) => i.id === "n-004")).toBe(true);
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE id='n-004'").get()?.c).toBe(1);

    // 2c. Verified empty/missing 3rd ID (already deleted elsewhere) when !nextCursor && scopeVerified -> reconciledSuccess: true
    const alreadyGoneRes = await bulkDeleteSelectedNotifications({
      role: "provider",
      scope: "work",
      ids: ["n-005", "n-006", "already-deleted-id"],
      request: partial.clientRequest,
      reconcile: () => partial.loadInbox(),
    });
    expect(alreadyGoneRes.deletedCount).toBe(2);
    expect(alreadyGoneRes.reconciled).toBe(true);
    expect(alreadyGoneRes.reconciledSuccess).toBe(true);
    expect(alreadyGoneRes.reconciledInbox?.scopeVerified).toBe(true);
    expect(alreadyGoneRes.reconciledInbox?.items.some((i) => i.id === "n-005" || i.id === "n-006")).toBe(false);

    // 3. Timeout AFTER server commit when full inbox fits on page 1 (!nextCursor) -> proves deletion
    const timeoutCommitSmall = makeMockClient({ failBulk: "timeout_after_commit" });
    const smallInbox = await timeoutCommitSmall.loadInbox();
    expect(smallInbox.nextCursor).toBeNull();
    const targetSmallIds = smallInbox.items.slice(0, 10).map((i) => i.id);
    const commitRes = await bulkDeleteSelectedNotifications({
      role: "provider",
      scope: "work",
      ids: targetSmallIds,
      request: timeoutCommitSmall.clientRequest,
      reconcile: () => timeoutCommitSmall.loadInbox(),
    });
    expect(commitRes.reconciled).toBe(true);
    expect(commitRes.reconciledSuccess).toBe(true);
    expect(commitRes.reconciledInbox?.items.some((i) => targetSmallIds.includes(i.id))).toBe(false);

    // 4. Edge Case 2: Timeout BEFORE commit when 50 new arrivals push selected IDs off page 1 (nextCursor != null)
    // Even though selected IDs are absent from freshly fetched page 1, MUST NOT assume deleted!
    const timeoutPushedOff = makeMockClient({ failBulk: "timeout_before_commit" });
    const beforePushPage = await timeoutPushedOff.loadInbox();
    const pushedIds = beforePushPage.items.slice(0, 10).map((i) => i.id);
    const insertNew = db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (let i = 1; i <= 50; i++) {
      insertNew.run(`new-${i}`, "user-a", "JOB_UPDATED", `New ${i}`, "Body", '{"recipientRole":"provider"}', 0, 1700001000 + i);
    }
    let caughtPushedErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: pushedIds,
        request: timeoutPushedOff.clientRequest,
        reconcile: () => timeoutPushedOff.loadInbox(),
      });
    } catch (e) {
      caughtPushedErr = e as BulkDeletePartialError;
    }
    expect(caughtPushedErr?.code).toBe("BULK_DELETE_RECONCILED");
    expect(caughtPushedErr?.reconciledInbox?.nextCursor).toBeTruthy();
    expect(caughtPushedErr?.reconciledInbox?.items.some((i) => pushedIds.includes(i.id))).toBe(false);
    // Original 10 notifications STILL exist intact on page 2!
    expect(
      db.prepare(`SELECT COUNT(*) as c FROM notifications WHERE id IN (${pushedIds.map(() => "?").join(",")})`).get(...pushedIds)?.c,
    ).toBe(10);
  });

  it("paginates >50 items cleanly, chunks >100 IDs, and recovers cleanly when 100 succeed and 25 fail (Edge Case 1 & 5)", async () => {
    const insert = db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (let i = 76; i <= 125; i++) {
      insert.run(`n-${String(i).padStart(3, "0")}`, "user-a", "JOB_UPDATED", `Alert ${i}`, `Body ${i}`, '{"recipientRole":"provider"}', i % 2, 1700000100 - i);
    }

    const { calls, clientRequest, loadInbox } = makeMockClient();
    const p1 = await loadInbox();
    // Simulate incoming unread notification during pagination -> page 2 merge must keep zero duplicates and accurate unread count
    insert.run("n-000-incoming", "user-a", "APPLICATION_CREATED", "Incoming", "Fresh", '{"recipientRole":"provider"}', 0, 1700000500);
    const p2 = await loadInbox(p1.nextCursor!);
    const p3 = await loadInbox(p2.nextCursor!);
    const merged = mergeNotificationInboxPage(mergeNotificationInboxPage(p1, p2), p3);
    // Keyset pagination loads older pages strictly older than p1's last cursor -> 125 older records without skipping any
    expect(merged.items).toHaveLength(125);
    expect(new Set(merged.items.map((i) => i.id)).size).toBe(125);
    expect(merged.nextCursor).toBeNull();
    // p3 unreadCount reflects all server unread items including incoming n-000-incoming
    const expectedServerUnread = Number(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE user_id='user-a' AND data='{\"recipientRole\":\"provider\"}' AND type!='SERVICE_REQUEST' AND read=0").get()?.c);
    expect(merged.unreadCount).toBe(expectedServerUnread);

    // Refreshing from page 1 retrieves all 126 unique items (125 original + 1 incoming), zero duplicates or missing records
    const r1 = await loadInbox();
    const r2 = await loadInbox(r1.nextCursor!);
    const r3 = await loadInbox(r2.nextCursor!);
    const refreshedAll = mergeNotificationInboxPage(mergeNotificationInboxPage(r1, r2), r3);
    expect(refreshedAll.items).toHaveLength(126);
    expect(new Set(refreshedAll.items.map((i) => i.id)).size).toBe(126);
    expect(refreshedAll.items[0]?.id).toBe("n-000-incoming");
    expect(refreshedAll.nextCursor).toBeNull();

    // Edge Case 1: 125 IDs selected; batch 1 (100) succeeds, batch 2 (25) fails -> reconciles surviving 25 + incoming
    const all125Ids = merged.items.map((i) => i.id);
    const partialBatchCalls: { ids: string[] }[] = [];
    let batchNum = 0;
    const partialBatchRequest = (async <T>(path: string, body?: unknown, method?: string, tokenOverride?: string | null) => {
      if (path.includes("/bulk-delete")) {
        batchNum += 1;
        partialBatchCalls.push(body as { ids: string[] });
        if (batchNum === 2) {
          throw new MobileApiError("Batch 2 rejected", "INTERNAL_ERROR", undefined, undefined, 500);
        }
      }
      return clientRequest<T>(path, body, method, tokenOverride);
    }) as typeof import("../../mobile/src/api/client").api;

    let partialErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: all125Ids,
        request: partialBatchRequest,
        reconcile: () => loadInbox(),
      });
    } catch (e) {
      partialErr = e as BulkDeletePartialError;
    }
    expect(partialBatchCalls).toHaveLength(2);
    expect(partialBatchCalls[0]?.ids).toHaveLength(100);
    expect(partialBatchCalls[1]?.ids).toHaveLength(25);
    expect(partialErr?.code).toBe("BULK_DELETE_RECONCILED");
    expect(partialErr?.committedIds).toHaveLength(100);
    // Remaining 25 + incoming = 26 rows intact in DB and in reconciledInbox
    expect(partialErr?.reconciledInbox?.items).toHaveLength(26);
    expect(partialErr?.reconciledInbox?.items.map((i) => i.id)).toContain("n-125");
    expect(partialErr?.reconciledInbox?.items.map((i) => i.id)).toContain("n-000-incoming");

    // Also verify when reconcile() itself fails after batch 1 succeeded, committedIds are still surfaced for selection/cache trim
    const remaining26Ids = partialErr!.reconciledInbox!.items.map((i) => i.id);
    expect(remaining26Ids).toHaveLength(26);
    // Re-add 100 items so 2 batches run again, fail batch 2 AND fail reconcile()
    for (let i = 1; i <= 100; i++) {
      insert.run(`r-${String(i).padStart(3, "0")}`, "user-a", "JOB_UPDATED", `R ${i}`, "Body", '{"recipientRole":"provider"}', 0, 1700000600 + i);
    }
    const batch100And26 = [...Array.from({ length: 100 }, (_, idx) => `r-${String(idx + 1).padStart(3, "0")}`), ...remaining26Ids];
    let secondBatchNum = 0;
    let offlineAfterCommitErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: batch100And26,
        request: (async <T>(path: string, body?: unknown, method?: string, tokenOverride?: string | null) => {
          if (path.includes("/bulk-delete")) {
            secondBatchNum += 1;
            if (secondBatchNum === 2) {
              throw new MobileApiError("Batch 2 offline", "NETWORK_ERROR");
            }
          }
          return clientRequest<T>(path, body, method, tokenOverride);
        }) as typeof import("../../mobile/src/api/client").api,
        reconcile: async () => {
          throw new MobileApiError("Reconcile offline", "NETWORK_ERROR");
        },
      });
    } catch (e) {
      offlineAfterCommitErr = e as BulkDeletePartialError;
    }
    expect(offlineAfterCommitErr?.committedIds).toHaveLength(100);
    expect(db.prepare("SELECT COUNT(*) as c FROM notifications WHERE user_id='user-a' AND data='{\"recipientRole\":\"provider\"}' AND type!='SERVICE_REQUEST'").get()?.c).toBe(26);
  });

  it("Edge Case 3 & 4: aborts subsequent batches on account switch and blocks rapid double-tap duplicate sends", async () => {
    const insert = db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (let i = 76; i <= 125; i++) {
      insert.run(`n-${String(i).padStart(3, "0")}`, "user-a", "JOB_UPDATED", `Alert ${i}`, `Body ${i}`, '{"recipientRole":"provider"}', 0, 1700000100 - i);
    }

    // Edge Case 3: Switch from user-a to user-b while batch 1 is in flight -> batch 2 and reconcile NEVER run
    let activeUser = "user-a";
    const switchCalls: { token: string | null | undefined; batchLen: number }[] = [];
    const switchController = new AbortController();
    const switchRequest = (async <T>(
      _path: string,
      body?: unknown,
      _method?: string,
      tokenOverride?: string | null,
    ) => {
      switchCalls.push({ token: tokenOverride, batchLen: (body as { ids: string[] }).ids.length });
      // User logs out / switches to user-b before batch 1 completes
      activeUser = "user-b";
      switchController.abort();
      return { success: true, count: (body as { ids: string[] }).ids.length } as T;
    }) as typeof import("../../mobile/src/api/client").api;
    const reconcileSpy = vi.fn();
    const ids125 = Array.from({ length: 125 }, (_, i) => `n-${String(i + 1).padStart(3, "0")}`);

    await expect(
      bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ids125,
        tokenOverride: "token-user-a",
        signal: switchController.signal,
        shouldContinue: () => activeUser === "user-a",
        request: switchRequest,
        reconcile: reconcileSpy,
      }),
    ).rejects.toMatchObject({ code: "REQUEST_CANCELLED" });
    expect(switchCalls).toHaveLength(1);
    expect(switchCalls[0]?.token).toBe("token-user-a");
    expect(reconcileSpy).not.toHaveBeenCalled();

    // Edge Case 4: Rapid double-tap lock prevents duplicate POST calls
    const lock = { current: false };
    let postCount = 0;
    const guardedDelete = async () => {
      if (lock.current) return false;
      lock.current = true;
      try {
        await bulkDeleteSelectedNotifications({
          role: "provider",
          scope: "work",
          ids: ["n-001", "n-002"],
          request: (async <T>() => {
            postCount += 1;
            await new Promise((r) => setTimeout(r, 15));
            return { success: true, count: 2 } as T;
          }) as typeof import("../../mobile/src/api/client").api,
        });
        return true;
      } finally {
        lock.current = false;
      }
    };
    const [firstTap, secondTap] = await Promise.all([guardedDelete(), guardedDelete()]);
    expect(firstTap).toBe(true);
    expect(secondTap).toBe(false);
    expect(postCount).toBe(1);
  });

  it("Edge Case 6: shares dashboard cache key so opening inbox within staleTime triggers zero duplicate GETs", async () => {
    const { calls, loadInbox } = makeMockClient();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: CACHE_TIERS.feed.staleTime, retry: false } },
    });
    const key = queryKeys.notifications("user-a", "provider", "work");

    // 1. Dashboard preloads the shared key
    await queryClient.fetchQuery({
      queryKey: key,
      staleTime: CACHE_TIERS.feed.staleTime,
      queryFn: () => loadInbox(),
    });
    expect(calls).toHaveLength(1);

    // 2. Opening NotificationsScreen observes the same queryKey within 90s staleTime -> 0 extra GETs
    await queryClient.ensureQueryData({
      queryKey: key,
      staleTime: CACHE_TIERS.feed.staleTime,
      queryFn: () => loadInbox(),
    });
    expect(calls).toHaveLength(1);
  });

  it("NOT-005 hardening: prevents partial committed tracking, rejects invalid/unsuccessful counts, and requires verified scope", async () => {
    const { clientRequest, loadInbox } = makeMockClient();

    // 1. Only 80 of 100 deleted in batch 1, batch 2 fails -> batch 1 must NOT be marked committed (online & offline reconcile)
    const ids125 = Array.from({ length: 125 }, (_, i) => `b-${i + 1}`);
    let callIdx = 0;
    const partial80Request = (async <T>(_path: string, body?: unknown) => {
      callIdx += 1;
      if (callIdx === 1) {
        expect((body as { ids: string[] }).ids).toHaveLength(100);
        return { success: true, count: 80 } as T;
      }
      throw new MobileApiError("Batch 2 failed", "NETWORK_ERROR");
    }) as typeof import("../../mobile/src/api/client").api;

    // 1a. Online reconcile runs even when batch 1 had partial 80/100 count, and committedIds stays undefined
    const reconcileSpy = vi.fn(() => loadInbox());
    let onlinePartialErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ids125,
        request: partial80Request,
        reconcile: reconcileSpy,
      });
    } catch (e) {
      onlinePartialErr = e as BulkDeletePartialError;
    }
    expect(reconcileSpy).toHaveBeenCalledTimes(1);
    expect(onlinePartialErr?.code).toBe("BULK_DELETE_RECONCILED");
    expect(onlinePartialErr?.committedIds).toBeUndefined();

    // 1b. Offline reconcile failure after 80/100 -> committedIds is STILL undefined (never deletes all 100 locally)
    callIdx = 0;
    let offlinePartialErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ids125,
        request: partial80Request,
        reconcile: async () => {
          throw new MobileApiError("Reconcile offline", "NETWORK_ERROR");
        },
      });
    } catch (e) {
      offlinePartialErr = e as BulkDeletePartialError;
    }
    expect(offlinePartialErr?.committedIds).toBeUndefined();

    // 1c. Batch 1 full (100/100), Batch 2 partial (15/25), Batch 3 fails + offline reconcile -> ONLY Batch 1's 100 marked committed
    const ids225 = Array.from({ length: 225 }, (_, i) => `m-${i + 1}`);
    let multiIdx = 0;
    let multiErr: BulkDeletePartialError | null = null;
    try {
      await bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ids225,
        request: (async <T>() => {
          multiIdx += 1;
          if (multiIdx === 1) return { success: true, count: 100 } as T;
          if (multiIdx === 2) return { success: true, count: 15 } as T;
          throw new MobileApiError("Batch 3 failed", "NETWORK_ERROR");
        }) as typeof import("../../mobile/src/api/client").api,
        reconcile: async () => {
          throw new MobileApiError("Reconcile offline", "NETWORK_ERROR");
        },
      });
    } catch (e) {
      multiErr = e as BulkDeletePartialError;
    }
    expect(multiErr?.committedIds).toEqual(ids225.slice(0, 100));

    // 2. Invalid / unsuccessful bulk-delete responses must NEVER succeed
    for (const badResponse of [
      { success: false, count: 0 },
      { success: true }, // missing count
      { success: true, count: -1 },
      { success: true, count: 1.5 },
      { success: true, count: 4 }, // exceeds batch length 3
      null,
    ]) {
      await expect(
        bulkDeleteSelectedNotifications({
          role: "provider",
          scope: "work",
          ids: ["n-001", "n-002", "n-003"],
          request: (async <T>() => badResponse as T) as typeof import("../../mobile/src/api/client").api,
        }),
      ).rejects.toThrow();
    }

    // 2b. Missing count with reconcile must NOT succeed unless verified full inbox proves deletion
    await expect(
      bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-001", "n-002"],
        request: (async <T>() => ({ success: true } as T)) as typeof import("../../mobile/src/api/client").api,
        reconcile: () => loadInbox(), // n-001 and n-002 still exist!
      }),
    ).rejects.toMatchObject({ code: "BULK_DELETE_RECONCILED" });

    // 3. Scope verification: unverified / legacy inbox response (scopeVerified: false) must NEVER confirm deletion
    const unverifiedInbox = validateNotificationInbox(
      {
        role: "provider",
        items: [],
        unreadCount: 0,
      },
      "provider",
      "work",
    );
    expect(unverifiedInbox.scopeVerified).toBe(false);
    await expect(
      bulkDeleteSelectedNotifications({
        role: "provider",
        scope: "work",
        ids: ["n-001", "n-002"],
        request: (async <T>() => ({ success: true, count: 1 } as T)) as typeof import("../../mobile/src/api/client").api,
        reconcile: async () => unverifiedInbox,
      }),
    ).rejects.toMatchObject({ code: "BULK_DELETE_RECONCILED" });

    void clientRequest;
  });
});
