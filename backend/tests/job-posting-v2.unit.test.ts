import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const memoryStore = vi.hoisted(() => new Map<string, string>());
vi.mock("../../mobile/src/store/secureStorage", () => ({
  secureStorage: {
    getItem: vi.fn(async (key: string) => memoryStore.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => {
      memoryStore.set(key, val);
    }),
    removeItem: vi.fn(async (key: string) => {
      memoryStore.delete(key);
    }),
  },
}));

const sessionAuth = vi.hoisted(() => ({
  requireAuth: vi.fn(async (c: any, next: () => Promise<void>) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json(
        {
          success: false,
          data: null,
          error: { code: "AUTH_REQUIRED", message: "Please sign in." },
        },
        401,
      );
    }
    const token = authHeader.slice(7).trim();
    c.set("userId", token === "worker-token" ? "user-2" : "user-1");
    await next();
  }),
  rateLimit: vi.fn(async () => undefined),
}));
vi.mock("../src/modules/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/modules/auth/session")>();
  return {
    ...actual,
    requireAuth: sessionAuth.requireAuth,
    rateLimit: sessionAuth.rateLimit,
  };
});

import {
  SUBCATEGORIES,
  createDefaultJobDraftV2,
  evaluateCondition,
  filterSchoolSubjectsForContext,
  formatCompensationLabel,
  generateCatalogueSqlSeed,
  getCatalogueDatabaseRecords,
  getSchoolAcademicCatalogueSnapshot,
  hasIncompatibleClassMix,
  hydrateJobDraftV2FromStorage,
  moderateJobFields,
  normalizeJobDraftV2,
  projectDraftV2ToLegacyColumns,
  projectJobV2ForViewer,
  pruneIncompatibleGroupFields,
  pruneSchoolGroupWithNotices,
  searchCatalogueSubcategories,
  switchJobDraftCategory,
  validateJobDraftV2,
  validateJobStage,
} from "@bulao/domain";
import worker from "../src/app";
import { diffJobRevisions } from "../src/modules/jobs/revisions";
import { resolveAuthoritativeCategoryAndRole } from "../src/modules/jobs/catalogue";
import { useJobDraftStore } from "../../mobile/src/features/post-job/store/useJobDraftStore";

const dummyCtx = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;

const validLocation = {
  area: "Madhapur",
  city: "Hyderabad",
  latitude: 17.4483,
  longitude: 78.3915,
};

function makeAuthMockDb(overrides?: {
  onQuery?: (sql: string, params: unknown[]) => unknown;
}) {
  const userTokenHash = "mock-token-hash";
  const prepare = vi.fn((sql: string) => {
    let bound: unknown[] = [];
    const stmt = {
      bind: vi.fn((...args: unknown[]) => {
        bound = args;
        return stmt;
      }),
      first: vi.fn(async () => {
        if (sql.includes("FROM sessions s")) {
          return {
            sessionId: "sess-1",
            userId: "user-1",
            phone: "9999999999",
            role: "user",
          };
        }
        if (sql.includes("FROM rate_limits")) {
          return { count: 0 };
        }
        if (overrides?.onQuery) {
          const custom = overrides.onQuery(sql, bound);
          if (custom !== undefined) return custom;
        }
        if (sql.includes("SELECT r.id FROM roles r")) {
          return { id: String(bound[0] || "school-tuition") };
        }
        return null;
      }),
      all: vi.fn(async () => ({ results: [], success: true })),
      raw: vi.fn(async () => []),
      run: vi.fn(async () => ({ success: true, meta: { changes: 1 } })),
    };
    return stmt;
  });
  return {
    prepare,
    batch: vi.fn(async () => []),
    userTokenHash,
  };
}

describe("Job Posting V2 — Domain Catalogue, Normalization, Moderation & Privacy", () => {
  it("keeps SQL migration 0039 synchronized with the domain catalogue seeds", () => {
    const migrationSql = readFileSync(
      resolve("migrations/0039_job_posting_v2.sql"),
      "utf8",
    );
    const { categories, roles } = getCatalogueDatabaseRecords();
    for (const c of categories) {
      expect(migrationSql).toContain(`'${c.id}'`);
    }
    for (const r of roles) {
      expect(migrationSql).toContain(`'${r.id}'`);
    }
  });

  it("prunes incompatible school stream/subjects cleanly while preserving compatible choices across categories", () => {
    const initial = createDefaultJobDraftV2({
      subcategoryId: "school-tuition",
      location: validLocation,
    });
    initial.requirementGroups = [
      {
        id: "group-1",
        studentCount: 1,
        classId: "class-11",
        boardId: "cbse",
        streamId: "mpc",
        topicIds: [],
        subjectIds: ["physics", "mathematics"],
      },
    ];
    initial.teachingMode = "hybrid";
    initial.demo = { ...initial.demo, feeMode: "paid", feePaise: 25000 };

    // Downgrading Class 11 -> Class 8 removes Senior Secondary stream & filters subjects safely
    const downgraded = pruneIncompatibleGroupFields(
      "school-tuition",
      { ...initial.requirementGroups[0]!, classId: "class-8" },
      0,
    );
    expect(downgraded.streamId).toBeUndefined();
    expect(downgraded.subjectIds).toEqual(["physics", "mathematics"]);

    // Switching category preserves location, teachingMode, schedule, compensation, and demo while clearing incompatible student subjects
    const switched = switchJobDraftCategory(initial, "computer-it-courses");
    expect(switched.categoryId).toBe("education-training");
    expect(switched.location.area).toBe("Madhapur");
    expect(switched.teachingMode).toBe("hybrid");
    expect(switched.demo.feePaise).toBe(25000);
    expect(switched.requirementGroups[0]?.classId).toBeUndefined();
    expect(switched.requirementGroups[0]?.subjectIds).toEqual([]);
  });

  it("evaluates restricted conditions without dynamic eval", () => {
    expect(
      evaluateCondition(
        {
          kind: "all",
          conditions: [
            { kind: "equals", field: "boardId", value: "state-board" },
            { kind: "not_empty", field: "subjects" },
          ],
        },
        { boardId: "state-board", subjects: ["mathematics"] },
      ),
    ).toBe(true);

    expect(
      evaluateCondition(
        { kind: "in", field: "classId", values: ["class-11", "class-12"] },
        { classId: "class-9" },
      ),
    ).toBe(false);
  });

  it("moderates Unicode/Hindi/Telugu/English slurs & scams while avoiding academic Scunthorpe false positives", () => {
    // Academic text must pass cleanly
    const academic = moderateJobFields({
      notes: "Class 12 Biology chapter on sexual reproduction in flowering plants, plus History & Chemistry",
      title: "Classical Vocal Music & CBSE Physics",
    });
    expect(academic.status).toBe("approved");

    // Soft review signal (phone number / link) -> requires_review
    const phoneShare = moderateJobFields({
      notes: "Call me on 9876543210 or visit https://example.com",
    });
    expect(phoneShare.status).toBe("requires_review");
    expect(phoneShare.reasons).toContain("MOD_PHONE_NUMBER");
    expect(phoneShare.reasons).toContain("MOD_EXTERNAL_URL");

    // Explicit abuse with zero-width obfuscation -> rejected
    const obfuscatedAbuse = moderateJobFields({
      notes: "f\u200Bu\u200Bck this scam registration fee first",
    });
    expect(obfuscatedAbuse.status).toBe("rejected");

    // Hindi & Telugu explicit abuse -> rejected
    expect(moderateJobFields({ notes: "मादरचोद" }).status).toBe("rejected");
    expect(moderateJobFields({ notes: "దెంగు" }).status).toBe("rejected");
  });

  it("masks exact address and exact coordinates for non-accepted public viewers", () => {
    const draft = createDefaultJobDraftV2({
      subcategoryId: "school-tuition",
      location: {
        ...validLocation,
        address: "Flat 402, Green Valley Apts",
        landmark: "Near Shilparamam",
      },
    });
    draft.requirementGroups[0]!.classId = "class-9";
    draft.requirementGroups[0]!.subjectIds = ["mathematics"];

    const publicView = projectJobV2ForViewer(draft, {
      isOwner: false,
      isAcceptedWorker: false,
    });
    expect(publicView.location.latitude).toBeNull();
    expect(publicView.location.longitude).toBeNull();
    expect(publicView.location.address).toBe("");
    expect(publicView.location.mapLatitude).toBe(17.4);
    expect(publicView.location.mapLongitude).toBe(78.4);
    expect(publicView.location.locationExactHidden).toBe(true);

    const acceptedView = projectJobV2ForViewer(draft, {
      isOwner: false,
      isAcceptedWorker: true,
    });
    expect(acceptedView.location.latitude).toBe(17.4483);
    expect(acceptedView.location.longitude).toBe(78.3915);
    expect(acceptedView.location.address).toBe("Flat 402, Green Valley Apts");
  });

  it("hydrates legacy V1 discuss/demo rows safely without inventing missing subjects or fake ₹1 pay", () => {
    const hydrated = hydrateJobDraftV2FromStorage({
      schema_version: 1,
      category_id: "tuition",
      role_id: "home-tutor",
      title: "10th Maths Tutor",
      details: "Need tutor for Class 10",
      pay_paise: 100,
      pay_unit: "month",
      form_data: { payType: "discuss", studentClass: "class-10", demoRequired: true },
      latitude: 17.4,
      longitude: 78.4,
      area: "Kukatpally",
    });
    expect(hydrated.subcategoryId).toBe("school-tuition");
    expect(hydrated.compensation.type).toBe("negotiable");
    expect(formatCompensationLabel(hydrated.compensation, "en")).toBe("Negotiable");
    expect(hydrated.demo.offered).toBe(true);
    expect(hydrated.requirementGroups[0]?.subjectIds).toEqual([]);
    expect(hydrated.isLegacyV1).toBe(true);

    const legacyCols = projectDraftV2ToLegacyColumns(normalizeJobDraftV2(hydrated));
    expect(legacyCols.payPaise).toBe(0);
    expect(legacyCols.workers).toBe(1);
  });

  it("computes material vs non-material revision diffs accurately", () => {
    const base = createDefaultJobDraftV2({
      subcategoryId: "school-tuition",
      location: validLocation,
    });
    const noteOnly = { ...base, additionalNotes: "Bring own pen" };
    expect(diffJobRevisions(base, noteOnly).isMaterial).toBe(false);

    const feeChanged = {
      ...base,
      compensation: {
        type: "fixed" as const,
        amountPaise: 600000,
        unit: "per_month" as const,
        allocation: "total" as const,
        payoutFrequency: "monthly" as const,
      },
    };
    const diff = diffJobRevisions(base, feeChanged);
    expect(diff.isMaterial).toBe(true);
    expect(diff.changedSections).toContain("compensation");
  });

  it("enforces online vs in-person location validation and demo fee invariants", () => {
    const onlineDraft = createDefaultJobDraftV2({
      subcategoryId: "computer-it-courses",
      location: { area: "Hyderabad", city: "Hyderabad", latitude: 0, longitude: 0 },
    });
    onlineDraft.teachingMode = "online";
    onlineDraft.requirementGroups[0]!.topicIds = ["python-programming"];
    expect(validateJobDraftV2(onlineDraft).valid).toBe(true);

    const homeDraft = createDefaultJobDraftV2({
      subcategoryId: "computer-it-courses",
      location: { area: "Hyderabad", city: "Hyderabad", latitude: 0, longitude: 0 },
    });
    homeDraft.teachingMode = "home_visit";
    homeDraft.requirementGroups[0]!.topicIds = ["python-programming"];
    const homeValidation = validateJobDraftV2(homeDraft);
    expect(homeValidation.valid).toBe(false);
    expect(homeValidation.issues.some((i) => i.code === "LOCATION_COORDS_REQUIRED")).toBe(true);
  });
});

describe("Job Posting V2 — Mobile Draft Isolation Store", () => {
  it("isolates drafts per authenticated user and preserves submissionKey across offline retry", async () => {
    const store = useJobDraftStore.getState();
    await store.setActiveUser("user-a");
    store.setSubcategory("college-tuition");
    store.updateGroup(0, { courseId: "btech-be", subjectIds: ["data-structures-algo"] });
    const userAKey = useJobDraftStore.getState().submissionKey;
    expect(useJobDraftStore.getState().draft.subcategoryId).toBe("college-tuition");

    // Simulate offline failure leaving retry state & key intact
    store.setOfflinePendingRetry(true);
    expect(useJobDraftStore.getState().submissionKey).toBe(userAKey);

    // Switching user wipes active in-memory draft cleanly
    await store.setActiveUser("user-b");
    expect(useJobDraftStore.getState().selectedSubcategoryId).toBeNull();
    expect(useJobDraftStore.getState().draft.subcategoryId).toBe("school-tuition");
    expect(useJobDraftStore.getState().submissionKey).not.toBe(userAKey);

    // Stage 1 requires explicit category selection and preserves saved selection across drafts
    expect(store.validateStage(1).some((i) => i.code === "INVALID_CATEGORY")).toBe(true);
    store.setSubcategory("other-role");
    expect(useJobDraftStore.getState().selectedSubcategoryId).toBe("other-role");
    expect(useJobDraftStore.getState().draft.categoryId).toBe("other");
    expect(useJobDraftStore.getState().stage).toBe(1);
    expect(store.validateStage(1)).toEqual([]);
    await store.saveDraftNow();

    // Logout clears state
    await store.setActiveUser(null);
    expect(useJobDraftStore.getState().activeUserId).toBeNull();
    expect(useJobDraftStore.getState().selectedSubcategoryId).toBeNull();

    // Restoring user-b restores Stage 1 selection
    await store.setActiveUser("user-b");
    expect(useJobDraftStore.getState().selectedSubcategoryId).toBe("other-role");
  });

  it("supports Stage 1 multilingual local search, multi-category matches, and idempotent catalogue seeds", () => {
    for (const sub of SUBCATEGORIES) {
      expect(sub.isActive).toBe(true);
      expect(sub.requirementSchemaId.length).toBeGreaterThan(3);
      expect(sub.name.en.length).toBeGreaterThan(0);
      expect(sub.name.te.length).toBeGreaterThan(0);
      expect(sub.name.hi.length).toBeGreaterThan(0);
    }

    expect(searchCatalogueSubcategories("Maths", "en").map((r) => r.subcategory.id)).toContain("school-tuition");
    expect(searchCatalogueSubcategories("CBSE", "en").map((r) => r.subcategory.id)).toContain("school-tuition");
    expect(searchCatalogueSubcategories("DSA", "en").map((r) => r.subcategory.id)).toContain("college-tuition");
    expect(searchCatalogueSubcategories("GATE", "en").map((r) => r.subcategory.id)).toContain("competitive-exams");
    expect(searchCatalogueSubcategories("Python", "en").map((r) => r.subcategory.id)).toContain("computer-it-courses");

    // Multi-match term surfaces all relevant categories rather than forcing one
    const tallyMatches = searchCatalogueSubcategories("Tally", "en").map((r) => r.subcategory.id);
    expect(tallyMatches).toContain("vocational-skills");
    expect(tallyMatches).toContain("computer-it-courses");

    expect(searchCatalogueSubcategories("Spoken English", "en").map((r) => r.subcategory.id)).toContain("languages-creative");
    expect(searchCatalogueSubcategories("సంగీతం", "te").map((r) => r.subcategory.id)).toContain("languages-creative");
    expect(searchCatalogueSubcategories("स्कूल", "hi").map((r) => r.subcategory.id)).toContain("school-tuition");

    const seedSql = generateCatalogueSqlSeed();
    expect(seedSql).toContain("ON CONFLICT(id) DO UPDATE");
    expect(seedSql).toContain("'other-role'");

    const screenSrc = readFileSync(
      resolve("../mobile/src/features/post-job/screens/CategoryScreen.tsx"),
      "utf8",
    );
    expect(screenSrc).not.toContain("const handleSelect = (item: SubcategoryDefinition) => {\n    setSubcategory(item.id);\n    onNext()");
    expect(screenSrc).not.toContain("fetch(");
  });

  it("validates Stage 2 School Tuition requirements, streams, boards, all-subjects exclusivity, and multi-group pruning", async () => {
    const snap = getSchoolAcademicCatalogueSnapshot();
    expect(snap.classes).toHaveLength(15);
    expect(snap.boards.map((b) => b.id)).toContain("not-sure");
    expect(snap.boards.map((b) => b.id)).toContain("isc");
    expect(snap.boards.map((b) => b.id)).toContain("other");

    // New school-tuition draft starts with NO class selected
    const store = useJobDraftStore.getState();
    await store.setActiveUser("school-user-1");
    store.initClean({ language: "en" });
    store.setSubcategory("school-tuition");
    expect(useJobDraftStore.getState().draft.requirementGroups[0]?.classIds).toEqual([]);
    expect(store.validateStage(2).some((i) => i.code === "SCHOOL_CLASS_REQUIRED")).toBe(true);

    // Selecting Class 11 & 12 requires stream selection
    store.updateGroup(0, { classIds: ["class-11", "class-12"], classId: "class-11" });
    expect(store.validateStage(2).some((i) => i.code === "SCHOOL_STREAM_REQUIRED")).toBe(true);

    // Selecting BiPC filters subjects and accepts valid All subjects / individual subjects mutually exclusively
    store.updateGroup(0, { streamId: "bipc", boardId: "state-board", allSubjects: true, subjectIds: ["physics"] });
    const g0AfterAll = useJobDraftStore.getState().draft.requirementGroups[0]!;
    expect(g0AfterAll.allSubjects).toBe(true);
    expect(g0AfterAll.subjectIds).toEqual([]);
    expect(store.validateStage(2)).toEqual([]);

    // Switching from Class 11/12 (MPC) to Class 4 removes incompatible stream & senior subjects with clear notice
    store.updateGroup(0, { streamId: "mpc", allSubjects: false, subjectIds: ["physics", "mathematics"] });
    const { group: downgraded, notices } = pruneSchoolGroupWithNotices(
      useJobDraftStore.getState().draft.requirementGroups[0]!,
      { classIds: ["class-4"], classId: "class-4" },
      0,
      "en",
    );
    expect(downgraded.streamId).toBeUndefined();
    expect(downgraded.subjectIds).toEqual(["mathematics"]);
    expect(notices.length).toBeGreaterThanOrEqual(1);

    // Custom "Other" board requires name & moderation
    store.updateGroup(0, { boardId: "other", customBoardName: "" });
    expect(store.validateStage(2).some((i) => i.code === "SCHOOL_CUSTOM_BOARD_REQUIRED")).toBe(true);

    // Incompatible class mix helper detects Nursery + Class 11 in same group
    expect(hasIncompatibleClassMix(["nursery", "class-11"])).toBe(true);
    expect(hasIncompatibleClassMix(["class-11", "class-12"])).toBe(false);

    // Multiple student groups + draft save & restore preserve academic selections
    store.updateGroup(0, {
      classIds: ["class-4"],
      boardId: "cbse",
      allSubjects: false,
      subjectIds: ["mathematics", "english"],
    });
    store.addGroup();
    store.updateGroup(1, {
      studentCount: 2,
      classIds: ["class-11"],
      streamId: "mpc",
      boardId: "not-sure",
      subjectIds: ["mathematics", "physics"],
    });
    expect(validateJobStage(useJobDraftStore.getState().draft, 2, "en")).toEqual([]);
    await store.saveDraftNow();
    await store.setActiveUser(null);
    await store.setActiveUser("school-user-1");
    expect(useJobDraftStore.getState().draft.requirementGroups).toHaveLength(2);
    expect(useJobDraftStore.getState().draft.requirementGroups[1]?.streamId).toBe("mpc");

    // Senior BiPC subject context includes botany & zoology
    const bipcSubjects = filterSchoolSubjectsForContext(["class-11"], "bipc").map((s) => s.id);
    expect(bipcSubjects).toContain("botany");
    expect(bipcSubjects).toContain("zoology");
  });
});

describe("Job Posting V2 — Backend Routes, Catalogue, Moderation & Idempotency", () => {
  it("serves authoritative catalogue with ETag and 304 support", async () => {
    const mock = makeAuthMockDb();
    const env = { DB: mock as unknown as D1Database } as any;
    const res1 = await worker.fetch(
      new Request("https://example.test/api/v1/jobs/catalogue"),
      env,
      dummyCtx,
    );
    expect(res1.status).toBe(200);
    const etag = res1.headers.get("ETag");
    expect(etag).toBeTruthy();

    const body = (await res1.json()) as any;
    expect(body.data.catalogue.subcategories).toHaveLength(SUBCATEGORIES.length);

    const res304 = await worker.fetch(
      new Request("https://example.test/api/v1/jobs/catalogue", {
        headers: { "If-None-Match": etag! },
      }),
      env,
      dummyCtx,
    );
    expect(res304.status).toBe(304);
  });

  it("rejects arbitrary fabricated categories instead of inserting them into DB", () => {
    expect(() =>
      resolveAuthoritativeCategoryAndRole("hacked-cat", "hacked-role"),
    ).toThrow(/INVALID_CATEGORY_OR_ROLE|not in the active catalogue/i);
  });

  it("blocks abusive content with 422 and flags phone-sharing posts as PENDING_REVIEW", async () => {
    const abusiveDraft = createDefaultJobDraftV2({
      subcategoryId: "school-tuition",
      location: validLocation,
    });
    abusiveDraft.requirementGroups[0]!.classId = "class-10";
    abusiveDraft.requirementGroups[0]!.subjectIds = ["mathematics"];
    abusiveDraft.additionalNotes = "registration fee first scam trick";

    const mock = makeAuthMockDb();
    const env = { DB: mock as unknown as D1Database, AUTH_HASH_KEY: "test" } as any;

    const rejRes = await worker.fetch(
      new Request("https://example.test/api/v1/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer owner-token",
        },
        body: JSON.stringify({ ...abusiveDraft, submissionKey: "key-12345678" }),
      }),
      env,
      dummyCtx,
    );
    expect(rejRes.status).toBe(422);

    const contactDraft = createDefaultJobDraftV2({
      subcategoryId: "school-tuition",
      location: validLocation,
    });
    contactDraft.requirementGroups[0]!.classId = "class-10";
    contactDraft.requirementGroups[0]!.boardId = "state-board";
    contactDraft.requirementGroups[0]!.subjectIds = ["mathematics"];
    contactDraft.additionalNotes = "Ping me on 9876543210";

    const revRes = await worker.fetch(
      new Request("https://example.test/api/v1/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer owner-token",
        },
        body: JSON.stringify({ ...contactDraft, submissionKey: "key-review-1234" }),
      }),
      env,
      dummyCtx,
    );
    expect(revRes.status).toBe(200);
    const revBody = (await revRes.json()) as any;
    expect(revBody.data.status).toBe("PENDING_REVIEW");
    expect(revBody.data.moderationStatus).toBe("requires_review");
  });

  it("returns 409 IDEMPOTENCY_CONFLICT when the same submissionKey is reused with a different payload", async () => {
    const draft = createDefaultJobDraftV2({
      subcategoryId: "school-tuition",
      location: validLocation,
    });
    draft.requirementGroups[0]!.classId = "class-9";
    draft.requirementGroups[0]!.boardId = "state-board";
    draft.requirementGroups[0]!.subjectIds = ["science"];

    const mock = makeAuthMockDb({
      onQuery: (sql) => {
        if (sql.includes("FROM job_idempotency")) {
          return {
            payloadHash: "different-sha256-hash",
            jobId: "existing-job-1",
            responseJson: JSON.stringify({ id: "existing-job-1" }),
            statusCode: 201,
            expiresAt: Math.floor(Date.now() / 1000) + 3600,
          };
        }
        return undefined;
      },
    });
    const env = { DB: mock as unknown as D1Database } as any;

    const res = await worker.fetch(
      new Request("https://example.test/api/v1/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer owner-token",
        },
        body: JSON.stringify({ ...draft, submissionKey: "reused-key-999" }),
      }),
      env,
      dummyCtx,
    );
    expect(res.status).toBe(409);
  });

  it("blocks applying to PENDING_REVIEW jobs cleanly", async () => {
    const mock = makeAuthMockDb({
      onQuery: (sql) => {
        if (sql.includes("FROM jobs")) {
          return {
            id: "job-pending-rev",
            ownerId: "user-1",
            categoryId: "tuition",
            roleId: "school-tuition",
            area: "Madhapur",
            latitude: 17.44,
            longitude: 78.39,
            startsAt: Math.floor(Date.now() / 1000) + 86400,
            workers: 1,
            payPaise: 300000,
            payUnit: "month",
            duration: "monthly",
            status: "PENDING_REVIEW",
            moderationStatus: "requires_review",
          };
        }
        return undefined;
      },
    });
    const env = { DB: mock as unknown as D1Database } as any;

    const res = await worker.fetch(
      new Request("https://example.test/api/v1/jobs/job-pending-rev/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer worker-token",
        },
        body: JSON.stringify({}),
      }),
      env,
      dummyCtx,
    );
    expect(res.status).toBe(409);
  });
});
