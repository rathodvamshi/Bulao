import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ExpoLocation from "expo-location";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { JobLocationV2, TeachingMode } from "@bulao/domain";
import {
  locationApi,
  type LocationSearchResult,
  type SavedLocation,
} from "../../../api/locationApi";
import { useAuth } from "../../../auth/AuthContext";
import { UniversalMap } from "../../../components/map/UniversalMap";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS, POST_JOB_LAYOUT } from "../tokens";
import { AnimatedPressable, triggerSmoothLayoutTransition } from "./AnimatedPressable";
import { SelectionChip } from "./SelectionChip";

type Props = {
  teachingMode: TeachingMode;
  location: JobLocationV2;
  onChange: (patch: Partial<JobLocationV2>) => void;
};

export function JobLocationSelector({ teachingMode, location, onChange }: Props) {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { strings } = usePostJobStrings();

  const [savedPlaces, setSavedPlaces] = useState<SavedLocation[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showMapPin, setShowMapPin] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LocationSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.token) return;
    let cancelled = false;
    void locationApi
      .getSavedLocations(session.token)
      .then((places) => {
        if (cancelled) return;
        setSavedPlaces(places);
        if (!location.area && places[0]) {
          const first = places[0];
          onChange({
            area: first.area,
            city: first.city || "",
            latitude: first.latitude,
            longitude: first.longitude,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);

  useEffect(() => {
    if (!pickerOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      setSearching(true);
      setPickerError(null);
      void locationApi
        .searchLocation(trimmed)
        .then((res) => {
          setSearchResults(res);
          setSearching(false);
        })
        .catch(() => {
          setSearching(false);
          setPickerError("Could not search locations right now.");
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, pickerOpen]);

  const handleUseGps = async () => {
    setDetectingGps(true);
    setPickerError(null);
    try {
      const perm = await ExpoLocation.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setDetectingGps(false);
        setPickerError("Location permission denied. Search your area above instead.");
        return;
      }
      const pos = await ExpoLocation.getCurrentPositionAsync({
        accuracy: ExpoLocation.Accuracy.Balanced,
      });
      const rev = await locationApi.reverseGeocodeCoordinates(
        pos.coords.latitude,
        pos.coords.longitude,
      );
      onChange({
        area: rev?.area || "Current area",
        city: rev?.city || "",
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      setDetectingGps(false);
      setPickerOpen(false);
    } catch {
      setDetectingGps(false);
      setPickerError("Unable to detect GPS location. Search by locality name instead.");
    }
  };

  const handleMapSelect = async (lat: number, lng: number) => {
    onChange({ latitude: lat, longitude: lng });
    try {
      const rev = await locationApi.reverseGeocodeCoordinates(lat, lng);
      if (rev?.area) {
        onChange({
          area: rev.area,
          city: rev.city || "",
          latitude: lat,
          longitude: lng,
        });
      }
    } catch {
      // Coordinates remain selected even without reverse geocode
    }
  };

  const isOnline = teachingMode === "online";
  const hasCoords = location.latitude !== 0 || location.longitude !== 0;

  return (
    <View style={styles.wrap}>
      {isOnline ? (
        <View style={styles.infoBanner}>
          <Ionicons name="videocam-outline" size={18} color={POST_JOB_COLORS.primaryDark} />
          <Text style={styles.infoText}>{strings.stage3.onlineNoAddressNote}</Text>
        </View>
      ) : null}

      {savedPlaces.length > 0 ? (
        <View style={styles.savedWrap}>
          {savedPlaces.slice(0, 4).map((loc, idx) => {
            const selected =
              location.area.trim().toLowerCase() === loc.area.trim().toLowerCase() &&
              Math.abs(location.latitude - loc.latitude) < 0.002;
            return (
              <SelectionChip
                key={`${loc.area}-${idx}`}
                label={loc.label || loc.area}
                selected={selected}
                iconName="location-outline"
                onPress={() =>
                  onChange({
                    area: loc.area,
                    city: loc.city || "",
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                  })
                }
              />
            );
          })}
        </View>
      ) : null}

      <AnimatedPressable
        onPress={() => {
          setShowMapPin(false);
          setPickerOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={
          location.area ? `${location.area}. ${strings.stage3.changeLocationBtn}` : strings.stage3.pickLocationBtn
        }
        scaleTo={0.985}
        style={[styles.pickerBtn, Boolean(location.area) && styles.pickerBtnFilled]}
      >
        <View style={[styles.pinCircle, Boolean(location.area) && styles.pinCircleFilled]}>
          <Ionicons
            name="location"
            size={20}
            color={location.area ? POST_JOB_COLORS.white : POST_JOB_COLORS.textSecondary}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={location.area ? styles.areaTitle : styles.areaPlaceholder} numberOfLines={2}>
            {location.area
              ? [location.area, location.city].filter(Boolean).join(", ")
              : strings.stage3.pickLocationBtn}
          </Text>
        </View>
        <View style={styles.changePill}>
          <Text style={styles.changeText}>
            {location.area ? strings.stage3.changeLocationBtn : "Select"}
          </Text>
        </View>
      </AnimatedPressable>

      {!isOnline ? (
        <View style={styles.addressFields}>
          <Text style={styles.fieldLabel}>{strings.stage3.exactAddressLabel}</Text>
          <TextInput
            value={location.address}
            onChangeText={(txt) => onChange({ address: txt })}
            placeholder={strings.stage3.exactAddressPlaceholder}
            placeholderTextColor={POST_JOB_COLORS.textMuted}
            maxLength={300}
            style={styles.input}
          />
          <TextInput
            value={location.landmark}
            onChangeText={(txt) => onChange({ landmark: txt })}
            placeholder={strings.stage3.landmarkPlaceholder}
            placeholderTextColor={POST_JOB_COLORS.textMuted}
            maxLength={150}
            style={styles.input}
          />
          <View style={styles.privacyBanner}>
            <Ionicons name="shield-checkmark" size={16} color={POST_JOB_COLORS.primary} />
            <Text style={styles.privacyText}>{strings.stage3.privacyHint}</Text>
          </View>
        </View>
      ) : null}

      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={[styles.modalRoot, { paddingTop: Math.max(insets.top, 14) }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{strings.stage3.locationSection}</Text>
            <Pressable
              onPress={() => setPickerOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={styles.doneBtn}
            >
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>

          <View style={styles.modalControls}>
            <View style={[styles.searchWrap, searchFocused && styles.searchWrapFocused]}>
              <Ionicons
                name="search"
                size={18}
                color={searchFocused ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
              />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="Search locality, colony, city..."
                placeholderTextColor={POST_JOB_COLORS.textMuted}
                style={styles.searchInput}
                autoCorrect={false}
              />
            </View>

            <View style={styles.quickActionRow}>
              <AnimatedPressable
                onPress={handleUseGps}
                disabled={detectingGps}
                accessibilityRole="button"
                scaleTo={0.97}
                style={styles.actionPill}
              >
                {detectingGps ? (
                  <ActivityIndicator size="small" color={POST_JOB_COLORS.primary} />
                ) : (
                  <Ionicons name="locate" size={18} color={POST_JOB_COLORS.primary} />
                )}
                <Text style={styles.actionPillText}>Use Current GPS</Text>
              </AnimatedPressable>

              {!isOnline ? (
                <AnimatedPressable
                  onPress={() => {
                    triggerSmoothLayoutTransition();
                    setShowMapPin((v) => !v);
                  }}
                  accessibilityRole="button"
                  scaleTo={0.97}
                  style={[
                    styles.actionPill,
                    showMapPin && styles.actionPillActive,
                  ]}
                >
                  <Ionicons name="map-outline" size={18} color={POST_JOB_COLORS.primary} />
                  <Text style={styles.actionPillText}>{showMapPin ? "Hide map" : "Pin on map"}</Text>
                </AnimatedPressable>
              ) : null}
            </View>

            {pickerError ? <Text style={styles.errorText}>{pickerError}</Text> : null}

            {showMapPin ? (
              <View style={styles.mapFrame}>
                <UniversalMap
                  latitude={hasCoords ? location.latitude : 17.385}
                  longitude={hasCoords ? location.longitude : 78.4867}
                  locality={location.area}
                  interactive
                  tapToSelect
                  showMarker
                  onLocationSelect={(lat, lng) => {
                    void handleMapSelect(lat, lng);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
          </View>

          {searching ? (
            <ActivityIndicator style={{ marginTop: 18 }} color={POST_JOB_COLORS.primary} />
          ) : (
            <FlatList
              data={searchResults}
              keyExtractor={(item, idx) => `${item.placeId ?? item.name ?? "loc"}-${idx}`}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 8 }}
              renderItem={({ item }) => (
                <AnimatedPressable
                  onPress={() => {
                    onChange({
                      area: item.name || item.city || "Selected Area",
                      city: item.city || "",
                      latitude: item.latitude,
                      longitude: item.longitude,
                    });
                    setPickerOpen(false);
                  }}
                  scaleTo={0.98}
                  style={styles.resultRow}
                >
                  <Ionicons name="location-outline" size={20} color={POST_JOB_COLORS.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.resultName}>
                      {item.name || item.city || "Location"}
                    </Text>
                    {item.address ? (
                      <Text style={styles.resultSub} numberOfLines={2}>
                        {item.address}
                      </Text>
                    ) : null}
                  </View>
                </AnimatedPressable>
              )}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderRadius: 12,
    padding: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13.5,
    color: POST_JOB_COLORS.primaryDark,
    lineHeight: 19,
  },
  savedWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pickerBtn: {
    minHeight: POST_JOB_LAYOUT.buttonHeight,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  pickerBtnFilled: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  pinCircle: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  pinCircleFilled: {
    backgroundColor: POST_JOB_COLORS.primary,
  },
  areaTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDeep,
  },
  areaPlaceholder: {
    fontSize: 15,
    color: POST_JOB_COLORS.textSecondary,
  },
  changePill: {
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  changeText: {
    fontSize: 13,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  addressFields: {
    gap: 8,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    paddingHorizontal: 14,
    fontSize: 15,
    color: POST_JOB_COLORS.textPrimary,
  },
  privacyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 2,
  },
  privacyText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "500",
    color: POST_JOB_COLORS.primaryDark,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: POST_JOB_COLORS.background,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  doneBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  doneText: {
    fontSize: 16,
    fontWeight: "700",
    color: POST_JOB_COLORS.primary,
  },
  modalControls: {
    padding: 16,
    gap: 10,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 12,
  },
  searchWrapFocused: {
    borderColor: POST_JOB_COLORS.primary,
  },
  searchInput: {
    flex: 1,
    fontSize: 15.5,
    color: POST_JOB_COLORS.textPrimary,
  },
  quickActionRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  actionPillActive: {
    borderColor: POST_JOB_COLORS.primary,
    borderWidth: 1.5,
  },
  actionPillText: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.primaryDark,
  },
  errorText: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.error,
  },
  mapFrame: {
    height: 240,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
  },
  resultName: {
    fontSize: 15.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  resultSub: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 2,
  },
});
