import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Screen, colors } from "../src/components/ui";
import { locationApi, type SavedLocation } from "../src/api/locationApi";
import { useAuth } from "../src/auth";
import { isValidLocation, useLocation, type SelectedLocation } from "../src/store/location";
import { LocationCoordinates } from "../src/components/LocationCoordinates";
import { detectCurrentLocation, openDeviceLocationSettings } from "../src/utils/locationDetection";

export default function LocationScreen() {
  const { session, user } = useAuth();
  const { location, savedLocations, setSavedLocations, setLocationForUser, setLocation, confirmForLaunch } = useLocation();
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const activeOp = useRef(false);

  const loadSavedPlaces = useCallback(async () => {
    if (!session?.token) return;
    const owner = useLocation.getState().activeUserId;
    setLoadingSaved(true);
    setSavedError(null);
    try {
      const places = await locationApi.getSavedLocations(session.token);
      if (useLocation.getState().activeUserId === owner) {
        setSavedLocations(places);
      }
    } catch {
      if (useLocation.getState().savedLocations.length === 0) {
        setSavedError("Couldn’t load your saved places right now.");
      }
    } finally {
      setLoadingSaved(false);
    }
  }, [session?.token, setSavedLocations]);

  useEffect(() => {
    void loadSavedPlaces();
  }, [loadSavedPlaces]);

  const applyAndReturn = async (candidate: SelectedLocation, savedLocationId?: string) => {
    if (activeOp.current || !isValidLocation(candidate) || !candidate.address?.trim()) return;
    const owner = useLocation.getState().activeUserId;
    activeOp.current = true;
    setSaving(true);
    setActionError(null);
    try {
      const saved = session?.token
        ? await locationApi.saveCurrentLocation({ ...candidate, address: candidate.address.trim() }, session.token)
        : candidate;
      if (useLocation.getState().activeUserId !== owner) return;
      const finalLoc: SelectedLocation = {
        ...saved,
        ...(savedLocationId && !saved.savedLocationId ? { savedLocationId } : {}),
      };
      if (user?.id) {
        setLocationForUser(user.id, finalLoc);
        confirmForLaunch(user.id);
      } else {
        setLocation(finalLoc);
      }
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save this location. Please retry.");
    } finally {
      activeOp.current = false;
      setSaving(false);
    }
  };

  const handleUseGps = async () => {
    if (activeOp.current || locating || saving) return;
    setLocating(true);
    setActionError(null);
    try {
      const detected = await detectCurrentLocation();
      if (!detected.ok) {
        setActionError(detected.message);
        if (detected.settingsAction) {
          Alert.alert(
            detected.settingsAction === "permission" ? "Location Permission Needed" : "Device Location Turned Off",
            detected.message,
            [
              { text: "Cancel", style: "cancel" },
              { text: "Open Settings", onPress: () => void openDeviceLocationSettings(detected.settingsAction) },
            ],
          );
        }
        return;
      }
      await applyAndReturn(detected.location);
    } finally {
      setLocating(false);
    }
  };

  const chooseSavedPlace = (place: SavedLocation) => {
    if (!isValidLocation(place) || !place.address?.trim()) {
      setActionError("This saved place is incomplete. Search for the area to continue.");
      return;
    }
    void applyAndReturn(
      {
        source: place.source,
        accuracyMeters: place.accuracyMeters,
        capturedAt: place.capturedAt,
        city: place.city,
        placeId: place.placeId,
        area: place.area,
        latitude: place.latitude,
        longitude: place.longitude,
        address: place.address,
      },
      place.id,
    );
  };

  const busy = locating || saving;

  return (
    <Screen back>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>SET YOUR AREA</Text>
        <Text style={styles.title}>Choose your location</Text>
        <Text style={styles.subtitle}>See nearby jobs, trusted people and services in the right place.</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use current location"
        disabled={busy}
        onPress={() => void handleUseGps()}
        style={({ pressed }) => [pressed && !busy && styles.pressed]}
      >
        <LinearGradient colors={["#0D5E45", "#0A4938"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.gpsCard}>
          <View style={styles.gpsIcon}>
            {busy ? <ActivityIndicator color="#D8E9A2" /> : <Ionicons name="navigate" size={20} color="#D8E9A2" />}
          </View>
          <View style={styles.gpsCopy}>
            <Text style={styles.gpsTitle}>{saving ? "Saving location…" : locating ? "Detecting location…" : "Use current location"}</Text>
            <Text style={styles.gpsSubtitle}>Detect your exact area automatically using GPS</Text>
          </View>
          <View style={styles.gpsAction}>
            <Ionicons name="arrow-forward" size={17} color="#0D5E45" />
          </View>
        </LinearGradient>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search for an area or address"
        disabled={busy}
        onPress={() => router.push({ pathname: "/location-search", params: { returnToOrigin: "true" } })}
        style={({ pressed }) => [styles.searchCard, pressed && !busy && styles.pressed]}
      >
        <View style={styles.searchIcon}><Ionicons name="search" size={18} color={colors.green} /></View>
        <View style={styles.searchCopy}>
          <Text style={styles.optionTitle}>Search or pick on map</Text>
          <Text style={styles.optionSubtitle}>City, neighbourhood, landmark or map pin</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color="#7C8C82" />
      </Pressable>

      {actionError ? (
        <View accessibilityRole="alert" style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={18} color="#176B58" />
          <Text style={styles.errorBannerText}>{actionError}</Text>
        </View>
      ) : null}

      <View style={styles.popularHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.popularTitle}>Saved places</Text>
          <Text style={styles.popularSubtitle}>Tap any recent address for one-tap selection</Text>
        </View>
        {location ? <Text style={styles.currentAreaBadge} numberOfLines={1}>{location.area}</Text> : null}
      </View>

      {loadingSaved && savedLocations.length === 0 ? (
        <View style={styles.loadingState}><ActivityIndicator color={colors.green} /><Text style={styles.loadingText}>Loading saved places…</Text></View>
      ) : savedError && savedLocations.length === 0 ? (
        <View style={styles.catalogError}>
          <Ionicons name="cloud-offline-outline" size={20} color="#73847A" />
          <Text style={styles.catalogErrorText}>{savedError}</Text>
          <Pressable accessibilityRole="button" onPress={() => void loadSavedPlaces()} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable>
        </View>
      ) : savedLocations.length === 0 ? (
        <View style={styles.catalogError}>
          <Ionicons name="bookmark-outline" size={20} color="#73847A" />
          <Text style={styles.catalogErrorText}>No saved places yet. Use GPS or search an address to save one.</Text>
        </View>
      ) : (
        <View style={styles.areaList}>
          {savedLocations.map((place) => {
            const selected = location?.savedLocationId
              ? location.savedLocationId === place.id
              : Boolean(location && location.latitude === place.latitude && location.longitude === place.longitude);
            return (
              <Pressable
                key={place.id}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: busy }}
                disabled={busy}
                onPress={() => chooseSavedPlace(place)}
                style={({ pressed }) => [styles.areaCard, selected && styles.areaCardSelected, pressed && !busy && styles.pressed]}
              >
                <View style={[styles.areaIcon, selected && styles.areaIconSelected]}>
                  <Ionicons name="location-outline" size={17} color={selected ? "#FFFFFF" : colors.green} />
                </View>
                <View style={styles.placeCopy}>
                  <Text style={styles.areaName} numberOfLines={1}>{place.area || place.label}</Text>
                  <Text style={styles.placeAddress} numberOfLines={2}>{place.address}</Text>
                  <LocationCoordinates latitude={place.latitude} longitude={place.longitude} />
                </View>
                {selected ? <Ionicons name="checkmark-circle" size={19} color={colors.green} /> : <Ionicons name="chevron-forward" size={16} color="#9AA79F" />}
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 5, marginBottom: 15 },
  eyebrow: { color: colors.green, fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  title: { color: colors.ink, fontSize: 23, lineHeight: 29, fontWeight: "800", letterSpacing: -0.55 },
  subtitle: { color: colors.muted, fontSize: 12, lineHeight: 17, maxWidth: 340 },
  gpsCard: { minHeight: 82, flexDirection: "row", alignItems: "center", gap: 11, padding: 14, borderRadius: 19, marginBottom: 10 },
  gpsIcon: { width: 43, height: 43, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1, borderColor: "rgba(216,233,162,0.2)" },
  gpsCopy: { flex: 1, minWidth: 0, gap: 3 },
  gpsTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  gpsSubtitle: { color: "#D1E2D9", fontSize: 10, lineHeight: 14 },
  gpsAction: { width: 29, height: 29, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#D8E9A2" },
  searchCard: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 11, padding: 12, marginBottom: 18, borderRadius: 17, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E3EBE5" },
  searchIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#E8F5EE" },
  searchCopy: { flex: 1, minWidth: 0, gap: 3 },
  optionTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  optionSubtitle: { color: colors.mutedLight, fontSize: 10, lineHeight: 14 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
  errorBanner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, marginBottom: 14, borderRadius: 14, backgroundColor: "#EAF5EE", borderWidth: 1, borderColor: "#BFDCCA" },
  errorBannerText: { flex: 1, fontSize: 12, lineHeight: 17, color: "#176B58", fontWeight: "600" },
  popularHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 9 },
  popularTitle: { color: colors.ink, fontSize: 14, fontWeight: "800" },
  popularSubtitle: { color: colors.mutedLight, fontSize: 10, marginTop: 2 },
  currentAreaBadge: { maxWidth: 130, color: colors.green, fontSize: 9, fontWeight: "800", backgroundColor: colors.greenLight, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10 },
  loadingState: { minHeight: 100, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  loadingText: { color: colors.mutedLight, fontSize: 11 },
  catalogError: { minHeight: 120, alignItems: "center", justifyContent: "center", gap: 7, padding: 16 },
  catalogErrorText: { color: colors.muted, fontSize: 11, textAlign: "center" },
  retryButton: { marginTop: 2, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 11, backgroundColor: colors.green },
  retryText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  areaList: { gap: 8, paddingBottom: 20 },
  areaCard: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 15, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5ECE7" },
  areaCardSelected: { borderColor: "#76A993", backgroundColor: "#F5FAF6" },
  areaIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.greenLight },
  areaIconSelected: { backgroundColor: colors.green },
  placeCopy: { flex: 1, minWidth: 0, gap: 2 },
  areaName: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  placeAddress: { color: colors.muted, fontSize: 11, lineHeight: 15 },
});
