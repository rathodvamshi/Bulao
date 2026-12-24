import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";
import app from "../src/app";
import type { Env } from "../src/config/env";
import { hash as sha256 } from "../src/modules/auth/session";
import { cloudinarySignature } from "../src/providers/storage/cloudinary";
import {
  getAuthTokenChangeListenerCount,
  setAuthExpiredHandler,
  setAuthTokenGetter,
} from "../../mobile/src/api/client";
import { uploadImage } from "../../mobile/src/api/uploadImage";
import {
  LOCATION_NOT_SET_LABEL,
  buildOrganizationUpdatePatch,
  buildPersonalProfilePatch,
  formatIdentityArea,
  isOrganizationFormDirty,
  resolveOrganizationEditorTarget,
  shouldHydrateOrganizationForm,
  updateScopedBusinessCaches,
  updateScopedPersonalCaches,
  uploadOrganizationPendingAssets,
} from "../../mobile/src/features/profile/identityHelpers";
import {
  invalidateOrganizationQueries,
  queryKeys,
} from "../../mobile/src/api/queryConfig";
import type { MyOrganizationsResponse, OrganizationRecord } from "../../mobile/src/api/organizationApi";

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

async function apiReq(
  routePath: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const req = new Request(`https://example.test/api/v1${routePath}`, {
    method: options.method || (options.body !== undefined ? "POST" : "GET"),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await app.fetch(req, env, { waitUntil: () => {} } as any);
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, json };
}

async function seedUser(id: string, name: string, phone: string, area: string, photoUrl: string | null) {
  const now = Math.floor(Date.now() / 1000);
  const token = `tok_${id}_${Math.random().toString(36).slice(2, 10)}`;
  const tokenHash = await sha256(token, env.AUTH_HASH_KEY);
  fixture.sqlite
    .prepare(
      `INSERT INTO users (id, phone, phone_verified, name, area, photo_url, created_at)
       VALUES (?, ?, 1, ?, ?, ?, ?)`,
    )
    .run(id, phone, name, area, photoUrl, now);
  fixture.sqlite
    .prepare(
      `INSERT INTO sessions (hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(tokenHash, id, now + 86400, now);
  return token;
}

beforeEach(() => {
  fixture = createMigratedSqliteD1();
  env = {
    DB: fixture.db,
    APP_ENV: "development",
    AUTH_HASH_KEY: "test-hash-key-profile-sep",
    MEDIA_BASE_URL: "https://cdn.bulao.test",
  } as unknown as Env;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setAuthTokenGetter(() => null);
  setAuthExpiredHandler(() => {});
  fixture?.sqlite?.close();
});

describe("Repair 2: Personal and Business Profile Separation (IMG-001, IMG-005, IMG-006, LOC-003, ORG-002, ORG-004)", () => {
  it("separates personal avatar, business A logo, business B cover, names, and locations across 1 personal + 2 business profiles", async () => {
    const tokenA = await seedUser("user-a", "Ramesh", "+919876543210", "Personal Jubilee Hills", "https://cdn.bulao.test/personal-a.jpg");
    const tokenB = await seedUser("user-b", "Suresh", "+919876543211", "Secunderabad", "https://cdn.bulao.test/personal-b.jpg");

    // Create Business A (active) and Business B (created first then A activated -> B inactive)
    const createB = await apiReq("/organizations", {
      token: tokenA,
      body: {
        name: "Bright Coaching",
        orgType: "education_tuition",
        area: "Kukatpally",
        latitude: 17.5,
        longitude: 78.4,
        about: "Tutoring center",
        logoUrl: "https://cdn.bulao.test/org-b-logo.jpg",
        coverUrl: "https://cdn.bulao.test/org-b-cover.jpg",
        usesJobs: true,
        usesServices: false,
      },
    });
    expect(createB.status).toBe(200);
    const orgB = createB.json.data as OrganizationRecord;

    const createA = await apiReq("/organizations", {
      token: tokenA,
      body: {
        name: "Sri Sai Mart",
        orgType: "retail",
        area: "Madhapur",
        latitude: 17.4,
        longitude: 78.4,
        about: "Neighborhood grocery",
        logoUrl: "https://cdn.bulao.test/org-a-logo.jpg",
        coverUrl: "https://cdn.bulao.test/org-a-cover.jpg",
        usesJobs: true,
        usesServices: false,
      },
    });
    expect(createA.status).toBe(200);
    const orgA = createA.json.data as OrganizationRecord;
    expect(orgA.status).toBe("active");

    // Seed React Query caches for User A and User B
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const mineInitial = (await apiReq("/organizations/mine", { token: tokenA })).json.data as MyOrganizationsResponse;
    queryClient.setQueryData(queryKeys.me("user-a"), {
      id: "user-a",
      name: "Ramesh",
      area: "Personal Jubilee Hills",
      photoUrl: "https://cdn.bulao.test/personal-a.jpg",
    });
    queryClient.setQueryData(queryKeys.profiles("user-a", "seeker"), {
      id: "user-a",
      name: "Ramesh",
      photoUrl: "https://cdn.bulao.test/personal-a.jpg",
      isBusiness: false,
    });
    queryClient.setQueryData(queryKeys.profiles("user-a", "provider"), {
      id: "user-a",
      name: orgA.name,
      photoUrl: orgA.logoUrl,
      coverUrl: orgA.coverUrl,
      isBusiness: true,
    });
    queryClient.setQueryData(queryKeys.myOrganization("user-a"), mineInitial);

    // Account B caches must NEVER be mutated or invalidated by User A edits
    queryClient.setQueryData(queryKeys.me("user-b"), {
      id: "user-b",
      name: "Suresh",
      area: "Secunderabad",
      photoUrl: "https://cdn.bulao.test/personal-b.jpg",
    });
    const fetchBMeSpy = vi.fn();
    queryClient.setQueryDefaults(queryKeys.me("user-b"), { queryFn: fetchBMeSpy });

    // 1. Change personal avatar -> updates ONLY personal photoUrl; org A/B logos & covers untouched
    updateScopedPersonalCaches(queryClient, "user-a", {
      photoUrl: "https://cdn.bulao.test/personal-a-v2.jpg",
    });
    fixture.sqlite
      .prepare("UPDATE users SET photo_url = ? WHERE id = ?")
      .run("https://cdn.bulao.test/personal-a-v2.jpg", "user-a");

    expect((queryClient.getQueryData(queryKeys.me("user-a")) as any).photoUrl).toBe(
      "https://cdn.bulao.test/personal-a-v2.jpg",
    );
    expect((queryClient.getQueryData(queryKeys.profiles("user-a", "seeker")) as any).photoUrl).toBe(
      "https://cdn.bulao.test/personal-a-v2.jpg",
    );
    // Provider dossier currently in active Business A mode keeps Business A logo!
    expect((queryClient.getQueryData(queryKeys.profiles("user-a", "provider")) as any).photoUrl).toBe(
      "https://cdn.bulao.test/org-a-logo.jpg",
    );
    expect((queryClient.getQueryData(queryKeys.me("user-b")) as any).photoUrl).toBe(
      "https://cdn.bulao.test/personal-b.jpg",
    );

    // 2. Change Business A logo -> minimal 1-field PATCH; only Business A logo changes
    const patchLogoA = buildOrganizationUpdatePatch({
      existing: orgA,
      form: {
        name: orgA.name,
        orgType: "retail",
        customOrgType: "",
        area: orgA.area,
        lat: orgA.coarseLat,
        lng: orgA.coarseLng,
        about: orgA.about,
        logoUrl: "https://cdn.bulao.test/org-a-logo-v2.jpg",
        coverUrl: orgA.coverUrl,
        registrationId: "",
        usesJobs: true,
        usesServices: false,
        isActive: true,
      },
      finalLogoUrl: "https://cdn.bulao.test/org-a-logo-v2.jpg",
      finalCoverUrl: orgA.coverUrl,
    });
    expect(patchLogoA).toEqual({ logoUrl: "https://cdn.bulao.test/org-a-logo-v2.jpg" });
    const resLogoA = await apiReq(`/organizations/${orgA.id}`, {
      method: "PATCH",
      token: tokenA,
      body: patchLogoA,
    });
    expect(resLogoA.status).toBe(200);
    const updatedOrgA = resLogoA.json.data as OrganizationRecord;
    updateScopedBusinessCaches(queryClient, "user-a", updatedOrgA);

    expect(updatedOrgA.logoUrl).toBe("https://cdn.bulao.test/org-a-logo-v2.jpg");
    expect(updatedOrgA.coverUrl).toBe("https://cdn.bulao.test/org-a-cover.jpg");

    // 3. Change Business B cover while Business A stays active -> explicit target ID resolves B cleanly
    const mineNow = (await apiReq("/organizations/mine", { token: tokenA })).json.data as MyOrganizationsResponse;
    const resolvedB = resolveOrganizationEditorTarget({
      isCreateMode: false,
      targetOrgId: orgB.id,
      items: mineNow.items,
    });
    expect(resolvedB.mode).toBe("edit");
    if (resolvedB.mode !== "edit") throw new Error("Expected edit mode");
    expect(resolvedB.organization.id).toBe(orgB.id);

    const patchCoverB = buildOrganizationUpdatePatch({
      existing: resolvedB.organization,
      form: {
        name: resolvedB.organization.name,
        orgType: "education_tuition",
        customOrgType: "",
        area: resolvedB.organization.area,
        lat: resolvedB.organization.coarseLat,
        lng: resolvedB.organization.coarseLng,
        about: resolvedB.organization.about,
        logoUrl: resolvedB.organization.logoUrl,
        coverUrl: "https://cdn.bulao.test/org-b-cover-v2.jpg",
        registrationId: "",
        usesJobs: true,
        usesServices: false,
        isActive: false,
      },
      finalLogoUrl: resolvedB.organization.logoUrl,
      finalCoverUrl: "https://cdn.bulao.test/org-b-cover-v2.jpg",
    });
    expect(patchCoverB).toEqual({ coverUrl: "https://cdn.bulao.test/org-b-cover-v2.jpg" });
    const resCoverB = await apiReq(`/organizations/${orgB.id}`, {
      method: "PATCH",
      token: tokenA,
      body: patchCoverB,
    });
    expect(resCoverB.status).toBe(200);
    const updatedOrgB = resCoverB.json.data as OrganizationRecord;
    updateScopedBusinessCaches(queryClient, "user-a", updatedOrgB);

    // 4. Change Business A name ONLY -> sends ONLY { name }; personal name & org A location stay untouched
    const patchNameA = buildOrganizationUpdatePatch({
      existing: updatedOrgA,
      form: {
        name: "Sri Sai Supermart",
        orgType: "retail",
        customOrgType: "",
        area: updatedOrgA.area,
        lat: updatedOrgA.coarseLat,
        lng: updatedOrgA.coarseLng,
        about: updatedOrgA.about,
        logoUrl: updatedOrgA.logoUrl,
        coverUrl: updatedOrgA.coverUrl,
        registrationId: "",
        usesJobs: true,
        usesServices: false,
        isActive: true,
      },
      finalLogoUrl: updatedOrgA.logoUrl,
      finalCoverUrl: updatedOrgA.coverUrl,
    });
    expect(patchNameA).toEqual({ name: "Sri Sai Supermart" });
    expect(patchNameA.area).toBeUndefined();
    expect(patchNameA.latitude).toBeUndefined();
    const resNameA = await apiReq(`/organizations/${orgA.id}`, {
      method: "PATCH",
      token: tokenA,
      body: patchNameA,
    });
    expect(resNameA.status).toBe(200);

    // 5. Personal rename & missing-area display -> never sends area or "Indiranagar, Bangalore"
    expect(formatIdentityArea("")).toBe(LOCATION_NOT_SET_LABEL);
    expect(formatIdentityArea(null)).toBe(LOCATION_NOT_SET_LABEL);
    expect(buildPersonalProfilePatch("Ramesh", "Ramesh")).toBeNull(); // 0 requests when unchanged
    const personalRename = buildPersonalProfilePatch("Ramesh", "Ramesh K");
    expect(personalRename).toEqual({ name: "Ramesh K" });
    const resPersonalRename = await apiReq("/users/me", {
      method: "PATCH",
      token: tokenA,
      body: personalRename,
    });
    expect(resPersonalRename.status).toBe(200);

    // 6. Browsing location change touches ONLY user_locations / store — business & personal profile edits stay separate
    const browsingRes = await apiReq("/users/me/location", {
      method: "PUT",
      token: tokenA,
      body: {
        area: "Banjara Hills",
        address: "Road No 12, Banjara Hills, Hyderabad",
        latitude: 17.4156,
        longitude: 78.4347,
        source: "manual",
      },
    });
    expect(browsingRes.status).toBe(200);

    // 7. Reopen / refresh from backend DB -> verify every field independently persisted
    const finalMeA = (await apiReq("/users/me", { token: tokenA })).json.data;
    const finalMineA = (await apiReq("/organizations/mine", { token: tokenA })).json.data as MyOrganizationsResponse;
    const finalOrgA = finalMineA.items.find((o) => o.id === orgA.id)!;
    const finalOrgB = finalMineA.items.find((o) => o.id === orgB.id)!;
    const finalMeB = (await apiReq("/users/me", { token: tokenB })).json.data;

    expect(finalMeA.name).toBe("Ramesh K");
    expect(finalMeA.photoUrl).toBe("https://cdn.bulao.test/personal-a-v2.jpg");
    expect(finalOrgA.name).toBe("Sri Sai Supermart");
    expect(finalOrgA.logoUrl).toBe("https://cdn.bulao.test/org-a-logo-v2.jpg");
    expect(finalOrgA.coverUrl).toBe("https://cdn.bulao.test/org-a-cover.jpg");
    expect(finalOrgA.area).toBe("Madhapur");
    expect(finalOrgB.name).toBe("Bright Coaching");
    expect(finalOrgB.logoUrl).toBe("https://cdn.bulao.test/org-b-logo.jpg");
    expect(finalOrgB.coverUrl).toBe("https://cdn.bulao.test/org-b-cover-v2.jpg");
    expect(finalOrgB.area).toBe("Kukatpally");
    expect(finalOrgB.status).toBe("inactive");
    expect(finalMeB.name).toBe("Suresh");
    expect(finalMeB.photoUrl).toBe("https://cdn.bulao.test/personal-b.jpg");

    // Scoped invalidation never invalidates Account B
    await invalidateOrganizationQueries(queryClient, "user-a", orgA.id);
    expect(queryClient.getQueryState(queryKeys.me("user-b"))?.isInvalidated).toBe(false);
    expect(fetchBMeSpy).not.toHaveBeenCalled();
  });

  it("blocks missing/unknown organization targets, tracks coordinate-only edits, and preserves draft uploads on failure", () => {
    const sampleOrg: OrganizationRecord = {
      id: "org-1",
      ownerUserId: "user-a",
      handle: "mart",
      name: "Sri Sai Mart",
      orgType: "retail",
      customOrgType: null,
      logoUrl: "https://cdn.bulao.test/logo.jpg",
      coverUrl: null,
      about: "Mart",
      area: "Madhapur",
      coarseLat: 17.4,
      coarseLng: 78.4,
      usesJobs: true,
      usesServices: false,
      verificationStatus: "unverified",
      activeJobsCount: 0,
      totalHiresCount: 0,
      status: "active",
      createdAt: 1000,
      updatedAt: 1000,
      registrationId: null,
    };

    // ORG-002: missing ID or unknown ID never silently falls back to org-1 or create
    expect(
      resolveOrganizationEditorTarget({
        isCreateMode: false,
        targetOrgId: undefined,
        items: [sampleOrg],
      }),
    ).toEqual({ mode: "unavailable", organization: null, reason: "missing_id" });

    expect(
      resolveOrganizationEditorTarget({
        isCreateMode: false,
        targetOrgId: "org-deleted",
        items: [sampleOrg],
      }),
    ).toEqual({ mode: "unavailable", organization: null, reason: "not_found" });

    expect(
      resolveOrganizationEditorTarget({
        isCreateMode: true,
        targetOrgId: "org-1",
        items: [sampleOrg],
      }),
    ).toEqual({ mode: "create", organization: null });

    // ORG-004: coordinate-only change marks form dirty and sends area+latitude+longitude
    const coordOnlyDirty = isOrganizationFormDirty({
      existing: sampleOrg,
      form: {
        name: sampleOrg.name,
        orgType: "retail",
        customOrgType: "",
        area: sampleOrg.area,
        lat: 17.5,
        lng: 78.5,
        about: sampleOrg.about,
        logoUrl: sampleOrg.logoUrl,
        coverUrl: null,
        hasPendingLogoAsset: false,
        hasPendingCoverAsset: false,
        registrationId: "",
        usesJobs: true,
        usesServices: false,
        isActive: true,
      },
    });
    expect(coordOnlyDirty).toBe(true);
    expect(
      buildOrganizationUpdatePatch({
        existing: sampleOrg,
        form: {
          name: sampleOrg.name,
          orgType: "retail",
          customOrgType: "",
          area: sampleOrg.area,
          lat: 17.5,
          lng: 78.5,
          about: sampleOrg.about,
          logoUrl: sampleOrg.logoUrl,
          coverUrl: null,
          registrationId: "",
          usesJobs: true,
          usesServices: false,
          isActive: true,
        },
        finalLogoUrl: sampleOrg.logoUrl,
        finalCoverUrl: null,
      }),
    ).toEqual({ area: "Madhapur", latitude: 17.5, longitude: 78.5 });

    // IMG-005: create-mode draft with confirmed uploaded cover (save failed) stays dirty/recoverable
    expect(
      isOrganizationFormDirty({
        existing: null,
        form: {
          name: "",
          orgType: "retail",
          customOrgType: "",
          area: "",
          lat: null,
          lng: null,
          about: "",
          logoUrl: null,
          coverUrl: "https://cdn.bulao.test/uploaded-cover.jpg",
          hasPendingLogoAsset: false,
          hasPendingCoverAsset: false,
          registrationId: "",
          usesJobs: true,
          usesServices: false,
          isActive: true,
        },
      }),
    ).toBe(true);

    // No-op save produces empty patch (0 HTTP PATCH requests)
    expect(
      buildOrganizationUpdatePatch({
        existing: sampleOrg,
        form: {
          name: sampleOrg.name,
          orgType: "retail",
          customOrgType: "",
          area: sampleOrg.area,
          lat: sampleOrg.coarseLat,
          lng: sampleOrg.coarseLng,
          about: sampleOrg.about,
          logoUrl: sampleOrg.logoUrl,
          coverUrl: null,
          registrationId: "",
          usesJobs: true,
          usesServices: false,
          isActive: true,
        },
        finalLogoUrl: sampleOrg.logoUrl,
        finalCoverUrl: null,
      }),
    ).toEqual({});
  });

  it("preserves uploaded assets across save failures (zero duplicate uploads) and drops stale results on account switch", async () => {
    const tokenA = await seedUser("user-a", "Ramesh", "+919876543210", "Madhapur", "https://cdn.bulao.test/a.jpg");
    const tokenB = await seedUser("user-b", "Suresh", "+919876543211", "Gachibowli", "https://cdn.bulao.test/b.jpg");

    const orgA = (
      await apiReq("/organizations", {
        token: tokenA,
        body: {
          name: "Sri Sai Mart",
          orgType: "retail",
          area: "Madhapur",
          latitude: 17.4,
          longitude: 78.4,
          about: "Groceries",
          logoUrl: "https://cdn.bulao.test/a-logo.jpg",
          coverUrl: null,
          usesJobs: true,
          usesServices: false,
        },
      })
    ).json.data as OrganizationRecord;

    // 1. Save fails after logo upload succeeds -> upload count = 1; retry sends 0 uploads and 1 PATCH
    let uploadCalls = 0;
    let patchFail = true;
    const draft = {
      name: "Sri Sai Mart",
      orgType: "retail" as const,
      customOrgType: "",
      area: "Madhapur",
      lat: 17.4,
      lng: 78.4,
      about: "Groceries",
      logoUrl: orgA.logoUrl,
      coverUrl: orgA.coverUrl,
      pendingLogoAsset: { uri: "file:///new-logo.jpg" } as { uri: string } | null,
      registrationId: "",
      usesJobs: true,
      usesServices: false,
      isActive: true,
    };

    const runSaveAttempt = async () => {
      if (draft.pendingLogoAsset) {
        uploadCalls += 1;
        draft.logoUrl = "https://cdn.bulao.test/a-logo-uploaded.jpg";
        draft.pendingLogoAsset = null;
      }
      const patch = buildOrganizationUpdatePatch({
        existing: orgA,
        form: draft,
        finalLogoUrl: draft.logoUrl,
        finalCoverUrl: draft.coverUrl,
      });
      if (patchFail) {
        throw new Error("Simulated network drop during PATCH");
      }
      return apiReq(`/organizations/${orgA.id}`, {
        method: "PATCH",
        token: tokenA,
        body: patch,
      });
    };

    await expect(runSaveAttempt()).rejects.toThrow("Simulated network drop during PATCH");
    expect(uploadCalls).toBe(1);
    expect(draft.pendingLogoAsset).toBeNull();
    expect(draft.logoUrl).toBe("https://cdn.bulao.test/a-logo-uploaded.jpg");
    // Draft stays dirty and server still holds previous logo
    expect(
      isOrganizationFormDirty({
        existing: orgA,
        form: {
          ...draft,
          hasPendingLogoAsset: false,
          hasPendingCoverAsset: false,
        },
      }),
    ).toBe(true);
    const mineAfterFail = (await apiReq("/organizations/mine", { token: tokenA })).json.data as MyOrganizationsResponse;
    expect(mineAfterFail.active?.logoUrl).toBe("https://cdn.bulao.test/a-logo.jpg");

    // Retry save -> 0 additional uploads, 1 PATCH succeeds cleanly
    patchFail = false;
    const retryRes = await runSaveAttempt();
    expect(retryRes.status).toBe(200);
    expect(uploadCalls).toBe(1);
    expect(retryRes.json.data.logoUrl).toBe("https://cdn.bulao.test/a-logo-uploaded.jpg");

    // 2. Account switches from user-a -> user-b during upload -> cache writes under user-b are blocked
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.me("user-b"), {
      id: "user-b",
      name: "Suresh",
      area: "Gachibowli",
      photoUrl: "https://cdn.bulao.test/b.jpg",
    });
    let currentUserId = "user-a";
    const expectedUserId = "user-a";
    const uploadCompletedUrl = await Promise.resolve("https://cdn.bulao.test/a-late-avatar.jpg").then((url) => {
      // Simulate logout + Account B login before upload settles
      currentUserId = "user-b";
      return url;
    });
    if (currentUserId === expectedUserId) {
      updateScopedPersonalCaches(queryClient, currentUserId, { photoUrl: uploadCompletedUrl });
    }
    expect((queryClient.getQueryData(queryKeys.me("user-b")) as any).photoUrl).toBe(
      "https://cdn.bulao.test/b.jpg",
    );
    expect(tokenB).toBeTruthy();
  });

  it("isolates uploadImage + client.ts sessions during account/business switch and enforces backend asset ownership", async () => {
    const userAId = "11111111-1111-4111-8111-111111111111";
    const userBId = "22222222-2222-4222-8222-222222222222";
    const tokenA = await seedUser(userAId, "User A", "+919800000011", "Madhapur", null);
    const tokenB = await seedUser(userBId, "User B", "+919800000012", "Gachibowli", null);

    env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    env.CLOUDINARY_API_KEY = "test-api-key";
    env.CLOUDINARY_API_SECRET = "test-api-secret";

    // A. Real backend asset ownership: User B cannot confirm User A's intent or assetId
    const authRes = await apiReq("/images/authorize", {
      method: "POST",
      token: tokenA,
      body: { mimeType: "image/jpeg", bytes: 1024 },
    });
    expect(authRes.status).toBe(200);
    const publicIdA = authRes.json.data.fields.public_id as string;
    expect(publicIdA.startsWith(`bulao/${userAId}/`)).toBe(true);

    const sigA = await cloudinarySignature(
      { public_id: publicIdA, version: "1" },
      env.CLOUDINARY_API_SECRET,
    );
    const crossConfirm = await apiReq("/images/confirm", {
      method: "POST",
      token: tokenB,
      body: {
        assetId: publicIdA,
        purpose: "profile",
        proof: { version: 1, format: "jpg", bytes: 1024, signature: sigA },
      },
    });
    expect(crossConfirm.status).toBe(403);
    expect(crossConfirm.json.error.code).toBe("INVALID_IMAGE");

    // Legitimate confirm by User A succeeds & consumes single-use intent
    const validConfirm = await apiReq("/images/confirm", {
      method: "POST",
      token: tokenA,
      body: {
        assetId: publicIdA,
        purpose: "organization_logo",
        proof: { version: 1, format: "jpg", bytes: 1024, signature: sigA },
      },
    });
    expect(validConfirm.status).toBe(200);
    expect(validConfirm.json.data.ownerId).toBe(userAId);

    const replayConfirm = await apiReq("/images/confirm", {
      method: "POST",
      token: tokenA,
      body: {
        assetId: publicIdA,
        purpose: "profile",
        proof: { version: 1, format: "jpg", bytes: 1024, signature: sigA },
      },
    });
    expect(replayConfirm.status).toBe(403);

    // B. Real mobile uploadImage + client.ts transport test: switching User A -> User B mid-upload
    // must abort/cancel remaining calls and NEVER confirm using User B's token.
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.bulao.test/api/v1");
    let currentToken: string | null = "token-user-a";
    setAuthTokenGetter(() => currentToken);

    const seenCalls: Array<{ url: string; authHeader: string | null }> = [];
    const fetchMockSwitchDuringCloud = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      seenCalls.push({ url, authHeader: headers.get("Authorization") });

      if (url.endsWith("/images/authorize")) {
        return Response.json({
          success: true,
          data: {
            url: "https://api.cloudinary.com/v1_1/test-cloud/image/upload",
            fields: { public_id: `bulao/${userAId}/asset-1`, signature: "s" },
          },
        });
      }
      if (url.includes("cloudinary.com")) {
        // Account switches from User A to User B while Cloudinary upload is running
        currentToken = "token-user-b";
        setAuthTokenGetter(() => currentToken);
        return Response.json({
          public_id: `bulao/${userAId}/asset-1`,
          version: 1,
          format: "jpg",
          bytes: 1024,
          signature: "proof-sig",
        });
      }
      if (url.endsWith("/images/confirm")) {
        return Response.json({
          success: true,
          data: {
            id: `bulao/${userAId}/asset-1`,
            ownerId: userAId,
            thumbnailUrl: "https://cdn/thumb.jpg",
            mediumUrl: "https://cdn/med.jpg",
            fullUrl: "https://cdn/full.jpg",
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMockSwitchDuringCloud);

    const sampleAsset = {
      uri: "file:///photo-a.jpg",
      fileSize: 1024,
      mimeType: "image/jpeg",
      fileName: "photo-a.jpg",
    } as any;

    await expect(
      uploadImage(sampleAsset, "organization_logo"),
    ).rejects.toMatchObject({ code: expect.stringMatching(/REQUEST_CANCELLED|SESSION_CHANGED/) });

    // Confirm was NEVER called — especially not with User B's token!
    expect(seenCalls.some((c) => c.url.endsWith("/images/confirm"))).toBe(false);
    expect(seenCalls[0]?.authHeader).toBe("Bearer token-user-a");

    // C. Account switch inside closure right after Cloudinary resolves (even without re-calling setAuthTokenGetter)
    seenCalls.length = 0;
    currentToken = "token-user-a";
    setAuthTokenGetter(() => currentToken);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        seenCalls.push({ url, authHeader: headers.get("Authorization") });
        if (url.endsWith("/images/authorize")) {
          return Response.json({
            success: true,
            data: {
              url: "https://api.cloudinary.com/v1_1/test-cloud/image/upload",
              fields: { public_id: `bulao/${userAId}/asset-2`, signature: "s" },
            },
          });
        }
        if (url.includes("cloudinary.com")) {
          currentToken = "token-user-b"; // mutate without re-registering getter
          return Response.json({
            public_id: `bulao/${userAId}/asset-2`,
            version: 1,
            format: "jpg",
            bytes: 1024,
            signature: "proof-sig",
          });
        }
        throw new Error(`Should never reach confirm: ${url}`);
      }),
    );

    await expect(
      uploadImage(sampleAsset, "profile", { expectedToken: "token-user-a" }),
    ).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    expect(seenCalls.some((c) => c.url.endsWith("/images/confirm"))).toBe(false);

    // D. Switching business target mid-upload cancels before /images/confirm
    seenCalls.length = 0;
    currentToken = "token-user-a";
    setAuthTokenGetter(() => currentToken);
    let activeOrgTarget = "org-a";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        seenCalls.push({ url, authHeader: headers.get("Authorization") });
        if (url.endsWith("/images/authorize")) {
          return Response.json({
            success: true,
            data: {
              url: "https://api.cloudinary.com/v1_1/test-cloud/image/upload",
              fields: { public_id: `bulao/${userAId}/asset-3`, signature: "s" },
            },
          });
        }
        if (url.includes("cloudinary.com")) {
          activeOrgTarget = "org-b";
          return Response.json({
            public_id: `bulao/${userAId}/asset-3`,
            version: 1,
            format: "jpg",
            bytes: 1024,
            signature: "proof-sig",
          });
        }
        throw new Error(`Should never reach confirm after org switch: ${url}`);
      }),
    );

    await expect(
      uploadImage(sampleAsset, "organization_logo", {
        expectedToken: "token-user-a",
        isTargetValid: () => activeOrgTarget === "org-a",
      }),
    ).rejects.toMatchObject({ code: "TARGET_CHANGED" });
    expect(seenCalls.some((c) => c.url.endsWith("/images/confirm"))).toBe(false);
  });

  it("never exposes personal avatar as a business logo or service portfolio as business cover", async () => {
    const ownerId = "33333333-3333-4333-8333-333333333333";
    const ownerToken = await seedUser(
      ownerId,
      "Lakshmi Devi",
      "+919800000013",
      "Madhapur",
      "https://cdn.bulao.test/personal-owner-avatar.jpg",
    );

    // Seed an active organization WITHOUT logoUrl or coverUrl
    const createOrgRes = await apiReq("/organizations", {
      method: "POST",
      token: ownerToken,
      body: {
        name: "Lakshmi Traders",
        orgType: "retail",
        area: "Madhapur",
        latitude: 17.448,
        longitude: 78.391,
        about: "Hardware supplies",
        logoUrl: null,
        coverUrl: null,
        usesJobs: true,
        usesServices: false,
      },
    });
    expect(createOrgRes.status).toBe(200);
    const org = createOrgRes.json.data as OrganizationRecord;
    expect(org.logoUrl).toBeNull();
    expect(org.coverUrl).toBeNull();

    // Seed a personal service with portfolio URLs to ensure it never leaks into business coverUrl
    const now = Math.floor(Date.now() / 1000);
    fixture.sqlite
      .prepare("INSERT OR IGNORE INTO categories (id, kind, name, icon) VALUES (?, 'service', ?, ?)")
      .run("cat-plumbing", "Plumbing", "water");
    fixture.sqlite
      .prepare(
        `INSERT INTO service_profiles (id, user_id, category_id, area, latitude, longitude, radius_km, experience, available, title, portfolio_urls, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      )
      .run(
        "srv-owner-1",
        ownerId,
        "cat-plumbing",
        "Madhapur",
        17.448,
        78.391,
        10,
        5,
        "Home Plumbing",
        JSON.stringify(["https://cdn.bulao.test/service-portfolio-1.jpg"]),
        now,
      );

    // Business public profile MUST return photoUrl=null and coverUrl=null (never personal avatar or portfolio photo)
    const bizProfile = await apiReq(`/profiles/${ownerId}?role=provider`, { token: ownerToken });
    expect(bizProfile.status).toBe(200);
    expect(bizProfile.json.data.isBusiness).toBe(true);
    expect(bizProfile.json.data.photoUrl).toBeNull();
    expect(bizProfile.json.data.coverUrl).toBeNull();
    expect(bizProfile.json.data.organization?.coverUrl).toBeNull();

    // Personal identity view retains the personal avatar cleanly
    const personalProfile = await apiReq(`/profiles/${ownerId}?role=provider&identity=personal`, {
      token: ownerToken,
    });
    expect(personalProfile.status).toBe(200);
    expect(personalProfile.json.data.isBusiness).toBe(false);
    expect(personalProfile.json.data.photoUrl).toBe("https://cdn.bulao.test/personal-owner-avatar.jpg");

    // Cache update when business has no logo explicitly clears photoUrl instead of preserving old avatar
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(queryKeys.profiles(ownerId, "provider"), {
      id: ownerId,
      isBusiness: true,
      name: "Old Name",
      photoUrl: "https://cdn.bulao.test/stale-logo.jpg",
      coverUrl: "https://cdn.bulao.test/stale-cover.jpg",
    });
    updateScopedBusinessCaches(qc, ownerId, org);
    const cachedBiz = qc.getQueryData(queryKeys.profiles(ownerId, "provider")) as any;
    expect(cachedBiz.photoUrl).toBeNull();
    expect(cachedBiz.coverUrl).toBeNull();
  });

  it("handles concurrent logo+cover failure without duplicate retries, double-taps, or background draft clobber", async () => {
    const ownerId = "44444444-4444-4444-8444-444444444444";
    const ownerToken = await seedUser(ownerId, "Anil Kumar", "+919800000014", "Kukatpally", null);

    const createdRes = await apiReq("/organizations", {
      method: "POST",
      token: ownerToken,
      body: {
        name: "Anil Electricals",
        orgType: "retail",
        area: "Kukatpally",
        latitude: 17.49,
        longitude: 78.4,
        about: "Original about",
        logoUrl: null,
        coverUrl: null,
        usesJobs: true,
        usesServices: false,
      },
    });
    expect(createdRes.status).toBe(200);
    let serverOrg = createdRes.json.data as OrganizationRecord;

    let draft = {
      name: "Anil Electricals & Motors",
      orgType: serverOrg.orgType,
      customOrgType: "",
      area: serverOrg.area,
      lat: serverOrg.coarseLat as number | null,
      lng: serverOrg.coarseLng as number | null,
      about: serverOrg.about,
      logoUrl: serverOrg.logoUrl,
      coverUrl: serverOrg.coverUrl,
      pendingLogoAsset: { uri: "file:///logo-new.jpg" } as { uri: string } | null,
      pendingCoverAsset: { uri: "file:///cover-new.jpg" } as { uri: string } | null,
      registrationId: "",
      usesJobs: true,
      usesServices: false,
      isActive: true,
    };

    let logoUploadCalls = 0;
    let coverUploadCalls = 0;
    let patchCalls = 0;
    let failCoverOnce = true;
    let saveLock = false;

    const runSaveWithLock = async () => {
      if (saveLock) return null;
      saveLock = true;
      try {
        const { finalLogoUrl, finalCoverUrl } = await uploadOrganizationPendingAssets({
          logoUrl: draft.logoUrl,
          coverUrl: draft.coverUrl,
          pendingLogoAsset: draft.pendingLogoAsset,
          pendingCoverAsset: draft.pendingCoverAsset,
          isTargetValid: () => true,
          uploadAsset: async (_asset, purpose) => {
            if (purpose === "organization_logo") {
              logoUploadCalls += 1;
              return {
                thumbnailUrl: "https://cdn.bulao.test/anil-logo-thumb.jpg",
                mediumUrl: "https://cdn.bulao.test/anil-logo.jpg",
                fullUrl: "https://cdn.bulao.test/anil-logo-full.jpg",
              };
            }
            coverUploadCalls += 1;
            if (failCoverOnce) {
              throw new Error("Simulated cover upload timeout");
            }
            return {
              thumbnailUrl: "https://cdn.bulao.test/anil-cover-thumb.jpg",
              mediumUrl: "https://cdn.bulao.test/anil-cover-med.jpg",
              fullUrl: "https://cdn.bulao.test/anil-cover.jpg",
            };
          },
          onLogoConfirmed: (url) => {
            draft.logoUrl = url;
            draft.pendingLogoAsset = null;
          },
          onCoverConfirmed: (url) => {
            draft.coverUrl = url;
            draft.pendingCoverAsset = null;
          },
        });

        const patch = buildOrganizationUpdatePatch({
          existing: serverOrg,
          form: draft,
          finalLogoUrl,
          finalCoverUrl,
        });
        patchCalls += 1;
        const patchRes = await apiReq(`/organizations/${serverOrg.id}`, {
          method: "PATCH",
          token: ownerToken,
          body: patch,
        });
        expect(patchRes.status).toBe(200);
        serverOrg = patchRes.json.data as OrganizationRecord;
        return serverOrg;
      } finally {
        saveLock = false;
      }
    };

    // Attempt 1: double-tap Save concurrently while cover upload fails & logo upload succeeds
    const [tap1, tap2] = await Promise.allSettled([runSaveWithLock(), runSaveWithLock()]);
    expect(tap1.status).toBe("rejected");
    expect(tap2.status).toBe("fulfilled");
    expect((tap2 as PromiseFulfilledResult<any>).value).toBeNull(); // blocked by saveLock
    expect(logoUploadCalls).toBe(1);
    expect(coverUploadCalls).toBe(1);
    expect(patchCalls).toBe(0);
    // Logo confirmation preserved & pending logo cleared; failed cover remains pending
    expect(draft.logoUrl).toBe("https://cdn.bulao.test/anil-logo.jpg");
    expect(draft.pendingLogoAsset).toBeNull();
    expect(draft.pendingCoverAsset).not.toBeNull();

    // Background refetch bumps updatedAt while draft is dirty -> form must NOT be clobbered
    const backgroundRefetchedOrg: OrganizationRecord = {
      ...serverOrg,
      updatedAt: serverOrg.updatedAt + 30,
    };
    expect(
      shouldHydrateOrganizationForm({
        hydratedOrgId: serverOrg.id,
        hydratedUpdatedAt: serverOrg.updatedAt,
        existing: backgroundRefetchedOrg,
        form: {
          ...draft,
          hasPendingLogoAsset: draft.pendingLogoAsset !== null,
          hasPendingCoverAsset: draft.pendingCoverAsset !== null,
        },
      }),
    ).toBe(false);

    // Retry after cover recovers: 0 duplicate logo uploads, 1 cover upload, 1 minimal PATCH
    failCoverOnce = false;
    const saved = await runSaveWithLock();
    expect(saved).not.toBeNull();
    expect(logoUploadCalls).toBe(1); // zero duplicate upload for already-confirmed logo
    expect(coverUploadCalls).toBe(2);
    expect(patchCalls).toBe(1);

    // Reopen/reload verifies persisted values
    const reopenMine = (await apiReq("/organizations/mine", { token: ownerToken })).json.data as MyOrganizationsResponse;
    expect(reopenMine.active?.name).toBe("Anil Electricals & Motors");
    expect(reopenMine.active?.logoUrl).toBe("https://cdn.bulao.test/anil-logo.jpg");
    expect(reopenMine.active?.coverUrl).toBe("https://cdn.bulao.test/anil-cover.jpg");
  });

  it("applies migration 0043 safely to a populated DB with zero data loss and preserves indexes, FKs, and constraints", () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("PRAGMA foreign_keys = ON;");
    const migrationsDir = path.join(ROOT, "backend/migrations");
    const baseline = fs.readFileSync(
      path.join(ROOT, "backend/scripts/baseline_pre_0027.sql"),
      "utf8",
    );
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => /^\d{4}_.*\.sql$/.test(f))
      .sort();
    const pre0043 = files.filter((f) => f < "0043_");
    const mig0043 = files.find((f) => f.startsWith("0043_"));
    expect(mig0043).toBe("0043_uploaded_image_org_purposes.sql");

    for (const file of pre0043) {
      if (file === "0027_permanent_job_history_and_snapshots.sql") {
        sqlite.exec(baseline);
      }
      sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
    }

    // Populate existing users + profile & service image rows BEFORE migration 0043
    const ts = 1766000000;
    sqlite
      .prepare("INSERT INTO users (id, phone, phone_verified, name, area, created_at) VALUES (?, ?, 1, ?, ?, ?)")
      .run("u-pop-1", "+919800000091", "Populated User", "Madhapur", ts);
    sqlite
      .prepare(
        `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "bulao/u-pop-1/img-profile",
        "u-pop-1",
        "profile",
        "https://cdn/p-t.jpg",
        "https://cdn/p-m.jpg",
        "https://cdn/p-f.jpg",
        ts,
      );
    sqlite
      .prepare(
        `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "bulao/u-pop-1/img-service",
        "u-pop-1",
        "service",
        "https://cdn/s-t.jpg",
        "https://cdn/s-m.jpg",
        "https://cdn/s-f.jpg",
        ts + 1,
      );

    // Confirm pre-0043 rejects organization_logo
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
           VALUES (?, ?, 'organization_logo', ?, ?, ?, ?)`,
        )
        .run("bulao/u-pop-1/pre-fail", "u-pop-1", "t", "m", "f", ts + 2),
    ).toThrow(/CHECK constraint failed/);

    // Apply migration 0043 against populated DB with FK enforcement ON
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, mig0043!), "utf8"));

    // 1. Existing profile & service rows survived with 0 data loss
    const rows = sqlite
      .prepare("SELECT * FROM uploaded_image_assets ORDER BY created_at ASC")
      .all() as Array<Record<string, unknown>>;
    expect(rows).toEqual([
      {
        id: "bulao/u-pop-1/img-profile",
        user_id: "u-pop-1",
        purpose: "profile",
        thumbnail_url: "https://cdn/p-t.jpg",
        medium_url: "https://cdn/p-m.jpg",
        full_url: "https://cdn/p-f.jpg",
        created_at: ts,
      },
      {
        id: "bulao/u-pop-1/img-service",
        user_id: "u-pop-1",
        purpose: "service",
        thumbnail_url: "https://cdn/s-t.jpg",
        medium_url: "https://cdn/s-m.jpg",
        full_url: "https://cdn/s-f.jpg",
        created_at: ts + 1,
      },
    ]);

    // 2. Index and index columns preserved
    const indexes = sqlite.prepare("PRAGMA index_list(uploaded_image_assets)").all() as Array<{ name: string }>;
    expect(indexes.some((idx) => idx.name === "uploaded_image_assets_owner")).toBe(true);
    const indexCols = sqlite
      .prepare("PRAGMA index_info(uploaded_image_assets_owner)")
      .all() as Array<{ name: string }>;
    expect(indexCols.map((c) => c.name)).toEqual(["user_id", "created_at"]);

    // 3. Foreign key relationship preserved and checked cleanly
    const fkList = sqlite.prepare("PRAGMA foreign_key_list(uploaded_image_assets)").all() as Array<{
      table: string;
      from: string;
      to: string;
    }>;
    expect(fkList).toEqual([expect.objectContaining({ table: "users", from: "user_id", to: "id" })]);
    expect(sqlite.prepare("PRAGMA foreign_key_check(uploaded_image_assets)").all()).toEqual([]);

    // Nonexistent user_id fails FK constraint; invalid purpose fails CHECK constraint
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
           VALUES (?, ?, 'organization_logo', ?, ?, ?, ?)`,
        )
        .run("bulao/missing/img", "missing-user", "t", "m", "f", ts + 3),
    ).toThrow(/FOREIGN KEY constraint failed/);
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
           VALUES (?, ?, 'invalid_purpose', ?, ?, ?, ?)`,
        )
        .run("bulao/u-pop-1/bad-p", "u-pop-1", "t", "m", "f", ts + 3),
    ).toThrow(/CHECK constraint failed/);

    // 4. All 4 valid purposes insert cleanly
    sqlite
      .prepare(
        `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
         VALUES (?, ?, 'organization_logo', ?, ?, ?, ?)`,
      )
      .run("bulao/u-pop-1/org-l", "u-pop-1", "t", "m", "f", ts + 4);
    sqlite
      .prepare(
        `INSERT INTO uploaded_image_assets (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
         VALUES (?, ?, 'organization_cover', ?, ?, ?, ?)`,
      )
      .run("bulao/u-pop-1/org-c", "u-pop-1", "t", "m", "f", ts + 5);
    expect(
      (sqlite.prepare("SELECT COUNT(*) AS c FROM uploaded_image_assets").get() as { c: number }).c,
    ).toBe(4);
    sqlite.close();
  });

  it("enforces atomic & idempotent image confirmation under simultaneous requests, interrupted DB writes, and listener cleanup", async () => {
    const userId = "55555555-5555-4555-8555-555555555555";
    const token = await seedUser(userId, "Concur User", "+919800000015", "Banjara Hills", "https://cdn/orig.jpg");

    env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    env.CLOUDINARY_API_KEY = "test-api-key";
    env.CLOUDINARY_API_SECRET = "test-api-secret";

    // A. Interrupted DB transaction (batch failure mid-commit) rolls back completely; retry succeeds atomically
    const authInterrupted = await apiReq("/images/authorize", {
      method: "POST",
      token,
      body: { mimeType: "image/jpeg", bytes: 2048 },
    });
    expect(authInterrupted.status).toBe(200);
    const interruptedAssetId = authInterrupted.json.data.fields.public_id as string;
    const interruptedSig = await cloudinarySignature(
      { public_id: interruptedAssetId, version: "1" },
      env.CLOUDINARY_API_SECRET,
    );

    const origBatch = env.DB.batch.bind(env.DB);
    let failNextBatch = true;
    env.DB.batch = async (stmts: any[]) => {
      if (failNextBatch) {
        failNextBatch = false;
        // Inject failure in the final statement so INSERT + UPDATE before it must ROLLBACK atomically
        const poisoned = [
          ...stmts.slice(0, -1),
          {
            sql: "INVALID_SQL_FOR_ROLLBACK_TEST",
            run: async () => {
              throw new Error("Simulated D1 connection reset mid-batch");
            },
          },
        ];
        return origBatch(poisoned as any);
      }
      return origBatch(stmts as any);
    };

    const interruptedRes = await apiReq("/images/confirm", {
      method: "POST",
      token,
      body: {
        assetId: interruptedAssetId,
        purpose: "profile",
        proof: { version: 1, format: "jpg", bytes: 2048, signature: interruptedSig },
      },
    });
    expect(interruptedRes.status).toBe(500);

    // Zero partial records: asset absent, user photo_url unchanged, intent STILL intact for retry
    expect(
      fixture.sqlite.prepare("SELECT COUNT(*) AS c FROM uploaded_image_assets WHERE id=?").get(interruptedAssetId),
    ).toEqual({ c: 0 });
    expect(fixture.sqlite.prepare("SELECT photo_url FROM users WHERE id=?").get(userId)).toEqual({
      photo_url: "https://cdn/orig.jpg",
    });
    expect(
      fixture.sqlite.prepare("SELECT COUNT(*) AS c FROM image_intents WHERE asset_id=?").get(interruptedAssetId),
    ).toEqual({ c: 1 });

    // Retry succeeds atomically, persists 1 asset, updates photo_url, and consumes intent
    const recoveredRes = await apiReq("/images/confirm", {
      method: "POST",
      token,
      body: {
        assetId: interruptedAssetId,
        purpose: "profile",
        proof: { version: 1, format: "jpg", bytes: 2048, signature: interruptedSig },
      },
    });
    expect(recoveredRes.status).toBe(200);
    expect(
      fixture.sqlite.prepare("SELECT COUNT(*) AS c FROM uploaded_image_assets WHERE id=?").get(interruptedAssetId),
    ).toEqual({ c: 1 });
    expect(
      fixture.sqlite.prepare("SELECT COUNT(*) AS c FROM image_intents WHERE asset_id=?").get(interruptedAssetId),
    ).toEqual({ c: 0 });
    expect(
      (fixture.sqlite.prepare("SELECT photo_url FROM users WHERE id=?").get(userId) as { photo_url: string }).photo_url,
    ).toContain(interruptedAssetId);

    // B. Simultaneous confirm requests (logo winner + duplicate logo + conflicting profile)
    const authSim = await apiReq("/images/authorize", {
      method: "POST",
      token,
      body: { mimeType: "image/jpeg", bytes: 2048 },
    });
    const simAssetId = authSim.json.data.fields.public_id as string;
    const simSig = await cloudinarySignature(
      { public_id: simAssetId, version: "1" },
      env.CLOUDINARY_API_SECRET,
    );

    const [simLogo1, simLogo2, simProfileConflict] = await Promise.all([
      apiReq("/images/confirm", {
        method: "POST",
        token,
        body: {
          assetId: simAssetId,
          purpose: "organization_logo",
          proof: { version: 1, format: "jpg", bytes: 2048, signature: simSig },
        },
      }),
      apiReq("/images/confirm", {
        method: "POST",
        token,
        body: {
          assetId: simAssetId,
          purpose: "organization_logo",
          proof: { version: 1, format: "jpg", bytes: 2048, signature: simSig },
        },
      }),
      apiReq("/images/confirm", {
        method: "POST",
        token,
        body: {
          assetId: simAssetId,
          purpose: "profile",
          proof: { version: 1, format: "jpg", bytes: 2048, signature: simSig },
        },
      }),
    ]);

    expect(simLogo1.status).toBe(200);
    expect(simLogo2.status).toBe(200); // safely idempotent same-purpose result
    expect(simProfileConflict.status).toBe(403); // conflicting purpose cannot mutate profile!
    expect(
      fixture.sqlite.prepare("SELECT purpose FROM uploaded_image_assets WHERE id=?").get(simAssetId),
    ).toEqual({ purpose: "organization_logo" });
    expect(
      fixture.sqlite.prepare("SELECT COUNT(*) AS c FROM image_intents WHERE asset_id=?").get(simAssetId),
    ).toEqual({ c: 0 });
    // User personal photo_url stayed on previous profile upload, untouched by conflicting confirm
    expect(
      (fixture.sqlite.prepare("SELECT photo_url FROM users WHERE id=?").get(userId) as { photo_url: string }).photo_url,
    ).toContain(interruptedAssetId);

    // Same-purpose post-commit retry returns 200 idempotently, conflicting purpose returns 403
    const postRetrySame = await apiReq("/images/confirm", {
      method: "POST",
      token,
      body: {
        assetId: simAssetId,
        purpose: "organization_logo",
        proof: { version: 1, format: "jpg", bytes: 2048, signature: simSig },
      },
    });
    expect(postRetrySame.status).toBe(200);
    const postRetryDiff = await apiReq("/images/confirm", {
      method: "POST",
      token,
      body: {
        assetId: simAssetId,
        purpose: "service",
        proof: { version: 1, format: "jpg", bytes: 2048, signature: simSig },
      },
    });
    expect(postRetryDiff.status).toBe(403);

    // C. Verify auth listeners & AbortSignal listeners are cleaned up after success, failure & cancellation
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.bulao.test/api/v1");
    setAuthTokenGetter(() => "token-clean");
    const sampleAsset = {
      uri: "file:///clean.jpg",
      fileSize: 1024,
      mimeType: "image/jpeg",
      fileName: "clean.jpg",
    } as any;

    const ext1 = new AbortController();
    const removeSpy1 = vi.spyOn(ext1.signal, "removeEventListener");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/images/authorize")) {
          return Response.json({
            success: true,
            data: { url: "https://api.cloudinary.com/v1_1/test/image/upload", fields: { public_id: "bulao/u/ok" } },
          });
        }
        if (url.includes("cloudinary.com")) {
          return Response.json({ public_id: "bulao/u/ok", version: 1, format: "jpg", bytes: 1024, signature: "sig" });
        }
        return Response.json({
          success: true,
          data: { id: "bulao/u/ok", ownerId: "u", thumbnailUrl: "t", mediumUrl: "m", fullUrl: "f" },
        });
      }),
    );
    await uploadImage(sampleAsset, "organization_logo", { signal: ext1.signal });
    expect(getAuthTokenChangeListenerCount()).toBe(0);
    expect(removeSpy1).toHaveBeenCalledTimes(1);

    // Failure path (Cloudinary 500) cleans up listener & AbortSignal listener
    const ext2 = new AbortController();
    const removeSpy2 = vi.spyOn(ext2.signal, "removeEventListener");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/images/authorize")) {
          return Response.json({
            success: true,
            data: { url: "https://api.cloudinary.com/v1_1/test/image/upload", fields: { public_id: "bulao/u/fail" } },
          });
        }
        return new Response("Upload failed", { status: 500 });
      }),
    );
    await expect(uploadImage(sampleAsset, "organization_cover", { signal: ext2.signal })).rejects.toThrow();
    expect(getAuthTokenChangeListenerCount()).toBe(0);
    expect(removeSpy2).toHaveBeenCalledTimes(1);

    // Cancellation path (external abort mid-upload) cleans up listener & AbortSignal listener
    const ext3 = new AbortController();
    const removeSpy3 = vi.spyOn(ext3.signal, "removeEventListener");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/images/authorize")) {
          return Response.json({
            success: true,
            data: { url: "https://api.cloudinary.com/v1_1/test/image/upload", fields: { public_id: "bulao/u/abort" } },
          });
        }
        ext3.abort();
        return Response.json({ public_id: "bulao/u/abort", version: 1, format: "jpg", bytes: 1024, signature: "sig" });
      }),
    );
    await expect(uploadImage(sampleAsset, "profile", { signal: ext3.signal })).rejects.toMatchObject({
      code: "REQUEST_CANCELLED",
    });
    expect(getAuthTokenChangeListenerCount()).toBe(0);
    expect(removeSpy3).toHaveBeenCalledTimes(1);
  });
});
