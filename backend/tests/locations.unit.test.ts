import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const memoryStore = vi.hoisted(() => new Map<string, string>());
vi.mock("../../mobile/src/store/secureStorage", () => ({
  secureStorage: {
    getItem: vi.fn(async (key: string) => memoryStore.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => { memoryStore.set(key, val); }),
    removeItem: vi.fn(async (key: string) => { memoryStore.delete(key); }),
  },
}));

const sessionAuth = vi.hoisted(() => ({
  requireAuth: vi.fn(async (c: any, next: () => Promise<void>) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ success: false, data: null, error: { code: "AUTH_REQUIRED", message: "Please sign in to continue." } }, 401);
    }
    c.set("userId", "user-1");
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

import { Hono } from "hono";
import { ZodError } from "zod";
import { ApiError } from "../src/middleware/errors";
import { locations } from "../src/modules/users/locations";
import { isValidLocation, useLocation } from "../../mobile/src/store/location";
import { locationApi } from "../../mobile/src/api/locationApi";

function createTestApp() {
  const testApp = new Hono<any>();
  testApp.onError((error, c) => {
    if (error instanceof ZodError) {
      return c.json({ success: false, data: null, error: { code: "VALIDATION_ERROR", message: error.message } }, 400);
    }
    if (error instanceof ApiError) {
      return c.json({ success: false, data: null, error: { code: error.code, message: error.message } }, error.status as any);
    }
    return c.json({ success: false, data: null, error: { code: "INTERNAL_ERROR", message: String(error) } }, 500);
  });
  testApp.route("/api/v1", locations);
  return testApp;
}

function createMockDb(options: {
  savedRows?: Array<Record<string, unknown>>;
  defaultRow?: Record<string, unknown> | null;
  workAreaRow?: Record<string, unknown> | null;
} = {}) {
  const executed: Array<{ sql: string; args: unknown[] }> = [];
  const savedRows = options.savedRows ?? [];

  const prepare = vi.fn((sql: string) => {
    const stmt = {
      sql,
      args: [] as unknown[],
      bind(...args: unknown[]) {
        stmt.args = args;
        return stmt;
      },
      async all() {
        executed.push({ sql, args: stmt.args });
        if (sql.includes("PRAGMA table_xinfo(user_locations)")) {
          return { results: ["last_used_at", "address_key", "source", "accuracy_meters", "captured_at", "city", "place_id"].map((name) => ({ name })) };
        }
        if (sql.includes("PRAGMA index_list(user_locations)")) {
          return { results: ["user_locations_pin_identity", "user_locations_current_owner", "user_locations_recency"].map((name) => ({ name })) };
        }
        if (sql.includes("PRAGMA table_info(worker_location_preferences)")) {
          return { results: ["user_id", "area", "address", "latitude", "longitude", "radius_km", "enabled", "updated_at"].map((name) => ({ name })) };
        }
        if (sql.includes("FROM user_locations") && sql.includes("WHERE user_id=? AND is_default=0")) {
          return { results: savedRows };
        }
        if (sql.includes("from \"user_locations\"")) {
          return { results: options.defaultRow ? [options.defaultRow] : [] };
        }
        return { results: [] };
      },
      async first() {
        executed.push({ sql, args: stmt.args });
        if (sql.includes("INSERT INTO rate_limits")) {
          return { count: 1 };
        }
        if (sql.includes("SELECT id FROM user_locations") && savedRows[0]) {
          return { id: savedRows[0].id };
        }
        if (sql.includes("worker_location_preferences")) {
          return options.workAreaRow ?? null;
        }
        return options.defaultRow ?? null;
      },
      async run() {
        executed.push({ sql, args: stmt.args });
        return { success: true, meta: { changes: 1 } };
      },
    };
    return stmt;
  });

  const batch = vi.fn(async (statements: Array<{ sql: string; args: unknown[]; all: () => Promise<unknown> }>) => {
    const out: unknown[] = [];
    for (const st of statements) {
      executed.push({ sql: st.sql, args: st.args });
      if (st.sql.startsWith("SELECT")) {
        out.push({ results: savedRows });
      } else {
        out.push({ results: [], success: true });
      }
    }
    return out;
  });

  return { DB: { prepare, batch } as any, executed, prepare, batch };
}

beforeEach(() => {
  vi.clearAllMocks();
  memoryStore.clear();
  vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.example.test/api/v1");
  useLocation.setState({
    hydrated: true,
    confirmedUserId: null,
    activeUserId: null,
    location: null,
    locationsByUser: {},
    pendingLocation: null,
    savedLocations: [],
    isLocationSheetVisible: false,
  });
});

describe("mobile location store & validation", () => {
  it("rejects Null Island (0, 0), short areas, and out-of-range coordinates", () => {
    expect(isValidLocation({ area: "Madhapur", latitude: 0, longitude: 0 })).toBe(false);
    expect(isValidLocation({ area: "A", latitude: 17.44, longitude: 78.39 })).toBe(false);
    expect(isValidLocation({ area: "Madhapur", latitude: 95, longitude: 78.39 })).toBe(false);
    expect(isValidLocation({ area: "Madhapur", latitude: 17.44, longitude: 190 })).toBe(false);
    expect(isValidLocation({ area: "Madhapur", latitude: 17.44, longitude: 78.39 })).toBe(true);
  });

  it("isolates locations across account switches and resets launch confirmation", () => {
    const store = useLocation.getState();
    store.setActiveUser("user-a");
    store.setLocationForUser("user-a", {
      area: "Madhapur",
      address: "Kavuri Hills, Madhapur, Hyderabad",
      latitude: 17.4399,
      longitude: 78.3908,
    });
    store.confirmForLaunch("user-a");
    expect(useLocation.getState().confirmedUserId).toBe("user-a");
    expect(useLocation.getState().location?.area).toBe("Madhapur");

    store.setActiveUser("user-b");
    expect(useLocation.getState().confirmedUserId).toBeNull();
    expect(useLocation.getState().location).toBeNull();
    expect(useLocation.getState().savedLocations).toEqual([]);

    store.setActiveUser("user-a");
    expect(useLocation.getState().confirmedUserId).toBeNull();
    expect(useLocation.getState().location?.area).toBe("Madhapur");
  });

  it("rejects saving when active account changed mid-request", async () => {
    useLocation.getState().setActiveUser("user-a");
    vi.mocked(fetch).mockImplementation(async () => {
      useLocation.getState().setActiveUser("user-b");
      return Response.json({
        success: true,
        data: {
          location: {
            area: "Madhapur",
            address: "Kavuri Hills, Madhapur, Hyderabad",
            latitude: 17.4399,
            longitude: 78.3908,
          },
          locations: [],
        },
      });
    });

    await expect(
      locationApi.saveCurrentLocation(
        {
          area: "Madhapur",
          address: "Kavuri Hills, Madhapur, Hyderabad",
          latitude: 17.4399,
          longitude: 78.3908,
          source: "gps",
        },
        "token-a",
      ),
    ).rejects.toThrow("Your account changed");
  });

  it("routes location search through backend /search with client caching and deduplicates/clamps Nominatim results on backend", async () => {
    const testApp = createTestApp();
    const mock = createMockDb();
    const longAddress = `${"A".repeat(495)}, Hyderabad, Telangana, India`;
    vi.mocked(fetch).mockResolvedValue(
      Response.json([
        { name: "Madhapur", display_name: longAddress, lat: "17.4416", lon: "78.3820", osm_type: "node", osm_id: 101, address: { city: "Hyderabad" } },
        { name: "Madhapur", display_name: longAddress, lat: "17.4416", lon: "78.3820", osm_type: "node", osm_id: 101, address: { city: "Hyderabad" } },
        { name: "Invalid", display_name: "Zero", lat: "0", lon: "0" },
      ]),
    );

    const res = await testApp.request(
      "/api/v1/search?q=Madhapur",
      { headers: { Authorization: "Bearer valid" } },
      { DB: mock.DB },
    );
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data.results).toHaveLength(1);
    expect(body.data.results[0]!.address.length).toBeLessThanOrEqual(500);
    expect(body.data.results[0]!.placeId).toBe("osm:node:101");

    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ success: true, data: { results: body.data.results } }),
    );
    const clientResults1 = await locationApi.searchLocation("Madhapur");
    const clientResults2 = await locationApi.searchLocation("madhapur");
    expect(clientResults1).toHaveLength(1);
    expect(clientResults2).toHaveLength(1);
  });
});

describe("backend location routes", () => {
  it("reports v3 location contract readiness when schema and indexes exist", async () => {
    const testApp = createTestApp();
    const mock = createMockDb();
    const res = await testApp.request("/api/v1/health/location", {}, { DB: mock.DB, BUILD_REVISION: "abc123" });
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data).toEqual({ status: "ready", contractVersion: 3, revision: "abc123" });
    expect(res.headers.get("X-Location-Contract")).toBe("3");
  });

  it("saves browsing location, updates users.area, and enforces 5-item LRU retention in one D1 batch", async () => {
    const testApp = createTestApp();
    const savedRow = {
      id: "loc-1",
      label: "Other",
      area: "Madhapur",
      address: "Kavuri Hills, Madhapur, Hyderabad",
      latitude: 17.4399,
      longitude: 78.3908,
      isDefault: false,
      lastUsedAt: 1700000000000,
      source: "gps",
      accuracyMeters: 15,
      capturedAt: 1700000000000,
      city: "Hyderabad",
      placeId: null,
    };
    const mock = createMockDb({ savedRows: [savedRow] });

    const res = await testApp.request(
      "/api/v1/users/me/location",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid" },
        body: JSON.stringify({
          area: "Madhapur",
          address: "Kavuri Hills, Madhapur, Hyderabad",
          latitude: 17.4399,
          longitude: 78.3908,
          source: "gps",
          accuracyMeters: 15,
          capturedAt: 1700000000000,
          city: "Hyderabad",
        }),
      },
      { DB: mock.DB },
    );

    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data.location.savedLocationId).toBe("loc-1");
    expect(body.data.locations).toHaveLength(1);
    expect(mock.batch).toHaveBeenCalledTimes(1);
    const batchSql = mock.executed.map((entry) => entry.sql).join("\n");
    expect(batchSql).toContain("UPDATE users SET area = ?, updated_at = ? WHERE id = ?");
    expect(batchSql).toContain("LIMIT 5");
  });

  it("rejects work-area radius outside 1..50 km", async () => {
    const testApp = createTestApp();
    const mock = createMockDb();
    const res = await testApp.request(
      "/api/v1/users/me/work-area",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid" },
        body: JSON.stringify({
          area: "Madhapur",
          address: "Kavuri Hills, Madhapur, Hyderabad",
          latitude: 17.4399,
          longitude: 78.3908,
          radiusKm: 100,
          enabled: true,
        }),
      },
      { DB: mock.DB },
    );
    expect(res.status).toBe(400);
  });

  it("filters invalid Nominatim search entries on GET /api/v1/search", async () => {
    const testApp = createTestApp();
    const mock = createMockDb();
    vi.mocked(fetch).mockResolvedValue(
      Response.json([
        { name: "Gachibowli", display_name: "Gachibowli, Hyderabad, Telangana", lat: "17.4401", lon: "78.3489", osm_type: "node", osm_id: 202, address: { city: "Hyderabad" } },
        { name: "Broken", display_name: "Broken", lat: "not-a-number", lon: "78.3" },
      ]),
    );

    const res = await testApp.request(
      "/api/v1/search?q=Gachibowli",
      { headers: { Authorization: "Bearer valid" } },
      { DB: mock.DB },
    );
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.data.results).toHaveLength(1);
    expect(body.data.results[0]).toMatchObject({ name: "Gachibowli", placeId: "osm:node:202" });
  });
});

describe("end-to-end location isolation invariants", () => {
  const readMobile = (rel: string) => readFileSync(resolve("..", "mobile", rel), "utf8");

  it("never lets job or service creation overwrite or clear global browsing location", () => {
    const postJobLocation = readMobile("src/features/post-job/components/JobLocationSelector.tsx");
    const postJobArrangements = readMobile("src/features/post-job/screens/ArrangementsScreen.tsx");
    const serviceWizard = readMobile("src/components/service/CreateServiceWizard.tsx");

    expect(postJobLocation).not.toContain("useLocation");
    expect(postJobArrangements).not.toContain("useLocation.getState().setLocation");
    expect(serviceWizard).not.toContain("useLocation.getState().setLocation");
    expect(serviceWizard).not.toContain("useLocation.getState().clearLocation");
  });

  it("routes ServiceLocationStep saved places through /users/me/locations instead of legacy /saved-places", () => {
    const serviceStep = readMobile("src/components/service/ServiceLocationStep.tsx");
    expect(serviceStep).toContain("locationApi.getSavedLocations");
    expect(serviceStep).not.toContain("/saved-places");
  });
});
