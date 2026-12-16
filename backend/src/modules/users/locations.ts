import { Hono } from "hono";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { eq, and } from "drizzle-orm";
import { userLocations, workerLocationPreferences } from "../../db/schema";
import { requireAuth, rateLimit, now as authNow } from "../auth/session";
import { ok, ApiError } from "../../middleware/errors";
import { recordUsage } from "../../providers/usage";
import type { AppEnv } from "../../config/env";

import { locationMetadataSchema, workAreaSchema } from "@bulao/domain";

export const locations = new Hono<AppEnv>();

const selectedLocationSchema = z.object({
  area: z.string().trim().min(2).max(100),
  address: z.string().trim().min(2).max(500),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
}).merge(locationMetadataSchema);

// Deployment readiness is read-only and exposes no addresses or account data.
locations.get("/health/location", async (c) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Location-Contract", "3");
  c.header("X-Location-Revision", c.env.BUILD_REVISION ?? "unknown");
  try {
    const columns = await c.env.DB.prepare("PRAGMA table_xinfo(user_locations)").all<{ name: string }>();
    const indexes = await c.env.DB.prepare("PRAGMA index_list(user_locations)").all<{ name: string }>();
    const ready = ["last_used_at", "address_key", "source", "accuracy_meters", "captured_at", "city", "place_id"].every((name) => columns.results.some((column) => column.name === name)) &&
      ["user_locations_pin_identity", "user_locations_current_owner", "user_locations_recency"].every((name) => indexes.results.some((index) => index.name === name)) &&
      !indexes.results.some((index) => index.name === "user_locations_address_identity");
    const workColumns = await c.env.DB.prepare("PRAGMA table_info(worker_location_preferences)").all<{ name: string }>();
    if (!ready || !["user_id", "area", "address", "latitude", "longitude", "radius_km", "enabled", "updated_at"].every((name) => workColumns.results.some((column) => column.name === name))) throw new Error("Location schema not ready");
    return ok(c, { status: "ready", contractVersion: 3, revision: c.env.BUILD_REVISION ?? null });
  } catch {
    throw new ApiError("LOCATION_NOT_READY", 503, "Location service is being updated. Please retry shortly.");
  }
});

// A single transaction updates history, recency, eviction and the discovery area.
const savedFields = `id, label, area, address, latitude, longitude,
  is_default AS isDefault, last_used_at AS lastUsedAt, source, accuracy_meters AS accuracyMeters,
  captured_at AS capturedAt, city, place_id AS placeId`;
type PlaceInput = z.infer<typeof selectedLocationSchema> & { label?: "Home" | "Work" | "Other" };
type SavedPlace = PlaceInput & { id: string; isDefault: boolean; lastUsedAt: number };

const normalizeCoord = (value: number) => (value === 0 ? 0 : value);

async function rememberLocation(database: AppEnv["Bindings"]["DB"], userId: string, rawInput: PlaceInput, select: boolean, editId?: string) {
  await rateLimit(database, `location-write:${userId}`, 60, 60);
  const input: PlaceInput = {
    ...rawInput,
    latitude: normalizeCoord(rawInput.latitude),
    longitude: normalizeCoord(rawInput.longitude),
  };
  const now = Date.now();
  const nowSec = Math.floor(now / 1000);
  const id = editId ?? crypto.randomUUID();
  const statements: D1PreparedStatement[] = [];
  if (editId) statements.push(database.prepare(
    "DELETE FROM user_locations WHERE id = ? AND user_id = ? AND is_default = 0"
  ).bind(editId, userId));
  statements.push(database.prepare(`
    INSERT INTO user_locations (id,user_id,label,area,address,latitude,longitude,is_default,created_at,updated_at,last_used_at,source,accuracy_meters,captured_at,city,place_id)
    VALUES (?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?)
    ON CONFLICT DO UPDATE SET
      area=excluded.area, address=excluded.address, latitude=excluded.latitude, longitude=excluded.longitude,
      label=CASE WHEN ? THEN excluded.label ELSE user_locations.label END,
      updated_at=excluded.updated_at, last_used_at=excluded.last_used_at,
      source=excluded.source,accuracy_meters=excluded.accuracy_meters,captured_at=excluded.captured_at,city=excluded.city,place_id=excluded.place_id
  `).bind(id, userId, input.label ?? "Other", input.area, input.address, input.latitude, input.longitude,
    nowSec, nowSec, now, input.source, input.accuracyMeters, input.capturedAt, input.city, input.placeId, input.label ? 1 : 0));
  if (select) {
    statements.push(database.prepare(`
      INSERT INTO user_locations (id,user_id,label,area,address,latitude,longitude,is_default,created_at,updated_at,last_used_at,source,accuracy_meters,captured_at,city,place_id)
      VALUES (?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id) WHERE is_default=1 DO UPDATE SET
        area=excluded.area,address=excluded.address,latitude=excluded.latitude,longitude=excluded.longitude,
        updated_at=excluded.updated_at,last_used_at=excluded.last_used_at,
        source=excluded.source,accuracy_meters=excluded.accuracy_meters,captured_at=excluded.captured_at,city=excluded.city,place_id=excluded.place_id
    `).bind(crypto.randomUUID(), userId, "Other", input.area, input.address, input.latitude, input.longitude,
      nowSec, nowSec, now, input.source, input.accuracyMeters, input.capturedAt, input.city, input.placeId));
    statements.push(database.prepare(
      "UPDATE users SET area = ?, updated_at = ? WHERE id = ?"
    ).bind(input.area, nowSec, userId));
  }
  // Always retain the address just chosen, including requests in the same millisecond.
  statements.push(database.prepare(`DELETE FROM user_locations WHERE user_id=? AND is_default=0 AND id NOT IN (
    SELECT id FROM user_locations WHERE user_id=? AND is_default=0
    ORDER BY CASE WHEN address=? AND latitude=? AND longitude=? THEN 0 ELSE 1 END, last_used_at DESC, created_at DESC, id DESC LIMIT 5
  )`).bind(userId, userId, input.address, input.latitude, input.longitude));
  statements.push(database.prepare(`SELECT ${savedFields} FROM user_locations
    WHERE user_id=? AND is_default=0 ORDER BY last_used_at DESC, created_at DESC, id DESC`).bind(userId));
  const result = await database.batch<SavedPlace>(statements);
  const last = result[result.length - 1];
  const places = last?.results ?? [];
  const selected = places.find((place) => place.address === input.address && place.latitude === input.latitude && place.longitude === input.longitude);
  if (!selected) throw new ApiError("LOCATION_SAVE_FAILED", 503, "Could not save your location. Please retry.");
  return { selected, places };
}

locations.get("/users/me/location", requireAuth, async (c) => {
  const userId = c.get("userId");
  const saved = await drizzle(c.env.DB).select().from(userLocations)
    .where(and(eq(userLocations.userId, userId), eq(userLocations.isDefault, true))).get();
  if (!saved) return ok(c, { location: null });
  const historyMatch = await c.env.DB.prepare(
    `SELECT id FROM user_locations
     WHERE user_id = ? AND is_default = 0 AND address = ? AND round(latitude, 5) = round(?, 5) AND round(longitude, 5) = round(?, 5)
     ORDER BY last_used_at DESC LIMIT 1`
  ).bind(userId, saved.address, saved.latitude, saved.longitude).first<{ id: string }>();
  return ok(c, { location: {
    area: saved.area, address: saved.address, latitude: saved.latitude, longitude: saved.longitude,
    ...(historyMatch?.id ? { savedLocationId: historyMatch.id } : {}),
    source: saved.source, accuracyMeters: saved.accuracyMeters, capturedAt: saved.capturedAt, city: saved.city, placeId: saved.placeId,
  } });
});

locations.put("/users/me/location", requireAuth, async (c) => {
  const input = selectedLocationSchema.extend({
    editSavedPlaceId: z.string().uuid().optional(),
    label: z.enum(["Home", "Work", "Other"]).optional(),
  }).parse(await c.req.json());
  const userId = c.get("userId");
  if (input.editSavedPlaceId) {
    const owned = await drizzle(c.env.DB).select().from(userLocations).where(and(
      eq(userLocations.id, input.editSavedPlaceId), eq(userLocations.userId, userId), eq(userLocations.isDefault, false)
    )).get();
    if (!owned) throw new ApiError("NOT_FOUND", 404, "Saved place not found.");
  }
  const { selected, places } = await rememberLocation(c.env.DB, userId, input, true, input.editSavedPlaceId);
  return ok(c, { location: {
    area: selected.area, address: selected.address, latitude: selected.latitude, longitude: selected.longitude,
    savedLocationId: selected.id,
    source: selected.source, accuracyMeters: selected.accuracyMeters, capturedAt: selected.capturedAt, city: selected.city, placeId: selected.placeId,
  }, locations: places });
});

async function readGeoCache<T>(db: D1Database, key: string): Promise<T | null> {
  try {
    const row = await db.prepare("SELECT payload FROM geo_cache WHERE cache_key=? AND expires_at>?").bind(key, authNow()).first<{ payload: string }>();
    return row ? (JSON.parse(row.payload) as T) : null;
  } catch {
    return null;
  }
}

async function writeGeoCache(db: D1Database, key: string, payload: unknown, ttlSeconds: number) {
  try {
    await db.prepare(
      "INSERT INTO geo_cache(cache_key,payload,expires_at) VALUES(?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload, expires_at=excluded.expires_at",
    ).bind(key, JSON.stringify(payload), authNow() + ttlSeconds).run();
  } catch {
    // Non-fatal if migration 0038 hasn't been applied yet
  }
}

const inFlightGeoLookups = new Map<string, Promise<unknown>>();

async function enforcePublicNominatimRateLimit(db: D1Database, geocoderBase: string) {
  if (!geocoderBase.includes("nominatim.openstreetmap.org")) return;
  const nowMs = Date.now();
  const expiresAt = Math.floor(nowMs / 1000) + 60;
  // Nominatim public usage policy: enforce atomic rolling >= 1,000ms spacing across all Worker isolates.
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, bucket, count, expires_at)
       VALUES ('geo-global:nominatim-ms', 0, ?, ?)
       ON CONFLICT(key, bucket) DO UPDATE SET
         count = excluded.count,
         expires_at = excluded.expires_at
       WHERE excluded.count - rate_limits.count >= 1000
       RETURNING count`,
    )
    .bind(nowMs, expiresAt)
    .first<{ count: number }>();
  if (!row) {
    throw new ApiError("RATE_LIMITED", 429, "Location search is busy. Please try again in a second.", 1);
  }
}

// Search for locations via Nominatim API (OpenStreetMap) with rate limit, edge cache, & D1 cross-PoP cache
locations.get("/search", requireAuth, async (c) => {
  const query = c.req.query("q")?.trim();
  if (!query || query.length < 3) {
    return ok(c, { results: [] });
  }
  await rateLimit(c.env.DB, `geo-search:${c.get("userId")}`, 20, 60);
  const geocoderBase = (c.env.GEOCODER_BASE_URL || "https://nominatim.openstreetmap.org").replace(/\/+$/, "");

  const normalizedQuery = query.toLowerCase().replace(/\s+/g, " ").slice(0, 120);
  const geoCacheKey = `search:${normalizedQuery}`;
  const edgeCache = (globalThis as any).caches?.default as Cache | undefined;
  const cacheKey = new Request(`https://cache.bulao.internal/geo/search?q=${encodeURIComponent(normalizedQuery)}`);
  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey).catch(() => undefined);
    if (cached) {
      const cachedData = await cached.json().catch(() => null) as { results?: unknown[] } | null;
      if (cachedData && Array.isArray(cachedData.results)) {
        c.header("Cache-Control", "private, max-age=300");
        return ok(c, { results: cachedData.results });
      }
    }
  }
  const dbCached = await readGeoCache<{ results: unknown[] }>(c.env.DB, geoCacheKey);
  if (dbCached && Array.isArray(dbCached.results)) {
    c.header("Cache-Control", "private, max-age=300");
    return ok(c, { results: dbCached.results });
  }

  const pending = inFlightGeoLookups.get(geoCacheKey) as Promise<unknown[] | null> | undefined;
  if (pending) {
    const dedupedResults = await pending;
    c.header("Cache-Control", "private, max-age=300");
    return ok(c, { results: dedupedResults ?? [] });
  }

  await enforcePublicNominatimRateLimit(c.env.DB, geocoderBase);

  const fetchPromise = (async () => {
    const response = await fetch(
      `${geocoderBase}/search?q=${encodeURIComponent(
        normalizedQuery
      )}&countrycodes=in&format=jsonv2&addressdetails=1&limit=6`,
      {
        headers: {
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent": "BulaoApp/1.0 (contact@bulao.app)",
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) throw new Error("Failed to fetch location data");

    const data = (await response.json()) as Array<{
      name?: string;
      display_name?: string;
      lat?: string;
      lon?: string;
      osm_type?: string;
      osm_id?: number | string;
      address?: Record<string, string>;
    }>;
    if (!Array.isArray(data)) return [];

    const seen = new Set<string>();
    const results = data.flatMap((item) => {
      const address = item?.display_name?.trim().slice(0, 500);
      const latitude = Number(item?.lat);
      const longitude = Number(item?.lon);
      if (
        !address ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180 ||
        (latitude === 0 && longitude === 0)
      ) {
        return [];
      }
      const dedupeKey = `${latitude.toFixed(5)}:${longitude.toFixed(5)}:${address.toLowerCase()}`;
      if (seen.has(dedupeKey)) return [];
      seen.add(dedupeKey);
      return [{
        name: (item.name?.trim() || address.split(",")[0] || address).slice(0, 100),
        address,
        latitude,
        longitude,
        source: "search" as const,
        city: (item.address?.city ?? item.address?.town ?? item.address?.village)?.slice(0, 100) ?? null,
        placeId: item.osm_type && item.osm_id ? `osm:${item.osm_type}:${item.osm_id}` : null,
        osmType: item.osm_type === "node" || item.osm_type === "way" || item.osm_type === "relation" ? item.osm_type : undefined,
        osmId: Number.isFinite(Number(item.osm_id)) ? Number(item.osm_id) : undefined,
      }];
    });

    if (results.length > 0) {
      await writeGeoCache(c.env.DB, geoCacheKey, { results }, 7 * 86400);
      if (edgeCache) {
        await edgeCache.put(
          cacheKey,
          new Response(JSON.stringify({ results }), {
            headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
          }),
        ).catch(() => {});
      }
    }
    return results;
  })();

  inFlightGeoLookups.set(geoCacheKey, fetchPromise);
  try {
    const results = await fetchPromise;
    void recordUsage(c.env.DB, "nominatim", "search", true).catch(() => {});

    c.header("Cache-Control", "private, max-age=300");
    return ok(c, { results });
  } catch {
    void recordUsage(c.env.DB, "nominatim", "search", false).catch(() => {});
    throw new ApiError("GEOCODING_FAILED", 503, "Failed to search for location.");
  } finally {
    inFlightGeoLookups.delete(geoCacheKey);
  }
});

// Reverse geocode coordinates via Nominatim with rate limit, edge cache, & D1 cross-PoP cache
locations.get("/reverse-geocode", requireAuth, async (c) => {
  const lat = Number(c.req.query("lat"));
  const lon = Number(c.req.query("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
    throw new ApiError("VALIDATION_ERROR", 400, "Valid latitude and longitude are required.");
  }
  await rateLimit(c.env.DB, `geo-reverse:${c.get("userId")}`, 20, 60);
  const geocoderBase = (c.env.GEOCODER_BASE_URL || "https://nominatim.openstreetmap.org").replace(/\/+$/, "");

  const roundedLat = lat.toFixed(4);
  const roundedLon = lon.toFixed(4);
  const geoCacheKey = `reverse:${roundedLat}:${roundedLon}`;
  const edgeCache = (globalThis as any).caches?.default as Cache | undefined;
  const cacheKey = new Request(`https://cache.bulao.internal/geo/reverse?lat=${roundedLat}&lon=${roundedLon}`);
  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey).catch(() => undefined);
    if (cached) {
      const cachedData = await cached.json().catch(() => null) as { location?: unknown } | null;
      if (cachedData && "location" in cachedData) {
        c.header("Cache-Control", "private, max-age=300");
        return ok(c, { location: cachedData.location });
      }
    }
  }
  const dbCached = await readGeoCache<{ location: unknown }>(c.env.DB, geoCacheKey);
  if (dbCached && "location" in dbCached) {
    c.header("Cache-Control", "private, max-age=300");
    return ok(c, { location: dbCached.location });
  }

  const pendingReverse = inFlightGeoLookups.get(geoCacheKey) as Promise<unknown | null> | undefined;
  if (pendingReverse) {
    const location = await pendingReverse;
    c.header("Cache-Control", "private, max-age=300");
    return ok(c, { location });
  }

  await enforcePublicNominatimRateLimit(c.env.DB, geocoderBase);

  const reversePromise = (async () => {
    const response = await fetch(
      `${geocoderBase}/reverse?lat=${lat}&lon=${lon}&format=jsonv2&addressdetails=1`,
      {
        headers: {
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent": "BulaoApp/1.0 (contact@bulao.app)",
        },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) return null;

    const result = (await response.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    const address = result.address ?? {};
    const area = [address.neighbourhood, address.suburb, address.city_district, address.borough, address.village, address.town, address.city, address.county, address.state_district]
      .find((part) => typeof part === "string" && part.trim().length >= 2)?.trim().slice(0, 100);
    const readableAddress = result.display_name?.trim().slice(0, 500);
    if (!area || !readableAddress) return null;

    const city = address.city ?? address.town ?? address.village;
    const location = {
      area,
      address: readableAddress,
      latitude: lat,
      longitude: lon,
      city: city?.slice(0, 100) ?? null,
    };

    await writeGeoCache(c.env.DB, geoCacheKey, { location }, 30 * 86400);
    if (edgeCache) {
      await edgeCache.put(
        cacheKey,
        new Response(JSON.stringify({ location }), {
          headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400" },
        }),
      ).catch(() => {});
    }
    return location;
  })();

  inFlightGeoLookups.set(geoCacheKey, reversePromise);
  try {
    const location = await reversePromise;
    void recordUsage(c.env.DB, "nominatim", "reverse_geocode", true).catch(() => {});

    c.header("Cache-Control", "private, max-age=300");
    return ok(c, { location });
  } catch {
    void recordUsage(c.env.DB, "nominatim", "reverse_geocode", false).catch(() => {});
    throw new ApiError("GEOCODING_FAILED", 503, "Failed to resolve location.");
  } finally {
    inFlightGeoLookups.delete(geoCacheKey);
  }
});

// Saved addresses are returned most recently used first. GET never mutates them.
locations.get("/users/me/locations", requireAuth, async (c) => {
  const results = await c.env.DB.prepare(`SELECT ${savedFields} FROM user_locations
    WHERE user_id=? AND is_default=0 ORDER BY last_used_at DESC, created_at DESC, id DESC`)
    .bind(c.get("userId")).all<SavedPlace>();
  return ok(c, { locations: results.results });
});

const savedLocationSchema = selectedLocationSchema.extend({ label: z.enum(["Home", "Work", "Other"]) });
locations.post("/users/me/locations", requireAuth, async (c) => {
  const input = savedLocationSchema.parse(await c.req.json());
  const { selected } = await rememberLocation(c.env.DB, c.get("userId"), input, false);
  return ok(c, selected);
});

locations.patch("/users/me/locations/:id", requireAuth, async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const input = savedLocationSchema.parse(await c.req.json());
  const place = await drizzle(c.env.DB).select().from(userLocations)
    .where(and(eq(userLocations.id, id), eq(userLocations.userId, userId), eq(userLocations.isDefault, false))).get();
  if (!place) throw new ApiError("NOT_FOUND", 404, "Saved place not found.");
  const { selected } = await rememberLocation(c.env.DB, userId, input, false, id);
  return ok(c, selected);
});

locations.delete("/users/me/locations/:id", requireAuth, async (c) => {
  await drizzle(c.env.DB).delete(userLocations).where(and(
    eq(userLocations.id, c.req.param("id")), eq(userLocations.userId, c.get("userId")), eq(userLocations.isDefault, false)
  )).run();
  return ok(c, { success: true });
});

// Explicit work preferences never modify browsing history or provider coverage.
locations.get("/users/me/work-area", requireAuth, async (c) => {
  const preference = await drizzle(c.env.DB).select().from(workerLocationPreferences)
    .where(eq(workerLocationPreferences.userId, c.get("userId"))).get();
  return ok(c, { workArea: preference ?? null });
});
locations.put("/users/me/work-area", requireAuth, async (c) => {
  const input = workAreaSchema.parse(await c.req.json());
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `work-area-write:${userId}`, 30, 60);
  const workArea = { ...input, userId, updatedAt: Date.now() };
  await drizzle(c.env.DB).insert(workerLocationPreferences).values(workArea)
    .onConflictDoUpdate({ target: workerLocationPreferences.userId, set: workArea }).run();
  return ok(c, { workArea });
});
