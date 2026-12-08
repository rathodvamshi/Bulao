/**
 * LocationSheet — Premium location selection modal & bottom sheet
 *
 * Provides instant GPS detection, address search, and saved place management
 * with responsive layout and confirmation workflows.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Alert,
  Pressable,
  Modal,
  Animated,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  Easing,
  PanResponder,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, usePathname } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useLocation, isValidLocation, type SelectedLocation } from "../store/location";
import { locationApi, type SavedLocation } from "../api/locationApi";
import { useAuth } from "../auth";
import { colors } from "./ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LocationCoordinates } from "./LocationCoordinates";
import {
  detectCurrentLocation,
  openDeviceLocationSettings,
  type LocationSettingsKind,
} from "../utils/locationDetection";

function getPlaceIcon(label?: string): keyof typeof Ionicons.glyphMap {
  const norm = (label || "").toLowerCase();
  if (norm.includes("home")) return "home";
  if (norm.includes("work") || norm.includes("office")) return "briefcase";
  return "bookmark";
}

export function LocationSheet({
  mandatory = false,
  onConfirmed,
  isConfirming = false,
  confirmationError = null,
}: {
  mandatory?: boolean;
  onConfirmed?: (location: SelectedLocation) => void | Promise<void>;
  isConfirming?: boolean;
  confirmationError?: string | null;
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheetWidth = Math.min(windowWidth - (windowWidth >= 600 ? 48 : 0), 560);
  const sheetHeight = Math.max(0, Math.min(windowHeight - insets.top - 16, 740));

  const {
    activeUserId,
    savedLocations,
    setSavedLocations,
    setLocation,
    setLocationForUser,
    pendingLocation,
    setPendingLocation,
    isLocationSheetVisible,
    setLocationSheetVisible,
  } = useLocation();

  const [isLocating, setIsLocating] = useState(false);
  const [isConfirmingLocation, setIsConfirmingLocation] = useState(false);
  const [isManagingSavedPlace, setIsManagingSavedPlace] = useState(false);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const [savedLoadError, setSavedLoadError] = useState<string | null>(null);
  const [savedFetchTick, setSavedFetchTick] = useState(0);
  const [placeToDelete, setPlaceToDelete] = useState<SavedLocation | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [settingsAction, setSettingsAction] = useState<LocationSettingsKind | null>(null);
  const [leavingForManualSearch, setLeavingForManualSearch] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [locationHydrated, setLocationHydrated] = useState(useLocation.persist.hasHydrated());

  const locationRequestActive = useRef(false);
  const accountLocationSaveActive = useRef(false);
  const { status, session, user } = useAuth();
  const pathname = usePathname();
  const isBusy = isLocating || isConfirmingLocation || isConfirming || isManagingSavedPlace;

  // Animation values for smooth in-and-out flow
  const translateY = useRef(new Animated.Value(sheetHeight)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const isClosingRef = useRef(false);

  const animateIn = useCallback((instant = false) => {
    translateY.stopAnimation();
    backdropOpacity.stopAnimation();
    isClosingRef.current = false;
    setMounted(true);
    translateY.setValue(instant ? 0 : sheetHeight);
    backdropOpacity.setValue(instant ? 1 : 0);

    if (instant) return;

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 28,
        mass: 0.8,
        stiffness: 260,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [translateY, backdropOpacity, sheetHeight]);

  const animateOut = useCallback(
    (onComplete?: () => void) => {
      if (isClosingRef.current) return;
      translateY.stopAnimation();
      backdropOpacity.stopAnimation();
      isClosingRef.current = true;

      Animated.parallel([
        Animated.timing(translateY, {
          toValue: sheetHeight,
          duration: 240,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setMounted(false);
          setLocationSheetVisible(false);
          isClosingRef.current = false;
          onComplete?.();
        }
      });
    },
    [translateY, backdropOpacity, setLocationSheetVisible, sheetHeight]
  );

  const locationFromStore = useLocation((s) => s.location);
  const requiredGateVisible = mandatory && !leavingForManualSearch;
  const shouldBeVisible = mandatory ? !leavingForManualSearch : isLocationSheetVisible;

  useEffect(() => {
    if (shouldBeVisible) {
      if (!mounted || isClosingRef.current) {
        animateIn(false);
      }
    } else if (mounted && !isClosingRef.current) {
      animateOut();
    }
  }, [shouldBeVisible, animateIn, animateOut, mounted]);

  useEffect(() => {
    const unsubscribe = useLocation.persist.onFinishHydration(() => setLocationHydrated(true));
    if (useLocation.persist.hasHydrated()) setLocationHydrated(true);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (pathname === "/location-onboarding") {
      setLeavingForManualSearch(false);
    }
  }, [pathname]);

  // Fetch saved locations when authenticated
  useEffect(() => {
    if (!shouldBeVisible || status !== "authenticated" || !session?.token) return;
    let active = true;
    const snapshot = useLocation.getState();
    setIsLoadingSaved(true);
    setSavedLoadError(null);
    locationApi
      .getSavedLocations(session.token)
      .then((places) => {
        const current = useLocation.getState();
        if (active && current.activeUserId === snapshot.activeUserId && current.savedLocations === snapshot.savedLocations) {
          setSavedLocations(places);
        }
      })
      .catch(() => {
        if (active && useLocation.getState().savedLocations.length === 0) {
          setSavedLoadError("Couldn’t load your saved places right now.");
        }
      })
      .finally(() => {
        if (active) setIsLoadingSaved(false);
      });
    return () => { active = false; };
  }, [shouldBeVisible, activeUserId, status, session?.token, setSavedLocations, savedFetchTick]);

  const dismiss = useCallback(
    (onComplete?: () => void, allowRequiredFlow = false) => {
      if ((mandatory || isBusy) && !allowRequiredFlow) return;
      animateOut(onComplete);
    },
    [animateOut, mandatory, isBusy]
  );

  // Rebuild gesture callbacks when layout or interaction state changes.
  const panResponder = useMemo(() => {
    const restore = () => Animated.spring(translateY, {
      toValue: 0, damping: 22, stiffness: 240, useNativeDriver: true,
    }).start();
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        !mandatory && !isBusy && gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderMove: (_, gesture) => translateY.setValue(Math.max(0, gesture.dy)),
      onPanResponderRelease: (_, gesture) => {
        if (!mandatory && !isBusy && (gesture.dy > 80 || gesture.vy > 0.5)) dismiss();
        else restore();
      },
      onPanResponderTerminate: restore,
    });
  }, [dismiss, isBusy, mandatory, translateY]);

  const applyLocation = async (candidate: SelectedLocation, savedLocationId?: string) => {
    if (!isValidLocation(candidate) || !candidate.address?.trim()) return;
    if (isConfirming || isManagingSavedPlace || isConfirmingLocation || accountLocationSaveActive.current) return;

    const owner = useLocation.getState().activeUserId;
    accountLocationSaveActive.current = true;
    setIsConfirmingLocation(true);
    setLocationError(null);
    setPendingLocation(null);

    try {
      if (onConfirmed) {
        await onConfirmed({ ...candidate, ...(savedLocationId ? { savedLocationId } : {}) });
        animateOut();
        return;
      }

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
      } else {
        setLocation(finalLoc);
      }
      setLocationError(null);
      dismiss(() => {
        setIsConfirmingLocation(false);
        accountLocationSaveActive.current = false;
      }, true);
    } catch (error) {
      setLocationError(error instanceof Error ? error.message : "Could not save this location. Please try again.");
      setIsConfirmingLocation(false);
      accountLocationSaveActive.current = false;
    }
  };

  const handleUseCurrentLocation = async () => {
    if (locationRequestActive.current || isBusy) return;
    locationRequestActive.current = true;
    setIsLocating(true);
    setLocationError(null);
    setSettingsAction(null);

    try {
      const detected = await detectCurrentLocation();
      if (!detected.ok) {
        setSettingsAction(detected.settingsAction ?? null);
        setLocationError(detected.message);
        if (detected.settingsAction === "permission") {
          Alert.alert("Location Permission Needed", detected.message, [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => void openDeviceLocationSettings("permission") },
          ]);
        } else if (detected.settingsAction === "device-location") {
          Alert.alert("Device Location Turned Off", detected.message, [
            { text: "Cancel", style: "cancel" },
            { text: "Turn On", onPress: () => void openDeviceLocationSettings("device-location") },
          ]);
        }
        return;
      }

      if (!isValidLocation(detected.location)) {
        setLocationError("We couldn't verify that location. Try again or search manually.");
        return;
      }

      await applyLocation(detected.location);
    } finally {
      locationRequestActive.current = false;
      setIsLocating(false);
    }
  };

  const confirmDeletePlace = async () => {
    if (!placeToDelete || isManagingSavedPlace) return;
    setIsManagingSavedPlace(true);
    setDeleteError(null);
    const owner = useLocation.getState().activeUserId;
    try {
      if (session?.token) {
        await locationApi.deleteSavedLocation(placeToDelete.id, session.token);
      }
      const latest = useLocation.getState();
      if (latest.activeUserId !== owner) return;
      setSavedLocations(latest.savedLocations.filter((item) => item.id !== placeToDelete.id));
      // Deleting history does not clear the active discovery area.
      if (latest.location?.savedLocationId === placeToDelete.id) {
        setLocation({ ...latest.location, savedLocationId: undefined });
      }
      setPlaceToDelete(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Couldn't delete this place. Please try again.");
    } finally {
      setIsManagingSavedPlace(false);
    }
  };

  useEffect(() => {
    if (shouldBeVisible && pendingLocation && isValidLocation(pendingLocation) && pendingLocation.address?.trim()) {
      void applyLocation(pendingLocation);
    }
  }, [shouldBeVisible, pendingLocation]);

  useEffect(() => {
    if (confirmationError) accountLocationSaveActive.current = false;
  }, [confirmationError]);

  if (!mounted && !isLocationSheetVisible && !requiredGateVisible) {
    return null;
  }

  return (
    <Modal
      visible={mounted || isLocationSheetVisible || requiredGateVisible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {
        if (placeToDelete) {
          if (!isManagingSavedPlace) setPlaceToDelete(null);
        } else dismiss();
      }}
    >
      {/* Animated Fade Backdrop */}
      <Animated.View style={[styles.backdropWrap, { opacity: backdropOpacity }]}>
        <Pressable accessible={false} disabled={mandatory || isBusy} style={styles.backdrop} onPress={() => dismiss()} />
      </Animated.View>

      {/* Main Sheet Container */}
      <Animated.View
        accessibilityViewIsModal={!placeToDelete}
        accessibilityElementsHidden={Boolean(placeToDelete)}
        importantForAccessibility={placeToDelete ? "no-hide-descendants" : "auto"}
        style={[
          styles.sheet,
          requiredGateVisible && styles.requiredScreen,
          {
            width: sheetWidth,
            left: (windowWidth - sheetWidth) / 2,
            maxHeight: sheetHeight,
            paddingHorizontal: windowWidth < 360 ? 16 : 20,
            paddingTop: mandatory ? 12 : 6,
            paddingBottom: Math.max(insets.bottom, 12),
            transform: [{ translateY }],
          },
        ]}
      >
        {!mandatory ? (
          <View {...panResponder.panHandlers} style={styles.dragHandleArea}>
            <View style={styles.handle} />
          </View>
        ) : null}

        <LinearGradient colors={["#DDF3E7", "#F3F8F5"]} style={styles.intro}>
          <View accessible={false} style={styles.heroArtwork}>
            <View style={styles.heroHalo} />
            <Ionicons name="location" size={56} color="#17805B" />
            <View style={styles.heroShadow} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {settingsAction === "device-location" ? "Turn on your location" : "Choose your location"}
          </Text>
          <Text style={styles.helperText}>Find nearby jobs, people and services.</Text>
          {!requiredGateVisible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close location selector"
              onPress={() => dismiss()}
              disabled={isBusy}
              accessibilityState={{ disabled: isBusy }}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={18} color="#176B58" />
            </Pressable>
          ) : null}
        </LinearGradient>

        {!locationHydrated && requiredGateVisible ? (
          <View style={styles.gateLoading}>
            <ActivityIndicator size="large" color={colors.green} />
            <Text style={styles.gateLoadingText}>Checking your saved location…</Text>
          </View>
        ) : isConfirming && requiredGateVisible ? (
          <View style={styles.gateLoading}>
            <ActivityIndicator size="large" color={colors.green} />
            <Text style={styles.gateLoadingText}>Saving your location…</Text>
          </View>
        ) : (
          <ScrollView
            style={styles.optionsScrollView}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.optionsContent}
          >
            {/* Action 1: Use Current Location */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Use current location"
              accessibilityState={{
                disabled: isBusy,
                busy: isLocating || isConfirmingLocation,
              }}
              onPress={() => void handleUseCurrentLocation()}
              disabled={isBusy}
              style={({ pressed }) => [pressed && !isLocating && styles.optionPressed]}
            >
              <View style={styles.currentLocationCard}>
                <View style={styles.currentLocationIcon}>
                  <Ionicons name="locate-outline" size={22} color="#17805B" />
                </View>
                <View style={styles.currentLocationCopy}>
                  <Text style={styles.currentLocationTitle}>Use current location</Text>
                  <Text style={styles.currentLocationSub}>
                    {isConfirmingLocation ? "Saving your location…" : isLocating ? "Finding your nearby area…" : "Detect your area automatically"}
                  </Text>
                </View>
                <View style={styles.currentLocationAction}>
                  {isLocating || isConfirmingLocation ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.currentLocationActionText}>Use GPS</Text>
                  )}
                </View>
              </View>
            </Pressable>

            {/* In-sheet Location Error / Settings Prompt */}
            {locationError ? (
              <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.locationErrorCard}>
                <Ionicons name="alert-circle-outline" size={20} color="#176B58" />
                <View style={styles.locationErrorCopy}>
                  <Text style={styles.locationErrorText}>{locationError}</Text>
                  {settingsAction ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void openDeviceLocationSettings(settingsAction)}
                      style={styles.settingsLinkBtn}
                    >
                      <Text style={styles.settingsLink}>
                        {settingsAction === "device-location" ? "Open Location Settings" : "Open App Settings"}
                      </Text>
                      <Ionicons name="chevron-forward" size={13} color={colors.green} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            {confirmationError ? (
              <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.locationErrorCard}>
                <Ionicons name="alert-circle-outline" size={20} color="#176B58" />
                <Text style={styles.locationErrorText}>{confirmationError}</Text>
              </View>
            ) : null}

            {/* Action 3: Saved Places Section */}
            <View style={styles.savedSection}>
              <View style={styles.savedHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>Select your address</Text>
                </View>
                {savedLocations.length > 2 ? (
                  <View style={styles.savedCountPill}>
                    <Text style={styles.savedCountPillText}>{savedLocations.length} saved · Scroll</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.savedGroup}>
              {isLoadingSaved && savedLocations.length === 0 ? (
                <View style={styles.savedListScroll}>
                  {[0, 1].map((idx) => (
                    <View key={idx} style={[styles.skeletonCard, idx === 1 && { borderBottomWidth: 0 }]}>
                      <View style={styles.skeletonIcon} />
                      <View style={styles.savedCardCopy}>
                        <View style={styles.skeletonLineLg} />
                        <View style={styles.skeletonLineSm} />
                      </View>
                    </View>
                  ))}
                </View>
              ) : savedLoadError && savedLocations.length === 0 ? (
                <View style={styles.emptySaved}>
                  <View style={styles.emptySavedHeader}>
                    <View style={styles.emptySavedIcon}>
                      <Ionicons name="cloud-offline-outline" size={17} color="#6C7D72" />
                    </View>
                    <Text style={styles.emptySavedText}>{savedLoadError}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSavedFetchTick((n) => n + 1)}
                    style={[styles.settingsLinkBtn, { paddingLeft: 38 }]}
                  >
                    <Text style={styles.settingsLink}>Retry</Text>
                    <Ionicons name="refresh" size={13} color={colors.green} />
                  </Pressable>
                </View>
              ) : savedLocations.length > 0 ? (
                <ScrollView
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={savedLocations.length > 2}
                  style={styles.savedListScroll}
                  contentContainerStyle={styles.savedListContent}
                >
                {savedLocations.map((loc, index) => {
                  const selected = locationFromStore?.savedLocationId
                    ? locationFromStore.savedLocationId === loc.id
                    : Boolean(
                        locationFromStore &&
                          locationFromStore.latitude === loc.latitude &&
                          locationFromStore.longitude === loc.longitude
                      );
                  const iconName = getPlaceIcon(loc.label);
                  const isLast = index === savedLocations.length - 1;

                  return (
                    <View
                      key={loc.id}
                      style={[
                        styles.savedCard,
                        isLast && { borderBottomWidth: 0 },
                        selected && styles.savedCardSelected,
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Select saved ${loc.label || "place"} location: ${loc.area || loc.address}`}
                        accessibilityState={{ selected, disabled: isBusy }}
                        disabled={isBusy}
                        onPress={() => {
                          if (!isValidLocation(loc) || !loc.address?.trim()) {
                            setLocationError("This saved place is incomplete. Search for the area to continue.");
                            return;
                          }
                          const candidate: SelectedLocation = {
                            source: loc.source, accuracyMeters: loc.accuracyMeters, capturedAt: loc.capturedAt,
                            city: loc.city, placeId: loc.placeId,
                            area: loc.area,
                            latitude: loc.latitude,
                            longitude: loc.longitude,
                            address: loc.address,
                          };
                          void applyLocation(candidate, loc.id);
                        }}
                        style={styles.savedSelect}
                        android_ripple={{ color: "#E8F0EC" }}
                      >
                        <View style={styles.savedSelectRow}>
                          {/* Left: Icon Badge with Distinct Theme */}
                          <View style={styles.savedIconBadge}>
                            <Ionicons name={iconName} size={18} color="#17805B" />
                          </View>

                          {/* Middle: Title & Address */}
                          <View style={styles.savedCardCopy}>
                            <View style={styles.savedCardTitleRow}>
                              <Text style={styles.savedAreaName} numberOfLines={1}>
                                {loc.area || loc.label}
                              </Text>
                              {selected ? (
                                <View style={styles.currentBadge}>
                                  <View style={styles.currentBadgeDot} />
                                  <Text style={styles.currentBadgeText}>CURRENT</Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={styles.savedAddressText} numberOfLines={2}>
                              {loc.address || loc.area}
                            </Text>
                            <LocationCoordinates latitude={loc.latitude} longitude={loc.longitude} />
                          </View>
                        </View>
                      </Pressable>
                      {/* Keep selection and deletion as separate accessible controls. */}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete saved place ${loc.area || loc.label}`}
                        disabled={isBusy}
                        accessibilityState={{ disabled: isBusy }}
                        onPress={() => {
                          setDeleteError(null);
                          setPlaceToDelete(loc);
                        }}
                        style={styles.deleteBtn}
                        android_ripple={{ color: "#E5F3EB", borderless: true }}
                      >
                        <Ionicons name="trash-outline" size={16} color="#176B58" />
                      </Pressable>
                    </View>
                  );
                })}
                </ScrollView>
              ) : (
                <View style={styles.emptySaved}>
                  <View style={styles.emptySavedHeader}>
                    <View style={styles.emptySavedIcon}>
                      <Ionicons name="bookmark-outline" size={17} color="#6C7D72" />
                    </View>
                    <Text style={styles.emptySavedText}>No saved places yet</Text>
                  </View>
                  <Text style={styles.emptySavedSub}>Save Home or Work for fast one-tap selection.</Text>
                </View>
              )}

            {/* Action 2: Search an Area */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search by area or address"
              disabled={isBusy}
              accessibilityState={{ disabled: isBusy }}
              onPress={() => {
                setLocationError(null);
                if (requiredGateVisible) setLeavingForManualSearch(true);
                dismiss(
                  () => router.push({ pathname: "/location-search", params: mandatory ? { entry: "true" } : {} }),
                  true
                );
              }}
              style={styles.searchLocationPressable}
            >
              <View style={styles.searchLocationCard}>
                <Ionicons name="search-outline" size={20} color="#176B58" />
                <Text style={styles.optionTitle}>Search your location</Text>
              </View>
            </Pressable>

              </View>
            </View>
          </ScrollView>
        )}
      </Animated.View>

      {/* Dedicated Confirmation Dialog for Delete Saved Place */}
      {placeToDelete ? (
        <View style={styles.confirmBackdrop}>
          <Pressable
            accessibilityLabel="Close confirmation"
            style={StyleSheet.absoluteFill}
            onPress={() => !isManagingSavedPlace && setPlaceToDelete(null)}
          />
          <ScrollView style={{ flexGrow: 0, maxHeight: Math.max(0, windowHeight - insets.top - insets.bottom - 32), width: "100%", maxWidth: 360 }} contentContainerStyle={styles.confirmCard} accessibilityViewIsModal>
            <View style={styles.confirmIconWrap}>
              <Ionicons name="trash-outline" size={24} color="#176B58" />
            </View>
            <Text accessibilityRole="header" style={styles.confirmTitle}>Delete saved place?</Text>
            <Text style={styles.confirmMessage}>
              "{placeToDelete.area || placeToDelete.label}" will be permanently removed from your saved places.
            </Text>
            {deleteError ? (
              <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.deleteError}>{deleteError}</Text>
            ) : null}
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel delete"
                disabled={isManagingSavedPlace}
                onPress={() => setPlaceToDelete(null)}
                style={styles.confirmCancelBtn}
              >
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm delete saved place"
                disabled={isManagingSavedPlace}
                onPress={() => void confirmDeletePlace()}
                style={styles.confirmDeleteBtn}
              >
                {isManagingSavedPlace ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmDeleteText}>Delete</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  heroArtwork: {
    height: 65,
    width: 92,
    alignItems: "center",
    justifyContent: "center",
  },
  heroHalo: {
    position: "absolute",
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#CDEBDA",
  },
  heroShadow: {
    width: 26,
    height: 4,
    borderRadius: 13,
    backgroundColor: "#BCDCCB",
  },
  currentLocationActionText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  savedGroup: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E0EDE5",
  },
  backdropWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(10, 25, 18, 0.52)",
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    position: "absolute",
    bottom: 0,
    backgroundColor: "#F3F8F5",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    shadowColor: "#0D2B20",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 20,
  },
  requiredScreen: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowOpacity: 0.22,
    elevation: 24,
    justifyContent: "flex-start",
    overflow: "hidden",
  },
  dragHandleArea: {
    width: "100%",
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  handle: {
    width: 44,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: "#D3DFD8",
  },
  intro: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: 18,
    paddingHorizontal: 32,
    borderRadius: 20,
    marginBottom: 14,
    gap: 5,
  },
  title: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: "700",
    color: "#153D2C",
    textAlign: "center",
  },
  helperText: {
    color: "#567363",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  closeBtn: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  optionPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  optionsScrollView: {
    flexGrow: 0,
    flexShrink: 1,
  },
  optionsContent: {
    paddingBottom: 8,
  },
  gateLoading: {
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  gateLoadingText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },

  /* Current Location Card */
  currentLocationCard: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    marginBottom: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E0EDE5",
  },
  currentLocationIcon: {
    width: 32,
    height: 36,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  currentLocationCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  currentLocationTitle: {
    color: "#173C2D",
    fontSize: 14,
    fontWeight: "700",
  },
  currentLocationSub: {
    color: "#567363",
    fontSize: 12,
    lineHeight: 17,
  },
  currentLocationAction: {
    minHeight: 36,
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#17805B",
  },

  /* Error Card */
  locationErrorCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#EAF5EE",
    borderWidth: 1,
    borderColor: "#BFDCCA",
  },
  locationErrorCopy: {
    flex: 1,
    gap: 6,
  },
  locationErrorText: {
    flexShrink: 1,
    color: "#245C45",
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "500",
  },
  settingsLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    minHeight: 44,
    paddingVertical: 8,
  },
  settingsLink: {
    color: colors.green,
    fontSize: 14,
    fontWeight: "700",
  },

  /* Search Area Card */
  searchLocationPressable: {
    marginTop: 4,
    borderRadius: 12,
  },
  searchLocationCard: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CFDFD5",
    backgroundColor: "#FAFDFB",
  },
  optionTitle: {
    flexShrink: 1,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    color: "#173C2D",
  },
  optionSub: {
    fontSize: 13,
    lineHeight: 19,
    color: "#6B7A6C",
  },

  /* Saved Places Section */
  savedSection: {
    gap: 8,
  },
  savedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 12,
    flexWrap: "wrap",
  },
  savedCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "#E4F1EA",
  },
  savedCountPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#176B58",
  },
  savedListScroll: {
    maxHeight: 216,
  },
  savedListContent: {
    flexGrow: 0,
  },
  skeletonCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 2,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#EAF1EC",
  },
  skeletonIcon: {
    width: 32,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#E8F0EC",
    marginRight: 9,
  },
  skeletonLineLg: {
    width: "55%",
    height: 14,
    borderRadius: 6,
    backgroundColor: "#E8F0EC",
  },
  skeletonLineSm: {
    width: "85%",
    height: 12,
    borderRadius: 6,
    backgroundColor: "#EFF5F1",
  },
  sectionTitle: {
    color: "#173C2D",
    fontSize: 14,
    fontWeight: "700",
  },


  /* Saved places */
  savedCard: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 2,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EAF1EC",
  },
  savedSelect: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    justifyContent: "center",
    borderRadius: 10,
    overflow: "hidden",
  },
  savedSelectRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
  },
  savedCardSelected: {
    backgroundColor: "#F0F8F3",
    borderRadius: 12,
  },
  savedIconBadge: {
    width: 32,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginRight: 9,
  },
  savedCardCopy: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  savedCardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 7,
  },
  savedAreaName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#173C2D",
    flexShrink: 1,
  },
  currentBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: "#E8F3EC",
  },
  currentBadgeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#176B58",
  },
  currentBadgeText: {
    color: "#176B58",
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  savedAddressText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
    color: "#68766E",
  },

  /* Secondary saved-place action */
  deleteBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginLeft: 2,
    flexShrink: 0,
  },

  /* Empty State */
  emptySaved: {
    gap: 6,
    padding: 14,
    borderRadius: 15,
    backgroundColor: "#F7FAF8",
    borderWidth: 1,
    borderColor: "#EBF1ED",
  },
  emptySavedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  emptySavedIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F0EC",
  },
  emptySavedText: {
    flex: 1,
    color: "#173C2D",
    fontSize: 14,
    fontWeight: "700",
  },
  emptySavedSub: {
    color: "#6B7A6C",
    fontSize: 13,
    lineHeight: 19,
    paddingLeft: 38,
  },


  /* Delete Confirmation Dialog */
  confirmBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(10, 25, 18, 0.6)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    zIndex: 999,
  },
  confirmCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    padding: 22,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 20,
    elevation: 24,
  },
  confirmIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#E5F3EB",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#173C2D",
    marginBottom: 6,
    textAlign: "center",
  },
  confirmMessage: {
    fontSize: 13,
    lineHeight: 18,
    color: "#52705E",
    textAlign: "center",
    marginBottom: 20,
  },
  deleteError: {
    color: "#245C45",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginBottom: 16,
  },
  confirmActions: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  confirmCancelBtn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 13,
    backgroundColor: "#F0F5F2",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#DDE7E1",
  },
  confirmCancelText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#173C2D",
  },
  confirmDeleteBtn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 13,
    backgroundColor: "#176B58",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#176B58",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  confirmDeleteText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
