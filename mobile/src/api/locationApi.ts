import { ApiError, api } from "./client";
import type { Location, LocationMetadata, WorkArea } from "@bulao/domain";
import { validCoordinates, workAreaSchema } from "@bulao/domain";
import { isValidLocation, useLocation } from "../store/location";

export interface SavedLocation extends Location, Partial<LocationMetadata> {
  id: string;
  label: "Home" | "Work" | "Other";
  address: string;
  isDefault: boolean;
  lastUsedAt?: number;
}

export interface AccountLocation extends Location, Partial<LocationMetadata> {
  address: string;
  savedLocationId?: string;
}

export interface LocationSearchResult extends Partial<LocationMetadata> {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  osmType?: "node" | "way" | "relation";
  osmId?: number;
}

const searchCache = new Map<string, { expiresAt: number; results: LocationSearchResult[] }>();
const reverseCache = new Map<string, { expiresAt: number; location: AccountLocation | null }>();
const GEO_CACHE_TTL_MS = 5 * 60_000;
const GEO_CACHE_MAX_ENTRIES = 50;

function pruneCache<T>(cache: Map<string, T>) {
  if (cache.size >= GEO_CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
}

export const locationApi = {
  getWorkArea: async (token: string): Promise<WorkArea | null> => {
    const owner = useLocation.getState().activeUserId;
    const result = await api<{ workArea: WorkArea | null }>("/users/me/work-area", undefined, "GET", token);
    if (useLocation.getState().activeUserId !== owner) throw new Error("Your account changed. Please reopen work settings.");
    if (result.workArea === null) return null;
    const parsed = workAreaSchema.safeParse(result.workArea);
    if (!parsed.success) throw new Error("Couldn’t verify your work area. Please retry.");
    return parsed.data;
  },
  saveWorkArea: async (workArea: WorkArea, token: string): Promise<WorkArea> => {
    const owner = useLocation.getState().activeUserId;
    const result = await api<{ workArea: WorkArea }>("/users/me/work-area", workArea, "PUT", token);
    if (useLocation.getState().activeUserId !== owner) throw new Error("Your account changed. Please reopen work settings.");
    const parsed = workAreaSchema.safeParse(result.workArea);
    if (!parsed.success) throw new Error("The location service couldn’t confirm your work area. Please retry.");
    return parsed.data;
  },
  getCurrentLocation: async (token: string): Promise<AccountLocation | null> => {
    const { location } = await api<{ location: AccountLocation | null }>("/users/me/location", undefined, "GET", token);
    return location;
  },

  saveCurrentLocation: async (location: AccountLocation & { editSavedPlaceId?: string; label?: SavedLocation["label"] }, token: string): Promise<AccountLocation> => {
    const owner = useLocation.getState().activeUserId;
    let response: { location: AccountLocation; locations: SavedLocation[] };
    try {
      response = await api<typeof response>("/users/me/location", location, "PUT", token);
    } catch (error) {
      if (error instanceof ApiError && (
        error.status === 405 ||
        (error.status === 404 && error.message === "This page could not be found.")
      )) {
        throw new Error("Location saving is temporarily unavailable. Please try again after the service is updated.");
      }
      throw error;
    }
    if (useLocation.getState().activeUserId !== owner) throw new Error("Your account changed. Please choose your location again.");
    if (!Array.isArray(response.locations) || !isValidLocation(response.location) || !response.location.address?.trim()) {
      throw new Error("The location service couldn’t confirm this address. Please try again shortly.");
    }
    // The server returns the canonical list after deduplication and LRU eviction.
    useLocation.getState().setSavedLocations(response.locations);
    return response.location;
  },

  reverseGeocodeCoordinates: async (latitude: number, longitude: number): Promise<AccountLocation | null> => {
    if (!validCoordinates(latitude, longitude)) return null;
    const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    const cached = reverseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.location;
    }
    const { location } = await api<{ location: AccountLocation | null }>(
      `/reverse-geocode?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}`,
    );
    pruneCache(reverseCache);
    reverseCache.set(cacheKey, { expiresAt: Date.now() + GEO_CACHE_TTL_MS, location: location ?? null });
    return location ?? null;
  },

  searchLocation: async (query: string): Promise<LocationSearchResult[]> => {
    const trimmed = query.trim().replace(/\s+/g, " ");
    if (trimmed.length < 3) return [];
    const cacheKey = trimmed.toLowerCase();
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.results;
    }
    const { results } = await api<{ results: LocationSearchResult[] }>(
      `/search?q=${encodeURIComponent(trimmed)}`,
    );
    const normalized = Array.isArray(results) ? results : [];
    pruneCache(searchCache);
    searchCache.set(cacheKey, { expiresAt: Date.now() + GEO_CACHE_TTL_MS, results: normalized });
    return normalized;
  },

  getSavedLocations: async (token: string): Promise<SavedLocation[]> => {
    const { locations } = await api<{ locations: SavedLocation[] }>(
      "/users/me/locations",
      undefined,
      "GET",
      token
    );
    return locations;
  },

  addSavedLocation: async (
    data: Omit<SavedLocation, "id" | "isDefault">,
    token: string
  ): Promise<SavedLocation> => {
    return api<SavedLocation>("/users/me/locations", data, "POST", token);
  },

  updateSavedLocation: async (
    id: string,
    data: Omit<SavedLocation, "id" | "isDefault">,
    token: string,
  ): Promise<SavedLocation> => {
    return api<SavedLocation>(`/users/me/locations/${id}`, data, "PATCH", token);
  },

  deleteSavedLocation: async (id: string, token: string): Promise<void> => {
    await api(`/users/me/locations/${id}`, undefined, "DELETE", token);
  },
};
