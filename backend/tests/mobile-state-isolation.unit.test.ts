import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const storageMap = vi.hoisted(() => new Map<string, string>());
const setItemSpy = vi.hoisted(() =>
  vi.fn(async (key: string, value: string) => {
    storageMap.set(key, value);
  }),
);
const getItemSpy = vi.hoisted(() =>
  vi.fn(async (key: string) => storageMap.get(key) ?? null),
);

vi.mock("../../mobile/src/store/secureStorage", () => ({
  secureStorage: {
    getItem: getItemSpy,
    setItem: setItemSpy,
    removeItem: vi.fn(async (key: string) => {
      storageMap.delete(key);
    }),
  },
}));

import { useJobsNotification } from "../../mobile/src/store/jobsNotification";
import { useLocation } from "../../mobile/src/store/location";
import { useJobDraftStore } from "../../mobile/src/features/post-job/store/useJobDraftStore";

describe("Step 2A: Mobile State Isolation & Lifecycle", () => {
  beforeEach(() => {
    storageMap.clear();
    vi.clearAllMocks();
    useJobsNotification.setState({
      activeUserId: null,
      seenApplicantCounts: {},
      workerAdjustments: {},
      byUser: {},
    });
    useLocation.setState({
      hydrated: true,
      activeUserId: null,
      confirmedUserId: null,
      location: null,
      locationsByUser: {},
      pendingLocation: null,
      savedLocations: [],
      isLocationSheetVisible: false,
    });
  });

  it("isolates useJobsNotification across logout and account switching (Account A -> logout -> Account B)", () => {
    // 1. Account A marks job-1 seen and increments workers
    useJobsNotification.getState().setActiveUser("user-A");
    useJobsNotification.getState().markJobSeen("job-1", 3);
    useJobsNotification.getState().incrementWorkers("job-1");

    expect(useJobsNotification.getState().isJobUnseen("job-1", 3)).toBe(false);
    expect(useJobsNotification.getState().getAdjustedWorkers("job-1", 1)).toBe(2);

    // 2. Account A logs out -> active notification state is cleared immediately
    useJobsNotification.getState().setActiveUser(null);
    expect(useJobsNotification.getState().activeUserId).toBeNull();
    expect(useJobsNotification.getState().seenApplicantCounts).toEqual({});
    expect(useJobsNotification.getState().workerAdjustments).toEqual({});
    expect(useJobsNotification.getState().isJobUnseen("job-1", 3)).toBe(true);
    expect(useJobsNotification.getState().getAdjustedWorkers("job-1", 1)).toBe(1);

    // 3. Account B logs in -> never sees Account A's seen counts or worker adjustments
    useJobsNotification.getState().setActiveUser("user-B");
    expect(useJobsNotification.getState().seenApplicantCounts).toEqual({});
    expect(useJobsNotification.getState().workerAdjustments).toEqual({});
    expect(useJobsNotification.getState().hasAnyUnseenJobs([{ id: "job-1", applicantCount: 3 }])).toBe(true);

    // 4. Account A logs back in -> retains Account A's own isolated state
    useJobsNotification.getState().setActiveUser("user-A");
    expect(useJobsNotification.getState().isJobUnseen("job-1", 3)).toBe(false);
    expect(useJobsNotification.getState().getAdjustedWorkers("job-1", 1)).toBe(2);
  });

  it("avoids redundant Zustand/SecureStore writes when markJobSeen or markAllJobsSeen has no changes", () => {
    useJobsNotification.getState().setActiveUser("user-A");
    useJobsNotification.getState().markJobSeen("job-1", 4);
    const writesAfterFirst = setItemSpy.mock.calls.length;

    // Repeating with equal or lower count must be a no-op
    useJobsNotification.getState().markJobSeen("job-1", 4);
    useJobsNotification.getState().markJobSeen("job-1", 2);
    useJobsNotification.getState().markAllJobsSeen([{ id: "job-1", applicantCount: 4 }]);
    expect(setItemSpy.mock.calls.length).toBe(writesAfterFirst);
  });

  it("isolates useLocation across logout and account switches", () => {
    const locA = { area: "Madhapur", address: "Madhapur, Hyderabad", latitude: 17.448, longitude: 78.391 };
    const locB = { area: "Gachibowli", address: "Gachibowli, Hyderabad", latitude: 17.440, longitude: 78.348 };

    useLocation.getState().setActiveUser("user-A");
    useLocation.getState().setLocation(locA);
    useLocation.getState().confirmForLaunch("user-A");
    expect(useLocation.getState().confirmedUserId).toBe("user-A");

    // Logout clears active location and confirmation
    useLocation.getState().setActiveUser(null);
    expect(useLocation.getState().location).toBeNull();
    expect(useLocation.getState().confirmedUserId).toBeNull();

    // Account B does not inherit Account A's location
    useLocation.getState().setActiveUser("user-B");
    expect(useLocation.getState().location).toBeNull();
    useLocation.getState().setLocation(locB);
    expect(useLocation.getState().location?.area).toBe("Gachibowli");

    // Switching back to A restores A's location but requires per-launch confirmation
    useLocation.getState().setActiveUser("user-A");
    expect(useLocation.getState().location?.area).toBe("Madhapur");
    expect(useLocation.getState().confirmedUserId).toBeNull();
  });

  it("preserves job draft ownership and prevents late async restoreSavedDraft from overwriting newer user", async () => {
    await useJobDraftStore.getState().setActiveUser("user-A");
    useJobDraftStore.getState().setSubcategory("school-tuition");
    useJobDraftStore.getState().setCustomText({ customTitle: "User A Draft" });
    await useJobDraftStore.getState().saveDraftNow();

    // Switch to user-B: user-B must not see user-A's draft
    await useJobDraftStore.getState().setActiveUser("user-B");
    expect(useJobDraftStore.getState().draft.customTitle).toBeUndefined();

    // Simulate a slow storage read for user-A resolving AFTER user-B is already active
    let resolveDelayed!: (val: string | null) => void;
    getItemSpy.mockImplementationOnce(
      () => new Promise<string | null>((resolve) => { resolveDelayed = resolve; }),
    );
    const staleRestore = useJobDraftStore.getState().restoreSavedDraft("user-A");
    resolveDelayed(storageMap.get("bulao_post_job_v2_draft_user-A") ?? null);
    const applied = await staleRestore;
    expect(applied).toBe(false);
    expect(useJobDraftStore.getState().activeUserId).toBe("user-B");
    expect(useJobDraftStore.getState().draft.customTitle).toBeUndefined();
  });

  it("prevents ABA race where an earlier Account A draft restore resolves after A -> B -> A switch and new edits", async () => {
    await useJobDraftStore.getState().setActiveUser("user-A");
    useJobDraftStore.getState().setSubcategory("school-tuition");
    useJobDraftStore.getState().setCustomText({ customTitle: "Old Saved Draft" });
    await useJobDraftStore.getState().saveDraftNow();

    // 1. Start an async restore for user-A that hangs on SecureStore
    let resolveStaleA!: (val: string | null) => void;
    getItemSpy.mockImplementationOnce(
      () => new Promise<string | null>((resolve) => { resolveStaleA = resolve; }),
    );
    const staleOpA = useJobDraftStore.getState().restoreSavedDraft("user-A");

    // 2. Switch A -> B -> A and make a new edit under A
    await useJobDraftStore.getState().setActiveUser("user-B");
    await useJobDraftStore.getState().setActiveUser("user-A");
    useJobDraftStore.getState().setCustomText({ customTitle: "Fresh Edit Under A" });

    // 3. Stale op from step 1 resolves late while user-A is active again
    resolveStaleA(storageMap.get("bulao_post_job_v2_draft_user-A") ?? null);
    expect(await staleOpA).toBe(false);
    expect(useJobDraftStore.getState().draft.customTitle).toBe("Fresh Edit Under A");
  });

  it("drops legacy unscoped jobsNotification data on migration, bounds storage growth, and notifies reactive subscribers", async () => {
    const migrate = (useJobsNotification as any).persist.getOptions().migrate;
    const migrated = migrate({
      seenApplicantCounts: { "legacy-job": 9 },
      workerAdjustments: { "legacy-job": 2 },
    }, 0);
    expect(migrated).toEqual({ byUser: {} });

    // Reactive subscriber fires when workerAdjustments changes (and activity.tsx subscribes to workerAdjustments)
    const listener = vi.fn();
    const unsub = useJobsNotification.subscribe((s) => s.workerAdjustments, listener);
    useJobsNotification.getState().setActiveUser("u1");
    useJobsNotification.getState().incrementWorkers("job-99");
    unsub();
    expect(useJobsNotification.getState().workerAdjustments["job-99"]).toBe(1);

    const activitySrc = readFileSync(resolve(__dirname, "../../mobile/app/activity.tsx"), "utf8");
    expect(activitySrc).toContain("useJobsNotification((s) => s.workerAdjustments)");
    expect(activitySrc).not.toContain("useJobsNotification((s) => s.getAdjustedWorkers)");

    // Bounded storage: >100 jobs capped at 100, >5 users capped at 5
    for (let i = 0; i < 110; i++) {
      useJobsNotification.getState().markJobSeen(`job-${i}`, 1);
    }
    expect(Object.keys(useJobsNotification.getState().seenApplicantCounts).length).toBe(100);

    for (let u = 1; u <= 7; u++) {
      useJobsNotification.getState().setActiveUser(`user-${u}`);
      useJobsNotification.getState().markJobSeen("j1", 1);
    }
    expect(Object.keys(useJobsNotification.getState().byUser).length).toBe(5);
  });
});
