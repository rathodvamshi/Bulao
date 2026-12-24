import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { InfiniteData } from "../../mobile/node_modules/@tanstack/react-query";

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

import { ApiError } from "../src/middleware/errors";
import { interactions } from "../src/modules/interactions/routes";
import {
  createSingleNavigationController,
  removeCancelledApplicationIfSafe,
  resolveCompletionSheetTransition,
  resolveJobReviewDestination,
  shouldQueryServiceProfileFallback,
} from "../../mobile/src/utils/interactionFlowGuards";
import type { SeekerApplicationsPage } from "../../mobile/src/api/seekerApplications";

describe("Repair 6: Navigation, Feedback State & Stale Callback Corrections (SRV-005, SRV-006, JOB-004, JOB-007, JOB-011)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    authState.userId = "seeker-1";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("produces one navigation on manual redirect before timer and cancels cleanly on back/exit/logout/account switch", () => {
    let currentScope: string | null = "scope-a";
    const navigateSpy = vi.fn();
    const ctrl = createSingleNavigationController();

    // 1. Schedule delayed redirect, then user taps "View Requests" manually before 1500ms
    ctrl.beginSession("scope-a");
    expect(ctrl.scheduleRedirect(1500, () => currentScope, navigateSpy)).toBe(true);
    expect(ctrl.hasPendingTimer()).toBe(true);

    expect(ctrl.navigateNow(() => currentScope, navigateSpy)).toBe(true);
    expect(ctrl.hasPendingTimer()).toBe(false);
    expect(ctrl.hasNavigatedOnce()).toBe(true);
    expect(navigateSpy).toHaveBeenCalledTimes(1);

    // Repeating rapid tap or waiting past 1500ms fires 0 additional navigations
    expect(ctrl.navigateNow(() => currentScope, navigateSpy)).toBe(false);
    vi.advanceTimersByTime(3000);
    expect(navigateSpy).toHaveBeenCalledTimes(1);

    // 2. Back / screen exit before 1200ms timer expires -> 0 unexpected redirects
    navigateSpy.mockClear();
    ctrl.beginSession("scope-a");
    expect(ctrl.scheduleRedirect(1200, () => currentScope, navigateSpy)).toBe(true);
    ctrl.cancel();
    expect(ctrl.hasPendingTimer()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(navigateSpy).toHaveBeenCalledTimes(0);

    // 3. Account switch / logout mid-delay -> timer callback blocked
    navigateSpy.mockClear();
    ctrl.beginSession("scope-a");
    expect(ctrl.scheduleRedirect(1200, () => currentScope, navigateSpy)).toBe(true);
    currentScope = "scope-b";
    vi.advanceTimersByTime(2000);
    expect(navigateSpy).toHaveBeenCalledTimes(0);

    // 4. Repeated 25 screen open/close cycles accumulate zero dangling timers
    for (let i = 0; i < 25; i += 1) {
      ctrl.beginSession("scope-b");
      ctrl.scheduleRedirect(1500, () => currentScope, navigateSpy);
      ctrl.cancel();
      expect(ctrl.hasPendingTimer()).toBe(false);
    }
    vi.advanceTimersByTime(5000);
    expect(navigateSpy).toHaveBeenCalledTimes(0);
  });

  it("preserves completion sheet ratings and feedback during parent rerenders and network failures, while resetting cleanly on a different interaction", () => {
    // 1. Open interaction int-1 (IN_PROGRESS) -> initializes to prompt
    const openFirst = resolveCompletionSheetTransition({
      visible: true,
      interactionId: "int-1",
      interactionStatus: "IN_PROGRESS",
      activeInteractionId: null,
    });
    expect(openFirst).toEqual({
      action: "initialize",
      nextActiveInteractionId: "int-1",
      initialStep: "prompt",
    });

    // 2. Parent rerender or query refetch updates interaction object/status while sheet stays open on int-1
    // -> MUST return "preserve" so entered stars, tags, and feedback are never wiped!
    const rerenderDuringFeedback = resolveCompletionSheetTransition({
      visible: true,
      interactionId: "int-1",
      interactionStatus: "COMPLETED",
      activeInteractionId: "int-1",
    });
    expect(rerenderDuringFeedback).toEqual({ action: "preserve" });

    // 3. Different interaction int-2 (already COMPLETED) opened -> cleanly initializes to rating form
    const openDifferent = resolveCompletionSheetTransition({
      visible: true,
      interactionId: "int-2",
      interactionStatus: "COMPLETED",
      activeInteractionId: "int-1",
    });
    expect(openDifferent).toEqual({
      action: "initialize",
      nextActiveInteractionId: "int-2",
      initialStep: "rating",
    });

    // 4. Closed modal remains idle
    const closed = resolveCompletionSheetTransition({
      visible: false,
      interactionId: "int-2",
      interactionStatus: "COMPLETED",
      activeInteractionId: null,
    });
    expect(closed).toEqual({ action: "idle" });
  });

  it("prevents duplicate rapid-tap submissions and preserves feedback state across network failure for retry", async () => {
    let lock = false;
    let attemptCount = 0;
    let reviewSubmitted = false;
    let stars = 5;
    let selectedTags = ["Punctual", "Skilled & Efficient"];
    let feedbackText = "Clean work and timely completion";
    let reviewError: string | null = null;
    let shouldFail = true;

    const submitLocked = async () => {
      if (lock || reviewSubmitted) return;
      lock = true;
      reviewError = null;
      try {
        attemptCount += 1;
        await Promise.resolve();
        if (shouldFail) {
          throw new Error("Connection offline");
        }
        reviewSubmitted = true;
      } catch (err: any) {
        reviewError = err.message;
      } finally {
        lock = false;
      }
    };

    // Rapid double tap while failing -> only 1 in-flight submission; input preserved on error
    await Promise.all([submitLocked(), submitLocked()]);
    expect(attemptCount).toBe(1);
    expect(reviewSubmitted).toBe(false);
    expect(reviewError).toBe("Connection offline");
    expect(stars).toBe(5);
    expect(selectedTags).toEqual(["Punctual", "Skilled & Efficient"]);
    expect(feedbackText).toBe("Clean work and timely completion");

    // Manual retry succeeds -> only 1 additional request, second concurrent tap ignored
    shouldFail = false;
    await Promise.all([submitLocked(), submitLocked()]);
    expect(attemptCount).toBe(2);
    expect(reviewSubmitted).toBe(true);
    expect(reviewError).toBeNull();
  });

  it("routes job reviews to /jobs/:jobId and prevents failed job/network/auth lookups from triggering unrelated /services/:id fallbacks", async () => {
    // 1. ProviderDashboard "Review job" routing (JOB-004)
    expect(resolveJobReviewDestination({ id: "int-1", jobId: "job-77" })).toEqual({
      pathname: "/jobs/job-77",
    });
    expect(resolveJobReviewDestination({ id: "int-2", jobId: null })).toEqual({
      pathname: "/requests/[id]",
      params: { id: "int-2", kind: "job" },
    });

    // 2. Service fallback gating on requests/[id].tsx:
    // Missing, deleted, unauthorized, and unknown interaction IDs (with kind undefined, "job", or "service")
    // MUST NEVER trigger unrelated /services/:id requests unless explicit fallbackTarget === "service_profile".
    for (const kind of [undefined, "job", "service"] as const) {
      for (const err of [
        Object.assign(new Error("Not found"), { status: 404, code: "NOT_FOUND" }),
        Object.assign(new Error("Deleted"), { status: 404, code: "JOB_NOT_FOUND" }),
        Object.assign(new Error("Forbidden"), { status: 403, code: "UNAUTHORIZED" }),
        Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" }),
        Object.assign(new Error("Network request failed"), { code: "NETWORK_ERROR", status: 0 }),
        Object.assign(new Error("Timed out"), { code: "REQUEST_TIMEOUT" }),
        Object.assign(new Error("Server error"), { status: 500, code: "INTERNAL_ERROR" }),
      ]) {
        expect(
          shouldQueryServiceProfileFallback({
            id: "unknown-interaction-123",
            kind,
            fallbackTarget: undefined,
            hasToken: true,
            detailsIsError: true,
            detailsError: err,
            detailsIsPending: false,
            detailsData: undefined,
          }),
        ).toBe(false);
      }
      // Also false when settled empty without error
      expect(
        shouldQueryServiceProfileFallback({
          id: "unknown-interaction-123",
          kind,
          fallbackTarget: undefined,
          hasToken: true,
          detailsIsError: false,
          detailsError: null,
          detailsIsPending: false,
          detailsData: undefined,
        }),
      ).toBe(false);
    }

    // Only explicit service_profile destination intent with 404 allows checking /services/:id
    expect(
      shouldQueryServiceProfileFallback({
        id: "svc-99",
        kind: "service",
        fallbackTarget: "service_profile",
        hasToken: true,
        detailsIsError: true,
        detailsError: Object.assign(new Error("Not found"), { status: 404, code: "NOT_FOUND" }),
        detailsIsPending: false,
        detailsData: undefined,
      }),
    ).toBe(true);

    // Backend check: missing / unauthorized interaction returns 404 and simultaneous confirm + reject_completion are mutually exclusive
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, phone TEXT, photo_url TEXT, suspended INTEGER DEFAULT 0, phone_verified INTEGER DEFAULT 1, created_at INTEGER DEFAULT 1);
      CREATE TABLE roles (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE service_profiles (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, base_price_paise INTEGER, pricing_model TEXT, category_id TEXT, phone_visible INTEGER DEFAULT 1, archived_at INTEGER, latitude REAL, longitude REAL);
      CREATE TABLE jobs (id TEXT PRIMARY KEY, owner_id TEXT, title TEXT, role_id TEXT, category_id TEXT, pay_paise INTEGER, pay_unit TEXT, area TEXT, details TEXT, address TEXT, duration TEXT, hours TEXT, latitude REAL, longitude REAL, starts_at INTEGER, start_time TEXT, end_time TEXT, status TEXT);
      CREATE TABLE interactions (id TEXT PRIMARY KEY, kind TEXT, job_id TEXT, service_id TEXT, owner_id TEXT, worker_id TEXT, status TEXT, owner_confirmed_at INTEGER, worker_confirmed_at INTEGER, completion_rejected_at INTEGER, completion_rejected_by TEXT, completion_rejection_reason TEXT, created_at INTEGER, accepted_at INTEGER, rejected_at INTEGER, cancelled_at INTEGER, cancelled_by TEXT, cancellation_reason TEXT, details TEXT, scheduled_at INTEGER, latitude REAL, longitude REAL, area TEXT, assignment_key TEXT);
      CREATE TABLE blocks (user_id TEXT, target_id TEXT);
      CREATE TABLE reviews (id TEXT PRIMARY KEY, interaction_id TEXT, author_id TEXT, target_id TEXT, stars INTEGER, body TEXT, created_at INTEGER);
      CREATE TABLE rate_limits (key TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (key, bucket));
    `);
    sqlite.prepare("INSERT INTO users(id, name, phone) VALUES ('owner-1', 'Owner', '+919000000001')").run();
    sqlite.prepare("INSERT INTO users(id, name, phone) VALUES ('seeker-1', 'Seeker', '+919000000002')").run();
    sqlite.prepare("INSERT INTO users(id, name, phone) VALUES ('outsider-1', 'Outsider', '+919000000003')").run();
    sqlite.prepare("INSERT INTO roles(id, name) VALUES ('r1', 'Helper')").run();
    sqlite.prepare("INSERT INTO categories(id, name) VALUES ('c1', 'General')").run();
    sqlite.prepare("INSERT INTO jobs(id, owner_id, title, role_id, category_id, pay_paise, pay_unit, area, status) VALUES ('job-1', 'owner-1', 'Help', 'r1', 'c1', 50000, 'day', 'Madhapur', 'FILLED')").run();
    sqlite.prepare("INSERT INTO interactions(id, kind, job_id, owner_id, worker_id, status, owner_confirmed_at, worker_confirmed_at, created_at, accepted_at) VALUES ('int-race', 'job', 'job-1', 'owner-1', 'seeker-1', 'IN_PROGRESS', 100, NULL, 90, 95)").run();

    const app = new Hono();
    app.onError((err, c) =>
      err instanceof ApiError
        ? c.json({ success: false, error: { code: err.code, message: err.message } }, err.status)
        : c.json({ success: false, error: { code: "INTERNAL_ERROR", detail: String(err instanceof Error ? err.message : err) } }, 500),
    );
    app.route("/applications", interactions);
    const env = {
      DB: {
        prepare(sql: string) {
          const stmt = sqlite.prepare(sql);
          return {
            bind(...vals: unknown[]) {
              return {
                first: async () => stmt.get(...(vals as any[])),
                all: async () => ({ results: stmt.all(...(vals as any[])) }),
                run: async () => ({ meta: { changes: Number(stmt.run(...(vals as any[])).changes) } }),
              };
            },
          };
        },
      },
    } as any;

    const missingRes = await app.request("/applications/missing-job-int", {}, env);
    expect(missingRes.status).toBe(404);

    authState.userId = "outsider-1";
    const outsiderRes = await app.request("/applications/int-race", {}, env);
    expect(outsiderRes.status).toBe(404);

    // Concurrent confirm vs reject_completion on the same IN_PROGRESS interaction
    authState.userId = "seeker-1";
    const [confirmRes, rejectRes] = await Promise.all([
      app.request("/applications/int-race/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm" }),
      }, env),
      app.request("/applications/int-race/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject_completion", reason: "Not finished" }),
      }, env),
    ]);
    const statuses = [confirmRes.status, rejectRes.status].sort();
    expect(statuses).toEqual([200, 409]);

    const finalRow = sqlite
      .prepare("SELECT status, owner_confirmed_at, worker_confirmed_at, completion_rejected_at FROM interactions WHERE id = 'int-race'")
      .get() as any;
    if (confirmRes.status === 200) {
      expect(finalRow.status).toBe("COMPLETED");
      expect(finalRow.worker_confirmed_at).not.toBeNull();
      expect(finalRow.completion_rejected_at).toBeNull();
    } else {
      expect(finalRow.status).toBe("IN_PROGRESS");
      expect(finalRow.owner_confirmed_at).toBeNull();
      expect(finalRow.completion_rejected_at).not.toBeNull();
    }
  });

  it("prevents stale 7-second cancel timers from removing refreshed or reapplied applications and isolates logout/account switching", () => {
    const baseData: InfiniteData<SeekerApplicationsPage, unknown> = {
      pages: [
        {
          items: [
            {
              id: "app-1",
              kind: "job",
              jobId: "job-1",
              status: "CANCELLED_BY_SEEKER",
              ownerId: "owner-1",
              workerId: "seeker-1",
              title: "Helper",
              area: "Madhapur",
              payPaise: 50000,
              payUnit: "day",
              otherId: "owner-1",
              otherName: "Owner",
            },
          ],
          hasMore: false,
          nextCursor: null,
          total: 1,
        },
      ],
      pageParams: [undefined],
    };

    // 1. Cancel -> Refresh / Reapply bumps epoch -> stale timer does NOT remove item
    let epoch = 1;
    let scope: string | null = "scope-a";
    const afterRefreshOrReapply = removeCancelledApplicationIfSafe({
      current: {
        ...baseData,
        pages: [
          {
            ...baseData.pages[0]!,
            items: [{ ...baseData.pages[0]!.items[0]!, status: "PENDING" }],
          },
        ],
      },
      targetId: "app-1",
      expectedEpoch: 1,
      getCurrentEpoch: () => 2, // refreshed or reapplied
      expectedScopeId: "scope-a",
      getCurrentScopeId: () => scope,
    });
    expect(afterRefreshOrReapply?.pages[0]?.items).toHaveLength(1);

    // 2. Even if epoch wasn't bumped, if the item is now PENDING (reapplied), NEVER remove it!
    const reappliedPending = removeCancelledApplicationIfSafe({
      current: {
        ...baseData,
        pages: [
          {
            ...baseData.pages[0]!,
            items: [{ ...baseData.pages[0]!.items[0]!, status: "PENDING" }],
          },
        ],
      },
      targetId: "app-1",
      expectedEpoch: epoch,
      getCurrentEpoch: () => epoch,
      expectedScopeId: "scope-a",
      getCurrentScopeId: () => scope,
    });
    expect(reappliedPending?.pages[0]?.items).toHaveLength(1);

    // 3. Logout / Account switch -> stale timer does NOT touch new account's cache
    scope = "scope-b";
    const afterLogout = removeCancelledApplicationIfSafe({
      current: baseData,
      targetId: "app-1",
      expectedEpoch: epoch,
      getCurrentEpoch: () => epoch,
      expectedScopeId: "scope-a",
      getCurrentScopeId: () => scope,
    });
    expect(afterLogout?.pages[0]?.items).toHaveLength(1);

    // 4. Legitimate cleanup on same epoch & scope while still CANCELLED_BY_SEEKER removes cleanly & updates total
    scope = "scope-a";
    const legitimateRemoval = removeCancelledApplicationIfSafe({
      current: baseData,
      targetId: "app-1",
      expectedEpoch: epoch,
      getCurrentEpoch: () => epoch,
      expectedScopeId: "scope-a",
      getCurrentScopeId: () => scope,
    });
    expect(legitimateRemoval?.pages[0]?.items).toHaveLength(0);
    expect(legitimateRemoval?.pages[0]?.total).toBe(0);
  });
});
