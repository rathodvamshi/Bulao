import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, BackHandler, FlatList, Keyboard, KeyboardAvoidingView,
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { locationApi, type LocationSearchResult } from "../src/api/locationApi";
import { UniversalMap } from "../src/components/map/UniversalMap";
import { isValidLocation, useLocation } from "../src/store/location";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../src/auth";
import { LocationCoordinates } from "../src/components/LocationCoordinates";
import { type WorkArea } from "@bulao/domain";
import { isValidDetectableCoordinate, normalizeLongitude, reverseGeocodePoint } from "../src/utils/locationDetection";

export default function LocationSearch() {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ entry?: string; returnToOrigin?: string; editSavedPlace?: string; purpose?: string; radiusKm?: string; alertsEnabled?: string }>();
  const { session, user } = useAuth();
  const queryClient = useQueryClient();
  const workMode = params.purpose === "work";
  const workBase = queryClient.getQueryData<WorkArea | null>(["work-area", user?.id]);
  const [previewPin, setPreviewPin] = useState<{ latitude: number; longitude: number } | null>(null);
  const requestedRadius = Number(params.radiusKm);
  const workRadiusKm = Number.isFinite(requestedRadius) && requestedRadius >= 1 && requestedRadius <= 50 ? requestedRadius : 10;
  const pinRequestId = useRef(0);
  const [resolvingPin, setResolvingPin] = useState(false);
  useEffect(() => () => { pinRequestId.current += 1; }, []);
  const location = useLocation((state) => state.location);
  const savedLocations = useLocation((state) => state.savedLocations);
  const confirmedUserId = useLocation((state) => state.confirmedUserId);
  const entryMode = params.entry === "true" || confirmedUserId !== user?.id;
  const editedPlace = savedLocations.find((place) => place.id === params.editSavedPlace);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [selection, setSelection] = useState<LocationSearchResult | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const [dockHeight, setDockHeight] = useState(150);
  const savingRef = useRef(false);
  const inputRef = useRef<TextInput>(null);
  const [handoffPending, setHandoffPending] = useState(false);
  const handoffDispatched = useRef(false);
  const contentWidth = Math.min(width - 28, 560);

  useEffect(() => {
    if (!editedPlace) return;
    setSelection({ name: editedPlace.area, ...editedPlace });
    setQuery(editedPlace.area);
  }, [editedPlace?.id]);

  const runSearch = async (rawTerm: string) => {
    const term = rawTerm.trim();
    if (term.length < 3) {
      setResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    setShowResults(true);
    setSearchError(null);
    setSearching(true);
    try {
      const matches = await locationApi.searchLocation(term);
      setResults(matches);
    } catch {
      setSearchError("Couldn’t load places. Check your connection and retry.");
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (retry > 0 && query.trim().length >= 3) {
      void runSearch(query);
    }
  }, [retry]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => savingRef.current);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!handoffPending || handoffDispatched.current || confirmedUserId !== user?.id) return;
    handoffDispatched.current = true;
    router.replace("/(tabs)");
  }, [handoffPending, confirmedUserId, user?.id]);

  const goBack = () => {
    if (savingRef.current) return;
    if (router.canGoBack()) router.back();
    else router.replace(entryMode ? "/location-onboarding" : "/(tabs)");
  };

  const chooseResult = (item: LocationSearchResult) => {
    if (savingRef.current) return;
    if (!isValidLocation({ ...item, area: item.name }) || !item.address.trim()) {
      setSearchError("This place has an incomplete address. Choose another result.");
      return;
    }
    pinRequestId.current += 1;
    setResolvingPin(false);
    Keyboard.dismiss();
    setSelection(item);
    setPreviewPin(item);
    setQuery(item.name);
    setShowResults(false);
    setSaveError(null);
  };

  const choosePin = async (latitude: number, longitude: number) => {
    if (savingRef.current) return;
    if (!Number.isFinite(longitude)) return;
    longitude = normalizeLongitude(longitude);
    if (!isValidDetectableCoordinate(latitude, longitude)) return;
    setPreviewPin({ latitude, longitude });
    Keyboard.dismiss();
    const requestId = ++pinRequestId.current;
    setResolvingPin(true); setSelection(null); setShowResults(false); setSaveError(null);
    try {
      const resolved = await reverseGeocodePoint(latitude, longitude, { source: "manual" });
      if (requestId !== pinRequestId.current) return;
      if (!resolved) throw new Error("Couldn’t resolve this pin. Search for a nearby address or try another pin.");
      setSelection({ ...resolved, name: resolved.area, source: "manual" });
    } catch (error) {
      if (requestId === pinRequestId.current) setSaveError(error instanceof Error ? error.message : "Couldn’t resolve this pin.");
    } finally {
      if (requestId === pinRequestId.current) setResolvingPin(false);
    }
  };

  const confirm = async () => {
    if (savingRef.current || resolvingPin || !selection) return;
    if (!session?.token || !user?.id) {
      setSaveError("Sign in to save your location.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const candidate = {
        source: selection.source ?? "search", city: selection.city ?? null, placeId: selection.placeId ?? null,
        capturedAt: selection.capturedAt ?? null, accuracyMeters: selection.accuracyMeters ?? null,
        area: selection.name, address: selection.address,
        latitude: selection.latitude, longitude: selection.longitude,
      };
      if (!isValidLocation(candidate) || !candidate.address.trim()) throw new Error("Choose a complete address first.");
      if (workMode) {
        await locationApi.saveWorkArea({ ...candidate, radiusKm: workRadiusKm, enabled: params.alertsEnabled !== "false" }, session.token);
        await queryClient.invalidateQueries({ queryKey: ["work-area", user.id] });
        router.back();
        return;
      }
      if (params.editSavedPlace) {
        if (!editedPlace) throw new Error("This saved place no longer exists. Choose a new address.");
      }
      const saved = await locationApi.saveCurrentLocation({
        ...candidate,
        ...(editedPlace ? { editSavedPlaceId: editedPlace.id, label: editedPlace.label } : {}),
      }, session.token);
      if (!isValidLocation(saved) || !saved.address.trim()) throw new Error("Could not verify this address. Please retry.");
      const store = useLocation.getState();
      store.setLocationForUser(user.id, saved);
      store.setPendingLocation(null);
      store.setLocationSheetVisible(false);
      store.confirmForLaunch(user.id);
      if (entryMode) setHandoffPending(true);
      else if (params.returnToOrigin === "true") router.dismiss(2);
      else if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Couldn’t save this address. Please retry.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <UniversalMap
        latitude={selection?.latitude ?? previewPin?.latitude ?? (workMode ? workBase?.latitude : location?.latitude) ?? 20.5937}
        longitude={selection?.longitude ?? previewPin?.longitude ?? (workMode ? workBase?.longitude : location?.longitude) ?? 78.9629}
        locality={selection?.name ?? (workMode ? workBase?.area : location?.area) ?? "India"}
        zoomLevel={selection || previewPin ? 16 : (workMode ? workBase : location) ? 14 : 5}
        interactive
        tapToSelect={!saving}
        selectOnMapMove={false}
        onLocationSelect={(lat, lon) => void choosePin(lat, lon)}
        showZoomControls={false}
        androidLayerType="software"
        showMarker={Boolean(selection || previewPin || (workMode ? workBase : location))}
        style={StyleSheet.absoluteFillObject}
      />
      <View pointerEvents="none" style={[styles.attribution, { bottom: insets.bottom + dockHeight + 18 }]}>
        <Text style={styles.attributionText}>© OpenStreetMap contributors</Text>
      </View>
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]} pointerEvents="box-none">
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined} pointerEvents="box-none">
          <View style={[styles.topPanel, { width: contentWidth }]}>
            <View style={styles.header}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back to location options" disabled={saving} onPress={goBack} style={styles.backButton}>
                <Ionicons name="arrow-back" size={21} color="#176B58" />
              </Pressable>
              <View style={styles.copy}>
                <Text accessibilityRole="header" style={styles.title}>{workMode ? "Choose your work base" : "Search your location"}</Text>
                <Text style={styles.subtitle}>Search an address or tap the map</Text>
              </View>
            </View>
            <View style={styles.searchBar}>
              <Ionicons name="search-outline" size={20} color="#176B58" />
              <TextInput
                ref={inputRef}
                value={query}
                editable={!saving}
                onChangeText={(value) => {
                  pinRequestId.current += 1; setResolvingPin(false); setQuery(value); setShowResults(false); setResults([]); setSelection(null); setSaveError(null);
                }}
                onSubmitEditing={() => { void runSearch(query); }}
                onFocus={() => { if (!saving && results.length > 0) setShowResults(true); }}
                placeholder="Search for your address"
                placeholderTextColor="#71877A"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search for an address"
                style={styles.searchInput}
              />
              {searching ? <ActivityIndicator color="#176B58" size="small" /> : query.trim().length >= 3 ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Search places" disabled={saving} onPress={() => { void runSearch(query); }} style={styles.clearButton}>
                  <Ionicons name="arrow-forward-circle" size={22} color="#176B58" />
                </Pressable>
              ) : null}
              {!searching && query ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear search" disabled={saving} onPress={() => {
                  pinRequestId.current += 1; setResolvingPin(false); setQuery(""); setResults([]); setSelection(null); setShowResults(false); setSaveError(null); inputRef.current?.focus();
                }} style={styles.clearButton}>
                  <Ionicons name="close-circle" size={20} color="#71877A" />
                </Pressable>
              ) : null}
            </View>
            {showResults && query.trim().length >= 3 ? (
              <FlatList
                style={{ maxHeight: Math.min(height * 0.32, 280) }}
                data={results}
                keyExtractor={(item) => `${item.latitude}-${item.longitude}-${item.address}`}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.address}`} disabled={saving} onPress={() => chooseResult(item)} style={styles.result} android_ripple={{ color: "#EAF4EE" }}>
                    <Ionicons name="location-outline" size={20} color="#176B58" />
                    <View style={styles.copy}>
                      <Text style={styles.resultName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.address} numberOfLines={2}>{item.address}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#698675" />
                  </Pressable>
                )}
                ListEmptyComponent={
                  <View style={styles.searchState}>
                    <Text accessibilityLiveRegion="polite" style={styles.subtitle}>
                      {searching ? "Finding places…" : searchError ?? "No places found. Try a nearby landmark."}
                    </Text>
                    {searchError ? <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.retryButton}><Text style={styles.linkText}>Retry search</Text></Pressable> : null}
                  </View>
                }
              />
            ) : null}
          </View>
          <ScrollView
            style={[styles.dock, { width: contentWidth, maxHeight: height * 0.4 }]}
            contentContainerStyle={styles.dockContent}
            onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.selectedRow}>
              <View style={styles.pinBadge}><Ionicons name="location" size={21} color="#176B58" /></View>
              <View style={styles.copy}>
                <Text style={styles.eyebrow}>{workMode ? "WORK BASE" : selection?.source === "search" ? "SELECTED PLACE" : "SELECTED PIN"}</Text>
                <Text style={styles.selectedName} numberOfLines={2}>{selection?.name ?? (resolvingPin ? "Finding this address…" : "Choose a result or map pin")}</Text>
                <Text style={styles.address} numberOfLines={3}>{selection?.address ?? "Preview the map pin, then tap Done to use this address."}</Text>
                {selection ? <LocationCoordinates latitude={selection.latitude} longitude={selection.longitude} /> : null}
              </View>
            </View>
            {saveError ? <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Done, save and use selected location" accessibilityState={{ disabled: !selection || saving, busy: saving }} disabled={!selection || saving} onPress={() => void confirm()} style={[styles.doneButton, (!selection || saving) && styles.disabled]}>
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <><Text style={styles.doneText}>{workMode ? "Save work base" : "Done"}</Text><Ionicons name="checkmark" size={19} color="#FFFFFF" /></>}
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#E8F1EB" },
  safeArea: { flex: 1, zIndex: 10 },
  overlay: { flex: 1, alignItems: "center", justifyContent: "space-between", paddingVertical: 10, gap: 12 },
  topPanel: { padding: 12, borderRadius: 20, backgroundColor: "#FFFFFF", shadowColor: "#173C2D", shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 6, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#EFF7F2", alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  title: { color: "#173C2D", fontSize: 18, lineHeight: 24, fontWeight: "700" },
  subtitle: { color: "#587564", fontSize: 12, lineHeight: 18 },
  searchBar: { flexDirection: "row", alignItems: "center", paddingLeft: 12, borderRadius: 12, backgroundColor: "#F1F7F3", gap: 8 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 14, color: "#173C2D", paddingVertical: 12 },
  clearButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  result: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: "#EAF2ED" },
  resultName: { fontSize: 14, fontWeight: "600", color: "#173C2D" },
  address: { fontSize: 12, lineHeight: 18, color: "#63796C" },
  searchState: { padding: 14, gap: 6 },
  retryButton: { minHeight: 44, justifyContent: "center" },
  linkText: { fontSize: 13, color: "#176B58", fontWeight: "700" },
  dock: { overflow: "hidden", flexGrow: 0, flexShrink: 1, borderRadius: 20, backgroundColor: "#FFFFFF", elevation: 8, shadowColor: "#173C2D", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  dockContent: { padding: 16, gap: 16, backgroundColor: "#FFFFFF" },
  selectedRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  pinBadge: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#EAF5EE", alignItems: "center", justifyContent: "center" },
  eyebrow: { fontSize: 10, letterSpacing: 0.8, fontWeight: "700", color: "#50745E" },
  selectedName: { fontSize: 16, lineHeight: 22, fontWeight: "700", color: "#173C2D" },
  doneButton: { minHeight: 48, paddingVertical: 12, borderRadius: 13, backgroundColor: "#176B58", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  doneText: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
  disabled: { opacity: 0.45 },
  error: { fontSize: 12, lineHeight: 18, color: "#8D382C" },
  attribution: { position: "absolute", left: 14, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.9)" },
  attributionText: { fontSize: 9, color: "#476353" },
});
