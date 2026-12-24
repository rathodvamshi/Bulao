import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import type { Env } from "../src/config/env";
import { hash as sha256 } from "../src/modules/auth/session";
import { setAuthExpiredHandler, setAuthTokenGetter } from "../../mobile/src/api/client";
import {
  bootstrapAuth,
  markSessionFresh,
  performLogout,
  refreshSession,
  resetSessionValidationState,
} from "../../mobile/src/auth/authService";
import {
  FOREGROUND_VALIDATE_MIN_AGE_MS,
  SESSION_HEARTBEAT_INTERVAL_MS,
  STARTUP_VALIDATION_TIMEOUT_MS,
  isFirstRouteReady,
  shouldPrewarmHome,
  startForegroundSessionMonitor,
} from "../../mobile/src/auth/startupController";
import { refreshAppAssets } from "../../mobile/src/api/assets";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const storageMock = vi.hoisted(() => ({
  saveSession: vi.fn<(...args: any[]) => Promise<void>>(),
  getSession: vi.fn<() => Promise<any>>(),
  clearSession: vi.fn<() => Promise<void>>(),
  clearSessionIfMatches: vi.fn<(...args: any[]) => Promise<boolean>>(async () => true),
  hasSession: vi.fn<() => Promise<boolean>>(),
}));

vi.mock("../../mobile/src/auth/authStorage", () => storageMock);
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => {}),
    removeItem: vi.fn(async () => {}),
  },
}));
vi.mock("../../mobile/src/components/AppImage", () => ({
  prefetchAppAssetUrl: vi.fn(),
}));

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
          out.push(/^\s*SELECT\b/i.test(s.sql) ? await s.all() : await s.run());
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

describe("Repair 4A: Authentication, Startup & Offline Recovery", () => {
  let sqlite: DatabaseSync;
  let db: D1Database;
  let env: Env;

  beforeEach(() => {
    resetSessionValidationState();
    vi.resetAllMocks();
    const migrated = createMigratedSqliteD1();
    sqlite = migrated.sqlite;
    db = migrated.db;
    env = {
      DB: db,
      APP_ENV: "development",
      AUTH_HASH_KEY: "test-hash-key-repair4a-at-least-32-chars",
      AUTH_EVENTS: { send: vi.fn(async () => {}) },
    } as unknown as Env;
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.bulao.test/api/v1");
    setAuthExpiredHandler(() => {});
    setAuthTokenGetter(() => null);
  });

  afterEach(() => {
    resetSessionValidationState();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    setAuthTokenGetter(() => null);
  });

  async function seedUser(id: string, name: string, phone: string, expiresAt: number) {
    const nowSec = Math.floor(Date.now() / 1000);
    sqlite
      .prepare(
        `INSERT INTO users (id, phone, phone_verified, name, area, created_at)
         VALUES (?, ?, 1, ?, 'Madhapur', ?)`,
      )
      .run(id, phone, name, nowSec);
    const rawToken = `tok-${id}-${Math.random().toString(36).slice(2, 10)}`;
    const tokenHash = await sha256(rawToken, env.AUTH_HASH_KEY);
    sqlite
      .prepare(
        `INSERT INTO sessions (hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(tokenHash, id, expiresAt, nowSec);
    return rawToken;
  }

  function installBackendFetch() {
    const requests: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const parsed = new URL(String(input));
        requests.push(`${(init?.method || "GET").toUpperCase()} ${parsed.pathname}`);
        const req = new Request(`https://example.test${parsed.pathname}${parsed.search}`, {
          method: init?.method || "GET",
          headers: init?.headers,
          body: init?.body,
          signal: init?.signal,
        });
        return app.fetch(req, env, { waitUntil: () => {} } as any);
      }),
    );
    return requests;
  }

  it("fresh install: skips /auth/me completely and readies /auth route immediately", async () => {
    storageMock.getSession.mockResolvedValueOnce(null);
    const requests = installBackendFetch();

    const result = await bootstrapAuth();
    expect(result).toEqual({ status: "unauthenticated", reason: "no_session" });
    expect(requests).toHaveLength(0);
    expect(storageMock.saveSession).not.toHaveBeenCalled();

    expect(
      isFirstRouteReady({
        navigationReady: true,
        fontsLoaded: true,
        segments: ["auth"],
        authStatus: "unauthenticated",
        hasAuthError: false,
      }),
    ).toBe(true);
  });

  it("valid saved session: executes exactly 1 /auth/me across startup + immediate foreground mount and skips redundant storage write", async () => {
    const futureExpiry = Math.floor(Date.now() / 1000) + 30 * 86400;
    const token = await seedUser("user-valid", "Sita Provider", "+919811111101", futureExpiry);
    const stored = { token, expiresAt: futureExpiry, userId: "user-valid" };
    storageMock.getSession.mockResolvedValue(stored);
    const requests = installBackendFetch();

    const boot = await bootstrapAuth();
    expect(boot.status).toBe("authenticated");
    // Backend did not extend a fresh 30-day session -> zero extra storage write
    expect(storageMock.saveSession).not.toHaveBeenCalled();

    // Mounting foreground monitor right after startup must NOT send a duplicate immediate /auth/me
    const appListeners = new Set<(state: string) => void>();
    const onRevoked = vi.fn();
    const stop = startForegroundSessionMonitor({
      token,
      validate: (t, opts) => refreshSession(t, opts),
      isAppActive: () => true,
      onSessionRevoked: onRevoked,
      subscribeAppState: (fn) => {
        appListeners.add(fn);
        return () => appListeners.delete(fn);
      },
    });

    // Simulate rapid foreground switching within 60s cooldown (5 transitions)
    for (let i = 0; i < 5; i++) {
      for (const fn of appListeners) fn("active");
    }
    await Promise.resolve();

    expect(requests).toEqual(["GET /api/v1/auth/me"]);
    expect(onRevoked).not.toHaveBeenCalled();

    stop();
    expect(appListeners.size).toBe(0);
  });

  it("expired and revoked sessions: clears expired local token with 0 requests and logs out revoked sessions on foreground heartbeat", async () => {
    const expiredAt = Math.floor(Date.now() / 1000) - 60;
    storageMock.getSession.mockResolvedValueOnce({
      token: "expired-tok",
      expiresAt: expiredAt,
      userId: "user-exp",
    });
    const requests = installBackendFetch();

    const localExpired = await bootstrapAuth();
    expect(localExpired).toEqual({ status: "unauthenticated", reason: "expired" });
    expect(storageMock.clearSession).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(0);

    // Next: revoked session on server triggers foreground revocation after idle interval
    vi.useFakeTimers();
    const futureExpiry = Math.floor(Date.now() / 1000) + 30 * 86400;
    const revokedToken = await seedUser("user-rev", "Ram", "+919811111102", futureExpiry);
    sqlite.prepare("DELETE FROM sessions WHERE user_id = ?").run("user-rev");
    markSessionFresh({ token: revokedToken, expiresAt: futureExpiry, userId: "user-rev" });

    const onRevoked = vi.fn();
    const stop = startForegroundSessionMonitor({
      token: revokedToken,
      validate: (t, opts) => refreshSession(t, opts),
      isAppActive: () => true,
      onSessionRevoked: onRevoked,
      subscribeAppState: () => () => {},
    });

    try {
      await vi.advanceTimersByTimeAsync(SESSION_HEARTBEAT_INTERVAL_MS);
      await vi.waitFor(() => {
        expect(onRevoked).toHaveBeenCalledWith(revokedToken);
      });
    } finally {
      stop();
    }
  });

  it("offline launch, slow internet timeout, and 503 server error: expose Retry screen behind splash without wiping stored session", async () => {
    const stored = {
      token: "offline-token",
      expiresAt: Math.floor(Date.now() / 1000) + 86400,
      userId: "user-offline",
    };
    storageMock.getSession.mockResolvedValue(stored);

    // 1. Disconnected internet
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Network request failed");
      }),
    );
    const offlineResult = await bootstrapAuth();
    expect(offlineResult.status).toBe("network_error");
    expect(storageMock.clearSession).not.toHaveBeenCalled();

    // Verify AUTH-002 fix: root index with [] or ["index"] MUST reveal Retry screen immediately
    for (const segs of [[], ["index"]] as const) {
      expect(
        isFirstRouteReady({
          navigationReady: true,
          fontsLoaded: true,
          segments: segs,
          authStatus: "bootstrapping",
          hasAuthError: true,
        }),
      ).toBe(true);
    }

    // 2. Slow internet timeout: fails in bounded 8s (single attempt), preserves stored session (no accidental logout!)
    vi.useFakeTimers();
    let timeoutAttempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        timeoutAttempts += 1;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      }),
    );

    const pendingTimeout = bootstrapAuth();
    await vi.advanceTimersByTimeAsync(STARTUP_VALIDATION_TIMEOUT_MS + 50);
    const timeoutResult = await pendingTimeout;
    expect(timeoutAttempts).toBe(1);
    expect(timeoutResult.status).toBe("network_error");
    if (timeoutResult.status === "network_error") {
      expect(timeoutResult.error.message).toContain("timed out");
    }
    expect(storageMock.clearSession).not.toHaveBeenCalled();
    vi.useRealTimers();

    // 3. Server 503 outage -> controlled network_error preserving session
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { success: false, error: { code: "SERVICE_UNAVAILABLE", message: "Maintenance" } },
          { status: 503 },
        ),
      ),
    );
    const serverErrResult = await bootstrapAuth();
    expect(serverErrResult.status).toBe("network_error");
    expect(storageMock.clearSession).not.toHaveBeenCalled();
  });

  it("rapid retry/overlapping validations coalesce into 1 /auth/me call and logout during initialization blocks stale session restoration", async () => {
    const futureExpiry = Math.floor(Date.now() / 1000) + 2 * 86400; // within refresh threshold
    const token = await seedUser("user-race", "Race User", "+919811111103", futureExpiry);
    const stored = { token, expiresAt: futureExpiry, userId: "user-race" };
    storageMock.getSession.mockResolvedValue(stored);

    // 1. Overlapping validation calls for same token -> 1 fetch only
    let authCalls = 0;
    let releaseFirstFetch!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        authCalls += 1;
        await new Promise<void>((resolve) => {
          releaseFirstFetch = resolve;
        });
        const parsed = new URL(String(input));
        const req = new Request(`https://example.test${parsed.pathname}${parsed.search}`, {
          method: init?.method || "GET",
          headers: init?.headers,
          body: init?.body,
        });
        return app.fetch(req, env, { waitUntil: () => {} } as any);
      }),
    );

    const [p1, p2] = [bootstrapAuth(), refreshSession(token)];
    await vi.waitFor(() => expect(authCalls).toBe(1));
    releaseFirstFetch();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(authCalls).toBe(1);
    expect(r1.status).toBe("authenticated");
    expect(r2.valid).toBe(true);

    // 2. Logout during in-flight bootstrap initialization MUST abort and NEVER re-write SecureStore
    resetSessionValidationState();
    vi.resetAllMocks();
    storageMock.getSession.mockResolvedValue(stored);
    const abortController = new AbortController();
    let resolveStaleAuth!: (resp: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes("/auth/logout")) {
          return Promise.resolve(Response.json({ success: true, data: { revoked: true } }));
        }
        return new Promise<Response>((resolve) => {
          resolveStaleAuth = resolve;
        });
      }),
    );

    const inFlightBoot = bootstrapAuth({ signal: abortController.signal });
    await vi.waitFor(() => expect(typeof resolveStaleAuth).toBe("function"));

    // User logs out while bootstrap /auth/me is still in-flight
    abortController.abort();
    await performLogout(token);

    // Even if server finally answers with an extended expiry, SecureStore MUST remain cleared
    resolveStaleAuth(
      Response.json({
        success: true,
        data: {
          id: "user-race",
          name: "Race User",
          area: "Madhapur",
          expiresAt: futureExpiry + 30 * 86400,
        },
      }),
    );
    const cancelledResult = await inFlightBoot;
    expect(cancelledResult.status).toBe("unauthenticated");
    expect(storageMock.saveSession).not.toHaveBeenCalled();
  });

  it("gates Home background prefetches on confirmed launch location and keeps remote asset startup non-blocking", async () => {
    const validLoc = {
      area: "Madhapur, Hyderabad",
      address: "Madhapur, Hyderabad",
      latitude: 17.4486,
      longitude: 78.3908,
    };

    // Under location-onboarding (confirmedUserId is null or another user), Home must NOT prefetch!
    expect(
      shouldPrewarmHome({
        userId: "u1",
        confirmedUserId: null,
        location: validLoc,
      }),
    ).toBe(false);

    expect(
      shouldPrewarmHome({
        userId: "u1",
        confirmedUserId: "u2",
        location: validLoc,
      }),
    ).toBe(false);

    expect(
      shouldPrewarmHome({
        userId: "u1",
        confirmedUserId: "u1",
        location: validLoc,
      }),
    ).toBe(true);

    // Non-blocking remote asset startup resolves cleanly even if network fails
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Offline")));
    await expect(refreshAppAssets()).resolves.toBeUndefined();
    expect(FOREGROUND_VALIDATE_MIN_AGE_MS).toBe(60_000);
  });
});
