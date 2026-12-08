import { Linking, Platform } from "react-native";
import * as Location from "expo-location";
import { validCoordinates } from "@bulao/domain";
import { locationApi, type AccountLocation } from "../api/locationApi";

export type LocationSettingsKind = "permission" | "device-location";

export type LocationFailureReason =
  | "PERMISSION_DENIED"
  | "PERMISSION_BLOCKED"
  | "SERVICES_DISABLED"
  | "TIMEOUT"
  | "UNAVAILABLE"
  | "GEOCODE_FAILED";

export interface DetectedLocation extends AccountLocation {
  area: string;
  address: string;
  latitude: number;
  longitude: number;
  source: "gps" | "manual";
  accuracyMeters: number | null;
  capturedAt: number;
  city: string | null;
  placeId: string | null;
}

export type DetectLocationResult =
  | { ok: true; location: DetectedLocation }
  | {
      ok: false;
      reason: LocationFailureReason;
      message: string;
      settingsAction?: LocationSettingsKind;
    };

export function isValidDetectableCoordinate(lat?: unknown, lon?: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    validCoordinates(lat, lon) &&
    !(lat === 0 && lon === 0)
  );
}

export function normalizeLongitude(longitude: number): number {
  return ((longitude + 180) % 360 + 360) % 360 - 180;
}

export async function openDeviceLocationSettings(kind?: LocationSettingsKind | null): Promise<void> {
  try {
    if (kind === "device-location" && Platform.OS === "android") {
      await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
    } else {
      await Linking.openSettings();
    }
  } catch {
    await Linking.openSettings().catch(() => {});
  }
}

function getOneLocationFix(timeoutMs: number): Promise<Location.LocationObject> {
  return new Promise((resolve, reject) => {
    let subscription: Location.LocationSubscription | null = null;
    let settled = false;
    const finish = (error?: Error, position?: Location.LocationObject) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      subscription?.remove();
      if (error) reject(error);
      else if (position) resolve(position);
      else reject(new Error("LOCATION_UNAVAILABLE"));
    };
    const timeoutId = setTimeout(() => finish(new Error("LOCATION_TIMEOUT")), timeoutMs);

    void Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 1_000, distanceInterval: 0 },
      (position) => finish(undefined, position),
      (reason) => finish(new Error(reason || "LOCATION_UNAVAILABLE")),
    )
      .then((watch) => {
        subscription = watch;
        if (settled) watch.remove();
      })
      .catch((error: unknown) => {
        finish(error instanceof Error ? error : new Error("LOCATION_UNAVAILABLE"));
      });
  });
}

function clampText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function dedupeAddressParts(parts: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of parts) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  return unique;
}

function extractAreaFromNativeGeo(
  geo: Location.LocationGeocodedAddress,
  preferredArea?: string,
): { area: string; address: string; city: string | null } {
  const city = geo.city?.trim() || null;
  const cityLower = city?.toLowerCase();

  // On Android/iOS in India, `district` holds the neighbourhood/sublocality
  // while `subregion` is often the administrative district; prefer the granular
  // locality before falling back to broader city/region labels.
  const areaCandidates = [
    preferredArea,
    geo.district,
    geo.subregion && geo.subregion.toLowerCase() !== cityLower ? geo.subregion : null,
    geo.street,
    geo.name,
    geo.city,
    geo.subregion,
    geo.region,
  ];
  const rawArea =
    areaCandidates.find((candidate) => {
      const trimmed = candidate?.trim();
      return Boolean(trimmed && trimmed.length >= 2 && trimmed.toLowerCase() !== cityLower);
    }) ??
    areaCandidates.find((candidate) => Boolean(candidate?.trim() && candidate!.trim().length >= 2)) ??
    "";

  const streetPart = [geo.streetNumber, geo.street].filter((p) => Boolean(p?.trim())).join(" ");
  const addressParts = dedupeAddressParts([
    geo.name,
    streetPart,
    geo.district,
    geo.subregion,
    geo.city,
    geo.region,
    geo.postalCode,
  ]);
  const rawAddress = addressParts.join(", ");

  return {
    area: clampText(rawArea, 100),
    address: clampText(rawAddress, 500),
    city: city ? clampText(city, 100) : null,
  };
}

/**
 * Resolve human-readable locality & street address for coordinates without
 * altering the caller's exact pin coordinates.
 */
export async function reverseGeocodePoint(
  latitude: number,
  longitude: number,
  options: {
    preferredArea?: string;
    source?: "gps" | "manual";
    accuracyMeters?: number | null;
    capturedAt?: number | null;
  } = {},
): Promise<DetectedLocation | null> {
  if (!isValidDetectableCoordinate(latitude, longitude)) return null;

  let area = "";
  let address = "";
  let city: string | null = null;
  let placeId: string | null = null;

  try {
    let geocodeTimeoutId: ReturnType<typeof setTimeout> | undefined;
    const results = await Promise.race([
      Location.reverseGeocodeAsync({ latitude, longitude }),
      new Promise<Location.LocationGeocodedAddress[]>((_, reject) => {
        geocodeTimeoutId = setTimeout(() => reject(new Error("GEOCODING_TIMEOUT")), 7_000);
      }),
    ]).finally(() => {
      if (geocodeTimeoutId) clearTimeout(geocodeTimeoutId);
    });

    const geo = results[0];
    if (geo) {
      const extracted = extractAreaFromNativeGeo(geo, options.preferredArea);
      area = extracted.area;
      address = extracted.address;
      city = extracted.city;
    }
  } catch {
    // Fall back to Nominatim below
  }

  if (area.length < 2 || address.length < 3) {
    const fallback = await locationApi.reverseGeocodeCoordinates(latitude, longitude).catch(() => null);
    if (fallback) {
      area = clampText(options.preferredArea?.trim() || fallback.area, 100);
      address = clampText(fallback.address, 500);
      city = fallback.city ? clampText(fallback.city, 100) : city;
      placeId = fallback.placeId ?? null;
    }
  }

  if (area.length < 2 || address.length < 3) {
    return null;
  }

  return {
    area,
    address,
    latitude,
    longitude,
    source: options.source ?? "manual",
    accuracyMeters: options.accuracyMeters ?? null,
    capturedAt: options.capturedAt ?? Date.now(),
    city,
    placeId,
  };
}

/**
 * Shared production GPS detection pipeline:
 * 1. Permission check/prompt
 * 2. Device location service check + Android network-provider prompt
 * 3. Fast cached fix -> Balanced current position -> watchPosition one-shot fallback
 * 4. Reverse geocoding with Nominatim fallback
 */
export async function detectCurrentLocation(): Promise<DetectLocationResult> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== "granted" && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }

    if (permission.status !== "granted") {
      const blocked = !permission.canAskAgain;
      return {
        ok: false,
        reason: blocked ? "PERMISSION_BLOCKED" : "PERMISSION_DENIED",
        settingsAction: "permission",
        message: blocked
          ? "Location permission is disabled for Bulao. Please enable it in device settings to detect your current area."
          : "Please allow location permission so Bulao can detect your nearby area automatically.",
      };
    }

    let servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled && Platform.OS === "android") {
      try {
        await Location.enableNetworkProviderAsync();
        await new Promise((resolve) => setTimeout(resolve, 400));
        servicesEnabled = await Location.hasServicesEnabledAsync();
      } catch {
        // User declined system prompt or unsupported device
      }
    }

    if (!servicesEnabled) {
      return {
        ok: false,
        reason: "SERVICES_DISABLED",
        settingsAction: "device-location",
        message: "Please turn on your device's Location (GPS) service to detect your current area.",
      };
    }

    let pos = await Location.getLastKnownPositionAsync({
      maxAge: 60_000,
      requiredAccuracy: 300,
    }).catch(() => null);

    if (!pos || !isValidDetectableCoordinate(pos.coords.latitude, pos.coords.longitude)) {
      let positionTimeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<never>((_, reject) => {
            positionTimeoutId = setTimeout(() => reject(new Error("LOCATION_TIMEOUT")), 10_000);
          }),
        ]);
      } catch {
        pos = await Location.getLastKnownPositionAsync({
          maxAge: 180_000,
          requiredAccuracy: 500,
        }).catch(() => null);
        if (!pos || !isValidDetectableCoordinate(pos.coords.latitude, pos.coords.longitude)) {
          pos = await getOneLocationFix(12_000);
        }
      } finally {
        if (positionTimeoutId) clearTimeout(positionTimeoutId);
      }
    }

    if (!pos || !isValidDetectableCoordinate(pos.coords.latitude, pos.coords.longitude)) {
      return {
        ok: false,
        reason: "UNAVAILABLE",
        message: "Your device did not return a valid position. Please try again or search manually.",
      };
    }

    const resolved = await reverseGeocodePoint(pos.coords.latitude, pos.coords.longitude, {
      source: "gps",
      accuracyMeters: pos.coords.accuracy ?? null,
      capturedAt: pos.timestamp ?? Date.now(),
    });

    if (!resolved) {
      return {
        ok: false,
        reason: "GEOCODE_FAILED",
        message: "We found your position but couldn’t resolve its address. Please search for your area.",
      };
    }

    return { ok: true, location: resolved };
  } catch (error) {
    const isTimeout = error instanceof Error && error.message === "LOCATION_TIMEOUT";
    return {
      ok: false,
      reason: isTimeout ? "TIMEOUT" : "UNAVAILABLE",
      message: isTimeout
        ? "GPS signal took too long to lock. Please try again or search manually."
        : "Couldn't detect your location. Check your device's GPS and try again, or search manually.",
    };
  }
}
