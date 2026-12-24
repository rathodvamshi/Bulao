/**
 * Location Store
 *
 * Persists the user's selected location to secure storage via zustand persist
 * so it survives app restarts. Location-dependent pages validate this saved
 * selection before showing nearby content.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { secureStorage } from "./secureStorage";
import type { Location, LocationMetadata } from "@bulao/domain";
import type { SavedLocation } from "../api/locationApi";

interface LocationState {
  hydrated: boolean;
  /** Memory only: every fresh app launch requires an explicit location choice. */
  confirmedUserId: string | null;
  confirmForLaunch: (userId: string) => void;
  /** The active account whose selected location is currently shown. */
  activeUserId: string | null;
  /** Current selected location (never persisted without an account owner). */
  location: SelectedLocation | null;
  /** Account-scoped offline cache. */
  locationsByUser: Record<string, SelectedLocation>;
  /** A searched or detected candidate awaiting explicit confirmation */
  pendingLocation: SelectedLocation | null;
  /** Saved locations fetched from the backend (not persisted, re-fetched each session) */
  savedLocations: SavedLocation[];
  /** Whether the location selection sheet is visible */
  isLocationSheetVisible: boolean;

  setLocation: (location: SelectedLocation) => void;
  setLocationForUser: (userId: string, location: SelectedLocation) => void;
  setActiveUser: (userId: string | null) => void;
  setPendingLocation: (location: SelectedLocation | null) => void;
  clearLocation: () => void;
  setSavedLocations: (locations: SavedLocation[]) => void;
  setLocationSheetVisible: (visible: boolean) => void;
  setHydrated: (hydrated: boolean) => void;
}

export interface SelectedLocation extends Location, Partial<LocationMetadata> {
  address?: string;
  /** Stable saved-place association; absent for GPS and free-form selections. */
  savedLocationId?: string;
}

export function isValidLocation(value: unknown): value is SelectedLocation {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SelectedLocation>;
  return typeof candidate.area === "string" && candidate.area.trim().length >= 2 && candidate.area.trim().length <= 100 &&
    typeof candidate.latitude === "number" && Number.isFinite(candidate.latitude) && candidate.latitude >= -90 && candidate.latitude <= 90 &&
    typeof candidate.longitude === "number" && Number.isFinite(candidate.longitude) && candidate.longitude >= -180 && candidate.longitude <= 180 &&
    !(candidate.latitude === 0 && candidate.longitude === 0);
}

export const useLocation = create<LocationState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      confirmedUserId: null,
      confirmForLaunch: (userId) => set((state) => state.activeUserId === userId && isValidLocation(state.location) && state.location.address?.trim()
        ? { confirmedUserId: userId } : {}),
      activeUserId: null,
      location: null,
      locationsByUser: {},
      pendingLocation: null,
      savedLocations: [],
      isLocationSheetVisible: false,

      setLocation: (location) => {
        const { activeUserId, locationsByUser } = get();
        set({
          location,
          ...(activeUserId ? { locationsByUser: { ...locationsByUser, [activeUserId]: location } } : {}),
        });
      },
      setLocationForUser: (userId, location) => set((state) => ({
        locationsByUser: { ...state.locationsByUser, [userId]: location },
        ...(state.activeUserId === userId ? { location, pendingLocation: null } : {}),
      })),
      setActiveUser: (userId) => set((state) => ({
        activeUserId: userId,
        confirmedUserId: state.activeUserId === userId ? state.confirmedUserId : null,
        location: userId ? state.locationsByUser[userId] ?? null : null,
        pendingLocation: null,
        savedLocations: [],
        isLocationSheetVisible: false,
      })),
      setPendingLocation: (pendingLocation) => set({ pendingLocation }),
      clearLocation: () => set((state) => ({
        location: null,
        ...(state.activeUserId ? { locationsByUser: Object.fromEntries(Object.entries(state.locationsByUser).filter(([id]) => id !== state.activeUserId)) } : {}),
      })),
      setSavedLocations: (savedLocations) => set({ savedLocations }),
      setLocationSheetVisible: (isLocationSheetVisible) =>
        set({ isLocationSheetVisible }),
      setHydrated: (hydrated) => set({ hydrated }),
    }),
    {
      name: "bulao-location-v2",
      storage: createJSONStorage(() => secureStorage),
      // The prior global location had no account owner and cannot be trusted.
      // Persist only account-scoped values to prevent cross-account leakage.
      partialize: (state) => ({ locationsByUser: state.locationsByUser }),
      onRehydrateStorage: () => (state) => {
        if (state) state.setHydrated(true);
        else useLocation.getState().setHydrated(true);
      },
    }
  )
);
