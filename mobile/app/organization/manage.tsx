import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ORG_TYPES, ORG_TYPE_LABELS, type OrgType } from "@bulao/domain";
import { useAuth } from "../../src/auth";
import { useRequireAuth } from "../../src/auth/useRequireAuth";
import { useLocation } from "../../src/store/location";
import { organizationApi } from "../../src/api/organizationApi";
import { locationApi, type LocationSearchResult, type SavedLocation } from "../../src/api/locationApi";
import { uploadImage } from "../../src/api/uploadImage";
import {
  CACHE_TIERS,
  invalidateOrganizationQueries,
  queryKeys,
  queryScopeId,
} from "../../src/api/queryConfig";
import { Button, Failure, colors } from "../../src/components/ui";
import { AppImage } from "../../src/components/AppImage";
import { UniversalMap, type UniversalMapHandle } from "../../src/components/map/UniversalMap";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewHandle,
} from "../../src/components/KeyboardAwareScrollView";
import {
  buildOrganizationUpdatePatch,
  isOrganizationFormDirty,
  resolveOrganizationEditorTarget,
  shouldHydrateOrganizationForm,
  updateScopedBusinessCaches,
  uploadOrganizationPendingAssets,
} from "../../src/features/profile/identityHelpers";

const ORG_TYPE_META: Record<
  OrgType,
  { icon: keyof typeof Ionicons.glyphMap; hint: string }
> = {
  retail: { icon: "storefront-outline", hint: "Shops, marts, showrooms, kirana" },
  food_hospitality: { icon: "restaurant-outline", hint: "Restaurants, cafes, catering, bakery" },
  education_tuition: { icon: "school-outline", hint: "Tuition, coaching, schools, training" },
  construction_trade: { icon: "construct-outline", hint: "Contractors, civil, interiors, trades" },
  healthcare: { icon: "medkit-outline", hint: "Clinics, pharmacies, labs, care" },
  logistics_warehouse: { icon: "cube-outline", hint: "Delivery, warehouses, transport" },
  home_services: { icon: "home-outline", hint: "Cleaning, repair, salon, maintenance" },
  corporate_office: { icon: "briefcase-outline", hint: "Offices, agencies, startups, BPO" },
  other: { icon: "grid-outline", hint: "Specify your own business type" },
};

function getInitials(value: string): string {
  return (
    value
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "B"
  );
}

export default function ManageOrganizationScreen() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useRequireAuth();
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);
  const queryClient = useQueryClient();
  const safeBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/provider-profile");
  };
  const activeLoc = useLocation((s) => s.location);
  const storeSavedLocations = useLocation((s) => s.savedLocations);

  const savedLocationsQuery = useQuery({
    queryKey: ["orgSetupSavedLocations", scopeId],
    enabled: Boolean(token),
    queryFn: () => locationApi.getSavedLocations(token!),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  const savedLocations: SavedLocation[] = savedLocationsQuery.data ?? storeSavedLocations ?? [];

  const { id: paramId, mode: paramMode } = useLocalSearchParams<{
    id?: string;
    mode?: string;
  }>();
  const targetOrgId = Array.isArray(paramId) ? paramId[0] : paramId;
  const isCreateMode = (Array.isArray(paramMode) ? paramMode[0] : paramMode) === "create";

  const mineQuery = useQuery({
    queryKey: queryKeys.myOrganization(scopeId),
    enabled: Boolean(token),
    queryFn: ({ signal }) => organizationApi.getMine(token!, signal),
    staleTime: CACHE_TIERS.user.staleTime,
  });

  const orgItems = mineQuery.data?.items || [];
  const targetResolution = resolveOrganizationEditorTarget({
    isCreateMode,
    targetOrgId,
    items: orgItems,
  });
  const existing = targetResolution.mode === "edit" ? targetResolution.organization : null;
  const isEditTargetUnavailable =
    !isCreateMode && !mineQuery.isPending && !mineQuery.isError && targetResolution.mode === "unavailable";

  const targetKey = isCreateMode ? "create" : (targetOrgId || "");
  const scopeIdentityRef = useRef({ userId, scopeId, token, targetKey });
  scopeIdentityRef.current = { userId, scopeId, token, targetKey };
  const mediaPickerLockRef = useRef(false);
  const saveLockRef = useRef(false);
  const pinGeocodeReqRef = useRef(0);
  const hydratedUpdatedAtRef = useRef<number | null>(null);

  const [name, setName] = useState("");
  const [orgType, setOrgType] = useState<OrgType>("retail");
  const [customOrgType, setCustomOrgType] = useState("");
  const [area, setArea] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [about, setAbout] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [pendingLogoAsset, setPendingLogoAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [pendingCoverAsset, setPendingCoverAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [registrationId, setRegistrationId] = useState("");
  const [usesJobs, setUsesJobs] = useState(true);
  const [usesServices, setUsesServices] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Map Picker Modal State
  const hydratedOrgIdRef = useRef<string | null>(null);
  const scrollRef = useRef<KeyboardAwareScrollViewHandle>(null);
  const mapRef = useRef<UniversalMapHandle>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [pinLat, setPinLat] = useState<number | null>(null);
  const [pinLng, setPinLng] = useState<number | null>(null);
  const [pinArea, setPinArea] = useState("");
  const [resolvingPin, setResolvingPin] = useState(false);
  const [mapSearchQuery, setMapSearchQuery] = useState("");
  const [mapSearchResults, setMapSearchResults] = useState<LocationSearchResult[]>([]);
  const [searchingMap, setSearchingMap] = useState(false);

  const formStateSnapshot = {
    name,
    orgType,
    customOrgType,
    area,
    lat,
    lng,
    about,
    logoUrl,
    coverUrl,
    hasPendingLogoAsset: pendingLogoAsset !== null,
    hasPendingCoverAsset: pendingCoverAsset !== null,
    registrationId,
    usesJobs,
    usesServices,
    isActive,
  };
  const formStateRef = useRef(formStateSnapshot);
  formStateRef.current = formStateSnapshot;

  useEffect(() => {
    if (isCreateMode) {
      if (hydratedOrgIdRef.current !== null) {
        hydratedOrgIdRef.current = null;
        hydratedUpdatedAtRef.current = null;
        setName("");
        setOrgType("retail");
        setCustomOrgType("");
        setArea("");
        setLat(null);
        setLng(null);
        setAbout("");
        setLogoUrl(null);
        setCoverUrl(null);
        setPendingLogoAsset(null);
        setPendingCoverAsset(null);
        setRegistrationId("");
        setUsesJobs(true);
        setUsesServices(false);
        setIsActive(true);
      }
      return;
    }
    if (!existing) return;
    if (
      shouldHydrateOrganizationForm({
        hydratedOrgId: hydratedOrgIdRef.current,
        hydratedUpdatedAt: hydratedUpdatedAtRef.current,
        existing,
        form: formStateRef.current,
      })
    ) {
      hydratedOrgIdRef.current = existing.id;
      hydratedUpdatedAtRef.current = existing.updatedAt;
      setName(existing.name);
      setOrgType((existing.orgType as OrgType) || "other");
      setCustomOrgType(existing.customOrgType || "");
      setArea(existing.area);
      setLat(existing.coarseLat);
      setLng(existing.coarseLng);
      setAbout(existing.about || "");
      setLogoUrl(existing.logoUrl || null);
      setCoverUrl(existing.coverUrl || null);
      setPendingLogoAsset(null);
      setPendingCoverAsset(null);
      setRegistrationId(existing.registrationId || "");
      setUsesJobs(existing.usesJobs);
      setUsesServices(existing.usesServices);
      setIsActive(existing.status === "active");
    }
  }, [isCreateMode, existing]);

  useEffect(() => {
    const q = mapSearchQuery.trim();
    if (!mapModalOpen || q.length < 3) {
      setMapSearchResults([]);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        setSearchingMap(true);
        const res = await locationApi.searchLocation(q);
        if (active) setMapSearchResults(res.slice(0, 5));
      } catch {
        if (active) setMapSearchResults([]);
      } finally {
        if (active) setSearchingMap(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [mapSearchQuery, mapModalOpen]);

  const openMapPicker = () => {
    Keyboard.dismiss();
    setPinLat(lat);
    setPinLng(lng);
    setPinArea(area);
    setMapSearchQuery("");
    setMapSearchResults([]);
    setMapModalOpen(true);
  };

  const applySavedLocation = (saved: SavedLocation, closeModal = false) => {
    const label = (saved.area || saved.address || "").trim();
    if (closeModal) {
      setPinLat(saved.latitude);
      setPinLng(saved.longitude);
      setPinArea(label);
      mapRef.current?.animateToCoordinate(saved.latitude, saved.longitude, 350);
    } else {
      setLat(saved.latitude);
      setLng(saved.longitude);
      if (label) setArea(label);
    }
  };

  const handleMapTap = async (nextLat: number, nextLng: number) => {
    const seq = ++pinGeocodeReqRef.current;
    setPinLat(nextLat);
    setPinLng(nextLng);
    try {
      setResolvingPin(true);
      const rev = await locationApi.reverseGeocodeCoordinates(nextLat, nextLng);
      if (seq === pinGeocodeReqRef.current && rev?.area) {
        setPinArea(rev.area);
      }
    } catch {
      // Keep existing pinArea if reverse geocode fails
    } finally {
      if (seq === pinGeocodeReqRef.current) {
        setResolvingPin(false);
      }
    }
  };

  const handlePickSearchResult = (item: LocationSearchResult) => {
    setPinLat(item.latitude);
    setPinLng(item.longitude);
    setPinArea(item.name || item.address);
    setMapSearchResults([]);
    setMapSearchQuery("");
    mapRef.current?.animateToCoordinate(item.latitude, item.longitude, 350);
  };

  const confirmMapLocation = () => {
    if (pinLat === null || pinLng === null) {
      Alert.alert("Pin required", "Tap on the map or choose a saved location first.");
      return;
    }
    setLat(pinLat);
    setLng(pinLng);
    if (pinArea.trim()) {
      setArea(pinArea.trim());
    }
    setMapModalOpen(false);
  };

  const handlePickLogo = async () => {
    if (!token || mediaPickerLockRef.current || saveLockRef.current || saveMutation.isPending) {
      return;
    }
    mediaPickerLockRef.current = true;
    const expected = { ...scopeIdentityRef.current };
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission needed", "Allow photo access to select a business logo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;
      if (
        scopeIdentityRef.current.userId !== expected.userId ||
        scopeIdentityRef.current.targetKey !== expected.targetKey
      ) {
        return;
      }
      setPendingLogoAsset(result.assets[0]);
    } finally {
      mediaPickerLockRef.current = false;
    }
  };

  const handlePickCover = async () => {
    if (!token || mediaPickerLockRef.current || saveLockRef.current || saveMutation.isPending) {
      return;
    }
    mediaPickerLockRef.current = true;
    const expected = { ...scopeIdentityRef.current };
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission needed", "Allow photo access to select a business cover.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.[0]) return;
      if (
        scopeIdentityRef.current.userId !== expected.userId ||
        scopeIdentityRef.current.targetKey !== expected.targetKey
      ) {
        return;
      }
      setPendingCoverAsset(result.assets[0]);
    } finally {
      mediaPickerLockRef.current = false;
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (saveLockRef.current || mediaPickerLockRef.current) return null;
      saveLockRef.current = true;
      const expected = { ...scopeIdentityRef.current };
      const editingOrg = existing;

      try {
        if (!expected.token) throw new Error("Please sign in first.");
        if (!isCreateMode && !editingOrg) {
          throw new Error("Organization not found or no longer available.");
        }
        const cleanArea = area.trim();
        if (!name.trim() || name.trim().length < 2) {
          throw new Error("Enter your business or organization name.");
        }
        if (orgType === "other" && customOrgType.trim().length < 2) {
          throw new Error("Please specify your business category.");
        }
        if (!cleanArea || cleanArea.length < 2) {
          throw new Error("Choose your business locality on the map or from saved places.");
        }
        if (lat === null || lng === null) {
          throw new Error("Please select your business location on the map or from saved places.");
        }
        if (!usesJobs && !usesServices) {
          throw new Error("Select at least one: Hire workers or Offer services.");
        }

        const isStillSameTarget = () =>
          scopeIdentityRef.current.userId === expected.userId &&
          scopeIdentityRef.current.token === expected.token &&
          scopeIdentityRef.current.targetKey === expected.targetKey;

        // Defer image uploads until publish/save and after validation passes so
        // abandoned drafts never upload; settle both uploads together so any
        // already-confirmed URL stays saved and retries never duplicate it.
        const { finalLogoUrl, finalCoverUrl } = await uploadOrganizationPendingAssets({
          logoUrl,
          coverUrl,
          pendingLogoAsset,
          pendingCoverAsset,
          uploadAsset: (asset, purpose) =>
            uploadImage(asset, purpose, {
              expectedToken: expected.token,
              expectedUserId: expected.userId,
              isTargetValid: isStillSameTarget,
            }),
          isTargetValid: isStillSameTarget,
          onLogoStateChange: setUploadingLogo,
          onCoverStateChange: setUploadingCover,
          onLogoConfirmed: (confirmedUrl) => {
            setLogoUrl(confirmedUrl);
            setPendingLogoAsset(null);
          },
          onCoverConfirmed: (confirmedUrl) => {
            setCoverUrl(confirmedUrl);
            setPendingCoverAsset(null);
          },
        });

        if (!isStillSameTarget()) {
          return null;
        }

        if (editingOrg) {
          const patch = buildOrganizationUpdatePatch({
            existing: editingOrg,
            form: {
              name,
              orgType,
              customOrgType,
              area,
              lat,
              lng,
              about,
              logoUrl: finalLogoUrl,
              coverUrl: finalCoverUrl,
              registrationId,
              usesJobs,
              usesServices,
              isActive,
            },
            finalLogoUrl,
            finalCoverUrl,
          });
          if (Object.keys(patch).length === 0) {
            return { savedOrg: editingOrg, expected, hadChanges: false };
          }
          const savedOrg = await organizationApi.update(expected.token, editingOrg.id, patch);
          return { savedOrg, expected, hadChanges: true };
        }

        const savedOrg = await organizationApi.create(expected.token, {
          name: name.trim(),
          orgType,
          customOrgType: orgType === "other" ? customOrgType.trim() : null,
          area: cleanArea,
          latitude: lat,
          longitude: lng,
          about: about.trim(),
          logoUrl: finalLogoUrl,
          coverUrl: finalCoverUrl,
          usesJobs,
          usesServices,
          registrationId: registrationId.trim() || null,
        });
        return { savedOrg, expected, hadChanges: true };
      } finally {
        saveLockRef.current = false;
      }
    },
    onSuccess: async (result) => {
      if (!result) return;
      if (
        scopeIdentityRef.current.userId !== result.expected.userId ||
        scopeIdentityRef.current.targetKey !== result.expected.targetKey
      ) {
        return;
      }
      if (result.hadChanges) {
        hydratedUpdatedAtRef.current = result.savedOrg.updatedAt;
        updateScopedBusinessCaches(queryClient, result.expected.scopeId, result.savedOrg);
        await invalidateOrganizationQueries(
          queryClient,
          result.expected.scopeId,
          result.savedOrg.id,
        );
      }
      Alert.alert(
        "Saved",
        existing
          ? "Your organization profile has been updated."
          : "Your organization profile is now live.",
      );
      safeBack();
    },
    onError: (err: any) => {
      Alert.alert("Could not save", err?.message || "Please check your details.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (action: "revert_to_personal" | "close_jobs") => {
      const expected = { ...scopeIdentityRef.current };
      if (!expected.token || !existing) return null;
      await organizationApi.remove(expected.token, existing.id, action);
      return { expected, removedOrgId: existing.id };
    },
    onSuccess: async (result) => {
      if (!result) return;
      if (scopeIdentityRef.current.userId !== result.expected.userId) return;
      await invalidateOrganizationQueries(
        queryClient,
        result.expected.scopeId,
        result.removedOrgId,
      );
      Alert.alert(
        "Organization Removed",
        "Your account has reverted to your personal identity.",
      );
      safeBack();
    },
    onError: (err: any) => {
      Alert.alert("Could not remove", err?.message || "Please try again.");
    },
  });

  const confirmDelete = () => {
    Alert.alert(
      "Remove Organization?",
      "Your personal name stays intact. Choose what to do with active jobs:",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Keep under personal name",
          onPress: () => deleteMutation.mutate("revert_to_personal"),
        },
        {
          text: "Close active jobs",
          style: "destructive",
          onPress: () => deleteMutation.mutate("close_jobs"),
        },
      ],
    );
  };

  const categoryPreviewLabel =
    orgType === "other"
      ? customOrgType.trim() || "Other Business"
      : ORG_TYPE_LABELS[orgType];

  const selectedCategoryMeta = ORG_TYPE_META[orgType] || ORG_TYPE_META.other;

  const isDirty = isOrganizationFormDirty({
    existing,
    form: {
      name,
      orgType,
      customOrgType,
      area,
      lat,
      lng,
      about,
      logoUrl,
      coverUrl,
      hasPendingLogoAsset: pendingLogoAsset !== null,
      hasPendingCoverAsset: pendingCoverAsset !== null,
      registrationId,
      usesJobs,
      usesServices,
      isActive,
    },
  });

  const handleBackPress = () => {
    if (saveMutation.isPending) return;
    if (!isDirty) {
      safeBack();
      return;
    }
    Alert.alert(
      "Discard changes?",
      existing
        ? "Your edits have not been saved yet."
        : "Nothing has been uploaded or saved yet. Discard this draft?",
      [
        { text: "Keep Editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: safeBack },
      ],
    );
  };

  if (!isAuthenticated) return null;

  return (
    <View style={styles.container}>
      <StatusBar hidden={false} style="dark" />
      {/* Clean Top Bar */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={handleBackPress} style={styles.iconBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>
            {existing ? "Manage Business" : "Set Up Business"}
          </Text>
          <Text style={styles.headerSub}>
            Official profile for hiring & visibility
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {existing && userId ? (
            <Pressable
              onPress={() =>
                router.push(`/profile/${userId}?role=provider&orgId=${encodeURIComponent(existing.id)}`)
              }
              style={styles.previewBtn}
            >
              <Ionicons name="eye-outline" size={14} color="#075B43" />
              <Text style={styles.previewBtnText}>Preview</Text>
            </Pressable>
          ) : null}
          {(isCreateMode || existing) ? (
          <Pressable
            onPress={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || uploadingLogo || uploadingCover}
            style={({ pressed }) => [
              styles.headerSaveBtn,
              (saveMutation.isPending || uploadingLogo || uploadingCover) && { opacity: 0.6 },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={styles.headerSaveBtnText}>
              {saveMutation.isPending ? "Saving..." : existing ? "Save" : "Publish"}
            </Text>
          </Pressable>
          ) : null}
        </View>
      </View>

      {mineQuery.isPending && !isCreateMode ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.green} />
        </View>
      ) : !isCreateMode && mineQuery.isError ? (
        <View style={[styles.center, { paddingHorizontal: 24, gap: 16 }]}>
          <Failure error={mineQuery.error} retry={() => void mineQuery.refetch()} />
          <Button label="Go Back" secondary onPress={safeBack} />
        </View>
      ) : isEditTargetUnavailable ? (
        <View style={[styles.center, { paddingHorizontal: 24, gap: 14 }]}>
          <Ionicons name="business-outline" size={42} color="#64748B" />
          <Text style={styles.headerTitle}>
            {targetResolution.mode === "unavailable" && targetResolution.reason === "missing_id"
              ? "Select a business to edit"
              : "Business not found"}
          </Text>
          <Text style={[styles.headerSub, { textAlign: "center" }]}>
            Open the business profile you want to edit from your identity switcher or organization page.
          </Text>
          <Button label="Go Back" onPress={safeBack} />
        </View>
      ) : (
        <KeyboardAwareScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          extraScrollOffset={28}
        >
            {/* Interactive Hero Card (Cover + Logo + Live Preview combined) */}
            <View style={styles.heroCard}>
              <Pressable
                onPress={handlePickCover}
                disabled={uploadingCover || saveMutation.isPending}
                style={styles.heroCoverWrap}
              >
                {(pendingCoverAsset?.uri || coverUrl) ? (
                  <>
                    <AppImage
                      source={{ uri: (pendingCoverAsset?.uri || coverUrl)! }}
                      style={styles.heroCoverImg}
                      resizeMode="cover"
                    />
                    <Pressable
                      onPress={() => {
                        setPendingCoverAsset(null);
                        setCoverUrl(null);
                      }}
                      style={styles.coverDeleteBtn}
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.white} />
                    </Pressable>
                    <View style={styles.coverChangePill}>
                      <Ionicons
                        name={uploadingCover ? "cloud-upload-outline" : "camera-outline"}
                        size={13}
                        color={colors.white}
                      />
                      <Text style={styles.coverPillText}>
                        {uploadingCover ? "Uploading..." : "Change"}
                      </Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.heroCoverFallback}>
                    <View style={styles.heroCoverDecorCircle} />
                    <View style={styles.heroCoverDecorCircleSmall} />
                    <View style={styles.heroCoverCenterPrompt}>
                      <View style={styles.heroCoverCameraCircle}>
                        {uploadingCover ? (
                          <ActivityIndicator size="small" color={colors.white} />
                        ) : (
                          <Ionicons name="camera" size={20} color={colors.white} />
                        )}
                      </View>
                      <Text style={styles.heroCoverPromptText}>
                        {uploadingCover ? "Uploading cover..." : "Add Cover Photo"}
                      </Text>
                    </View>
                  </View>
                )}
              </Pressable>

              <View style={styles.heroIdentityRow}>
                <Pressable
                  onPress={handlePickLogo}
                  disabled={uploadingLogo || saveMutation.isPending}
                  style={styles.heroLogoWrap}
                >
                  {(pendingLogoAsset?.uri || logoUrl) ? (
                    <>
                      <AppImage
                        source={{ uri: (pendingLogoAsset?.uri || logoUrl)! }}
                        style={styles.heroLogoImg}
                      />
                      <View style={styles.heroLogoEditBadge}>
                        {uploadingLogo ? (
                          <ActivityIndicator size={10} color={colors.white} />
                        ) : (
                          <Ionicons name="camera" size={11} color={colors.white} />
                        )}
                      </View>
                    </>
                  ) : (
                    <View style={styles.heroLogoMonogram}>
                      {uploadingLogo ? (
                        <ActivityIndicator size="small" color="#075B43" />
                      ) : (
                        <>
                          <Ionicons name="camera-outline" size={22} color="#075B43" />
                          <Text style={styles.heroLogoHint}>Logo</Text>
                        </>
                      )}
                    </View>
                  )}
                </Pressable>

                <View style={styles.heroTextCol}>
                  <Text style={styles.heroName} numberOfLines={1}>
                    {name.trim() || "Your Business Name"}
                  </Text>
                  <Text style={styles.heroMeta} numberOfLines={1}>
                    {categoryPreviewLabel} · {area.trim() || "Select area on map"}
                  </Text>
                </View>
              </View>
            </View>

            {/* Single Unified Core Form */}
            <View style={styles.formCard}>
              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>Business Name *</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g., Sri Sai Mart, Bright Coaching"
                  placeholderTextColor={colors.mutedLight}
                  returnKeyType="done"
                  onFocus={() => setTimeout(() => scrollRef.current?.scrollToFocusedInput(), 120)}
                  maxLength={100}
                />
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>Category *</Text>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setCategorySearch("");
                    setCategoryModalOpen(true);
                  }}
                  style={styles.selectorRow}
                >
                  <View style={styles.selectorIconBox}>
                    <Ionicons name={selectedCategoryMeta.icon} size={19} color="#075B43" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.selectorValue}>{ORG_TYPE_LABELS[orgType]}</Text>
                    <Text style={styles.selectorHint} numberOfLines={1}>
                      {selectedCategoryMeta.hint}
                    </Text>
                  </View>
                  <View style={styles.selectorChangePill}>
                    <Text style={styles.selectorChangeText}>Change</Text>
                    <Ionicons name="chevron-down" size={14} color="#075B43" />
                  </View>
                </Pressable>

                {orgType === "other" ? (
                  <TextInput
                    style={[styles.input, { marginTop: 10 }]}
                    value={customOrgType}
                    onChangeText={setCustomOrgType}
                    placeholder="Specify business type (e.g., Photography, Hardware) *"
                    placeholderTextColor={colors.mutedLight}
                    returnKeyType="done"
                    onFocus={() => setTimeout(() => scrollRef.current?.scrollToFocusedInput(), 120)}
                    maxLength={60}
                  />
                ) : null}
              </View>

              <View style={styles.fieldBlock}>
                <View style={styles.fieldLabelRow}>
                  <Text style={styles.fieldLabel}>Business Locality *</Text>
                  {lat !== null && lng !== null ? (
                    <Text style={styles.pinnedBadge}>
                      <Ionicons name="checkmark-circle" size={11} color="#075B43" /> Map pin set
                    </Text>
                  ) : (
                    <Text style={styles.unpinnedBadge}>Choose on map or saved</Text>
                  )}
                </View>

                {/* Inline Map Preview / Picker Card */}
                <Pressable
                  onPress={openMapPicker}
                  style={[
                    styles.inlineMapCard,
                    lat === null || lng === null ? styles.inlineMapCardCompact : null,
                  ]}
                >
                  {lat !== null && lng !== null ? (
                    <View style={{ flex: 1 }}>
                      <UniversalMap
                        latitude={lat}
                        longitude={lng}
                        locality={area}
                        interactive={false}
                        showMarker
                        zoomLevel={14}
                        style={{ flex: 1 }}
                      />
                      <View style={styles.inlineMapOverlayPill}>
                        <Ionicons name="map-outline" size={13} color={colors.white} />
                        <Text style={styles.inlineMapOverlayText}>Change Pin</Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.inlineMapEmpty}>
                      <View style={styles.inlineMapEmptyIcon}>
                        <Ionicons name="location" size={18} color="#075B43" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.inlineMapEmptyTitle} numberOfLines={1}>
                          Tap to pin on map
                        </Text>
                        <Text style={styles.inlineMapEmptySub} numberOfLines={1}>
                          Search area or drop a pin
                        </Text>
                      </View>
                      <View style={styles.inlineMapOpenPill}>
                        <Text style={styles.inlineMapOpenPillText}>Open Map</Text>
                      </View>
                    </View>
                  )}
                </Pressable>

                {/* Selected Locality Read-Only Display (No manual typing) */}
                {lat !== null && lng !== null && area.trim() ? (
                  <Pressable onPress={openMapPicker} style={styles.locationDisplayCard}>
                    <View style={styles.locationDisplayIcon}>
                      <Ionicons name="location" size={17} color="#075B43" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.locationDisplayArea} numberOfLines={1}>
                        {area}
                      </Text>
                      <Text style={styles.locationDisplaySub}>
                        Selected from map / saved places
                      </Text>
                    </View>
                    <Text style={styles.locationDisplayChange}>Change</Text>
                  </Pressable>
                ) : null}

                {(savedLocations.length > 0 || (activeLoc?.latitude && activeLoc?.longitude)) ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.savedChipsRow}
                  >
                    {activeLoc?.latitude && activeLoc?.longitude ? (
                      <Pressable
                        onPress={() => {
                          setLat(activeLoc.latitude);
                          setLng(activeLoc.longitude);
                          if (activeLoc.area) setArea(activeLoc.area);
                        }}
                        style={[
                          styles.savedChip,
                          lat !== null &&
                            lng !== null &&
                            Math.abs(lat - activeLoc.latitude) < 0.0005 &&
                            Math.abs(lng - activeLoc.longitude) < 0.0005 &&
                            styles.savedChipActive,
                        ]}
                      >
                        <Ionicons
                          name="navigate-outline"
                          size={12}
                          color={
                            lat !== null &&
                            lng !== null &&
                            Math.abs(lat - activeLoc.latitude) < 0.0005 &&
                            Math.abs(lng - activeLoc.longitude) < 0.0005
                              ? colors.white
                              : "#075B43"
                          }
                        />
                        <Text
                          style={[
                            styles.savedChipText,
                            lat !== null &&
                              lng !== null &&
                              Math.abs(lat - activeLoc.latitude) < 0.0005 &&
                              Math.abs(lng - activeLoc.longitude) < 0.0005 &&
                              styles.savedChipTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          Current: {activeLoc.area || "My Location"}
                        </Text>
                      </Pressable>
                    ) : null}
                    {savedLocations.map((loc) => {
                      const isPicked =
                        lat !== null &&
                        lng !== null &&
                        Math.abs(lat - loc.latitude) < 0.0005 &&
                        Math.abs(lng - loc.longitude) < 0.0005;
                      return (
                        <Pressable
                          key={loc.id}
                          onPress={() => applySavedLocation(loc, false)}
                          style={[styles.savedChip, isPicked && styles.savedChipActive]}
                        >
                          <Ionicons
                            name={loc.label === "Home" ? "home-outline" : loc.label === "Work" ? "briefcase-outline" : "bookmark-outline"}
                            size={12}
                            color={isPicked ? colors.white : "#075B43"}
                          />
                          <Text
                            style={[styles.savedChipText, isPicked && styles.savedChipTextActive]}
                            numberOfLines={1}
                          >
                            {loc.label}: {loc.area || loc.address}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}
              </View>

              <View style={[styles.fieldBlock, { marginBottom: 0 }]}>
                <Text style={styles.fieldLabel}>About (Optional)</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={about}
                  onChangeText={setAbout}
                  placeholder="Briefly describe your work or roles you hire for..."
                  placeholderTextColor={colors.mutedLight}
                  multiline
                  onFocus={() => scrollRef.current?.scrollToFocusedInput()}
                  onContentSizeChange={() => scrollRef.current?.scrollToFocusedInput()}
                  maxLength={500}
                />
              </View>
            </View>

            {/* Brand Protection Nudge (shown for unverified businesses with 1+ hires) */}
            {existing &&
            existing.verificationStatus !== "verified" &&
            !registrationId.trim() &&
            existing.totalHiresCount >= 1 ? (
              <Pressable
                onPress={() => {
                  setShowAdvanced(true);
                  setTimeout(() => scrollRef.current?.scrollToFocusedInput(), 120);
                }}
                style={styles.brandNudgeCard}
              >
                <View style={styles.brandNudgeIcon}>
                  <Ionicons name="shield-checkmark-outline" size={17} color="#075B43" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.brandNudgeTitle}>Protect your business name</Text>
                  <Text style={styles.brandNudgeSub}>
                    Add GST, Udyam, or Shop Reg ID in More options to lock your brand.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#075B43" />
              </Pressable>
            ) : null}

            {/* Collapsible Optional / Advanced Settings */}
            <View style={styles.advancedCard}>
              <Pressable
                onPress={() => setShowAdvanced((v) => !v)}
                style={styles.advancedHeader}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.advancedTitle}>More options</Text>
                  <Text style={styles.advancedSub}>
                    Hiring preferences, registration ID{existing ? ", business status" : ""}
                  </Text>
                </View>
                <Ionicons
                  name={showAdvanced ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={colors.muted}
                />
              </Pressable>

              {showAdvanced ? (
                <View style={styles.advancedBody}>
                  <View style={styles.divider} />

                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchTitle}>Hire Workers (Post Jobs)</Text>
                      <Text style={styles.switchSub}>Show openings under this business</Text>
                    </View>
                    <Switch
                      value={usesJobs}
                      onValueChange={setUsesJobs}
                      trackColor={{ false: "#D1D5DB", true: "#075B43" }}
                      thumbColor={colors.white}
                    />
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchTitle}>Offer Services</Text>
                      <Text style={styles.switchSub}>Show services tab on public profile</Text>
                    </View>
                    <Switch
                      value={usesServices}
                      onValueChange={setUsesServices}
                      trackColor={{ false: "#D1D5DB", true: "#075B43" }}
                      thumbColor={colors.white}
                    />
                  </View>

                  <View style={styles.divider} />

                  <View style={{ paddingTop: 12 }}>
                    <Text style={styles.fieldLabel}>GST / Udyam / Shop Reg ID (Optional)</Text>
                    <TextInput
                      style={styles.input}
                      value={registrationId}
                      onChangeText={setRegistrationId}
                      placeholder="Protects your brand name"
                      placeholderTextColor={colors.mutedLight}
                      autoCapitalize="characters"
                      returnKeyType="done"
                      onFocus={() => setTimeout(() => scrollRef.current?.scrollToFocusedInput(), 140)}
                      maxLength={40}
                    />
                  </View>

                  {existing ? (
                    <>
                      <View style={[styles.divider, { marginTop: 14 }]} />
                      <View style={styles.switchRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.switchTitle}>Active Business Mode</Text>
                          <Text style={styles.switchSub}>Pause anytime to switch back to personal</Text>
                        </View>
                        <Switch
                          value={isActive}
                          onValueChange={setIsActive}
                          trackColor={{ false: "#D1D5DB", true: "#075B43" }}
                          thumbColor={colors.white}
                        />
                      </View>
                    </>
                  ) : null}
                </View>
              ) : null}
            </View>

            {/* Structured Primary Action Card */}
            <View style={styles.actionCard}>
              <View style={styles.actionHintRow}>
                <Ionicons name="shield-checkmark-outline" size={15} color="#075B43" />
                <Text style={styles.actionHintText}>
                  {existing
                    ? "Updates reflect immediately on your business profile."
                    : "Your business will be visible to nearby workers right away."}
                </Text>
              </View>

              <Pressable
                onPress={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || uploadingLogo || uploadingCover}
                style={({ pressed }) => [
                  styles.primaryCtaWrap,
                  (saveMutation.isPending || uploadingLogo || uploadingCover) && styles.primaryCtaDisabled,
                  pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                ]}
              >
                <LinearGradient
                  colors={["#0A7355", "#064E3B"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.primaryCta}
                >
                  {saveMutation.isPending ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons name="checkmark-circle" size={20} color={colors.white} />
                  )}
                  <Text style={styles.primaryCtaText}>
                    {saveMutation.isPending
                      ? "Saving..."
                      : existing
                        ? "Save Changes"
                        : "Publish Business Profile"}
                  </Text>
                  {!saveMutation.isPending ? (
                    <Ionicons name="arrow-forward" size={17} color="rgba(255,255,255,0.9)" />
                  ) : null}
                </LinearGradient>
              </Pressable>
            </View>

            {existing ? (
              <Pressable onPress={confirmDelete} style={styles.deleteLinkWrap}>
                <Ionicons name="trash-outline" size={15} color={colors.error} />
                <Text style={styles.deleteLinkText}>Delete Business Profile</Text>
              </Pressable>
            ) : null}
        </KeyboardAwareScrollView>
      )}

      {/* Category Picker Bottom Sheet */}
      <Modal
        visible={categoryModalOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setCategoryModalOpen(false)}
      >
        <View style={styles.sheetOverlay}>
          <Pressable style={{ flex: 1 }} onPress={() => setCategoryModalOpen(false)} />
          <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.sheetTitle}>Business Category</Text>
                <Text style={styles.sheetSubtitle}>Choose what best describes your work</Text>
              </View>
              <Pressable
                onPress={() => setCategoryModalOpen(false)}
                style={styles.sheetCloseBtn}
                hitSlop={10}
              >
                <Ionicons name="close" size={18} color={colors.ink} />
              </Pressable>
            </View>

            <View style={styles.sheetSearchBox}>
              <Ionicons name="search" size={16} color={colors.muted} />
              <TextInput
                style={styles.sheetSearchInput}
                value={categorySearch}
                onChangeText={setCategorySearch}
                placeholder="Search (e.g., kirana, tuition, salon, cafe)..."
                placeholderTextColor={colors.mutedLight}
              />
              {categorySearch ? (
                <Pressable onPress={() => setCategorySearch("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={colors.mutedLight} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              <View style={styles.sheetGrid}>
                {ORG_TYPES.filter((t) => {
                  const q = categorySearch.trim().toLowerCase();
                  if (!q) return true;
                  if (t === "other") return true;
                  return (
                    ORG_TYPE_LABELS[t].toLowerCase().includes(q) ||
                    ORG_TYPE_META[t].hint.toLowerCase().includes(q)
                  );
                }).map((t) => {
                  const selected = orgType === t;
                  const meta = ORG_TYPE_META[t];
                  const isOther = t === "other";
                  return (
                    <Pressable
                      key={t}
                      onPress={() => {
                        setOrgType(t);
                        setCategoryModalOpen(false);
                      }}
                      style={[
                        styles.sheetGridCard,
                        isOther && styles.sheetGridCardFull,
                        selected && styles.sheetGridCardActive,
                      ]}
                    >
                      <View style={styles.sheetGridCardTop}>
                        <View style={[styles.sheetIconBox, selected && styles.sheetIconBoxActive]}>
                          <Ionicons
                            name={meta.icon}
                            size={18}
                            color={selected ? colors.white : "#075B43"}
                          />
                        </View>
                        {selected ? (
                          <Ionicons name="checkmark-circle" size={18} color="#075B43" />
                        ) : null}
                      </View>
                      <Text style={[styles.sheetRowTitle, selected && styles.sheetRowTitleActive]}>
                        {ORG_TYPE_LABELS[t]}
                      </Text>
                      <Text style={styles.sheetRowSub} numberOfLines={2}>
                        {meta.hint}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Full-Screen Map Picker Modal */}
      <Modal
        visible={mapModalOpen}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setMapModalOpen(false)}
      >
        <View style={styles.mapModalRoot}>
          <View style={[styles.mapModalHeader, { paddingTop: insets.top + 8 }]}>
            <Pressable onPress={() => setMapModalOpen(false)} style={styles.mapBackBtn}>
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
            <View style={styles.mapSearchBox}>
              <Ionicons name="search" size={16} color={colors.muted} />
              <TextInput
                style={styles.mapSearchInput}
                value={mapSearchQuery}
                onChangeText={setMapSearchQuery}
                placeholder="Search area, street, or landmark"
                placeholderTextColor={colors.mutedLight}
              />
              {searchingMap ? <ActivityIndicator size="small" color={colors.green} /> : null}
            </View>
          </View>

          {mapSearchResults.length > 0 ? (
            <View style={styles.searchDropdown}>
              {mapSearchResults.map((res, idx) => (
                <Pressable
                  key={`${res.latitude}-${res.longitude}-${idx}`}
                  onPress={() => handlePickSearchResult(res)}
                  style={styles.searchResultRow}
                >
                  <Ionicons name="location-outline" size={16} color={colors.green} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.searchResultTitle} numberOfLines={1}>
                      {res.name || res.address}
                    </Text>
                    <Text style={styles.searchResultSub} numberOfLines={1}>
                      {res.address}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          {savedLocations.length > 0 && mapSearchResults.length === 0 ? (
            <View style={styles.mapSavedStrip}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.savedChipsRow}
              >
                {savedLocations.map((loc) => {
                  const isPicked =
                    pinLat !== null &&
                    pinLng !== null &&
                    Math.abs(pinLat - loc.latitude) < 0.0005 &&
                    Math.abs(pinLng - loc.longitude) < 0.0005;
                  return (
                    <Pressable
                      key={loc.id}
                      onPress={() => applySavedLocation(loc, true)}
                      style={[styles.savedChip, isPicked && styles.savedChipActive]}
                    >
                      <Ionicons
                        name={loc.label === "Home" ? "home-outline" : loc.label === "Work" ? "briefcase-outline" : "bookmark-outline"}
                        size={12}
                        color={isPicked ? colors.white : "#075B43"}
                      />
                      <Text
                        style={[styles.savedChipText, isPicked && styles.savedChipTextActive]}
                        numberOfLines={1}
                      >
                        {loc.label}: {loc.area || loc.address}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          <View style={{ flex: 1 }}>
            <UniversalMap
              ref={mapRef}
              latitude={pinLat ?? activeLoc?.latitude ?? 17.385}
              longitude={pinLng ?? activeLoc?.longitude ?? 78.4867}
              locality={pinArea}
              onLocationSelect={(la, ln) => void handleMapTap(la, ln)}
              interactive
              tapToSelect
              selectOnMapMove={false}
              showMarker={pinLat !== null && pinLng !== null}
              showZoomControls
              zoomLevel={14}
              style={{ flex: 1 }}
            />
          </View>

          <View style={[styles.mapModalFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.mapPinInfo}>
              <Ionicons name="location" size={18} color={colors.green} />
              <Text style={styles.mapPinText} numberOfLines={1}>
                {resolvingPin
                  ? "Finding locality..."
                  : pinLat !== null && pinLng !== null
                    ? pinArea || `${pinLat.toFixed(4)}, ${pinLng.toFixed(4)}`
                    : "Tap anywhere on the map or pick a saved place"}
              </Text>
            </View>
            <Button
              label="Confirm Business Location"
              onPress={confirmMapLocation}
              disabled={pinLat === null || pinLng === null}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F6F8F7" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: "#E8ECEA",
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#F3F5F4",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: colors.ink, letterSpacing: -0.2 },
  headerSub: { fontSize: 12, color: colors.muted, marginTop: 1 },
  previewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E8F5EE",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  previewBtnText: { fontSize: 12, fontWeight: "700", color: "#075B43" },
  headerSaveBtn: {
    backgroundColor: "#075B43",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  headerSaveBtnText: { fontSize: 12, fontWeight: "800", color: colors.white },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  scrollContent: { padding: 16, paddingBottom: 24, gap: 14 },

  // Hero Card
  heroCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E5EAE7",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  heroCoverWrap: { height: 118, width: "100%", position: "relative" },
  heroCoverImg: { width: "100%", height: "100%" },
  heroCoverFallback: {
    flex: 1,
    backgroundColor: "#075B43",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  heroCoverCenterPrompt: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingBottom: 10,
  },
  heroCoverCameraCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroCoverPromptText: {
    fontSize: 12,
    fontWeight: "700",
    color: "rgba(255,255,255,0.92)",
    letterSpacing: 0.2,
  },
  heroCoverDecorCircle: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(255,255,255,0.07)",
    top: -60,
    right: -30,
  },
  heroCoverDecorCircleSmall: {
    position: "absolute",
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "rgba(255,255,255,0.06)",
    bottom: -40,
    left: 20,
  },
  coverDeleteBtn: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(15, 23, 42, 0.62)",
    alignItems: "center",
    justifyContent: "center",
  },
  coverChangePill: {
    position: "absolute",
    bottom: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(15, 23, 42, 0.62)",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  coverPillText: { fontSize: 11, fontWeight: "700", color: colors.white },
  heroIdentityRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 10,
    gap: 12,
  },
  heroLogoWrap: {
    marginTop: -34,
    width: 66,
    height: 66,
    borderRadius: 18,
    backgroundColor: colors.white,
    padding: 3,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  heroLogoImg: { width: "100%", height: "100%", borderRadius: 15 },
  heroLogoMonogram: {
    flex: 1,
    borderRadius: 15,
    backgroundColor: "#E8F5EE",
    borderWidth: 1,
    borderColor: "#CBE5D7",
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  heroLogoHint: { fontSize: 10, fontWeight: "700", color: "#075B43" },
  heroLogoEditBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#075B43",
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTextCol: { flex: 1 },
  heroName: { fontSize: 16, fontWeight: "800", color: colors.ink, letterSpacing: -0.2 },
  heroMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },

  // Unified Form Card
  formCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5EAE7",
  },
  fieldBlock: { marginBottom: 16 },
  fieldLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.ink,
    marginBottom: 6,
  },
  pinnedBadge: { fontSize: 11, fontWeight: "700", color: "#075B43", marginBottom: 6 },
  unpinnedBadge: { fontSize: 11, fontWeight: "600", color: colors.muted, marginBottom: 6 },
  savedChipsRow: { gap: 8, paddingTop: 10, paddingBottom: 2 },
  savedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F0F9F4",
    borderWidth: 1,
    borderColor: "#CDE7D8",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: 210,
  },
  savedChipActive: { backgroundColor: "#075B43", borderColor: "#075B43" },
  savedChipText: { fontSize: 11, fontWeight: "700", color: "#075B43" },
  savedChipTextActive: { color: colors.white },
  mapSavedStrip: {
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  input: {
    backgroundColor: "#F8FAF9",
    borderWidth: 1,
    borderColor: "#E2E8E5",
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.ink,
  },
  textArea: { minHeight: 78, textAlignVertical: "top" },

  // Category Selector Row
  selectorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: "#F8FAF9",
    borderWidth: 1,
    borderColor: "#E2E8E5",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  selectorIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
  },
  selectorValue: { fontSize: 14, fontWeight: "700", color: colors.ink },
  selectorHint: { fontSize: 11, color: colors.muted, marginTop: 1 },
  selectorChangePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#E8F5EE",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  selectorChangeText: { fontSize: 11, fontWeight: "700", color: "#075B43" },

  // Inline Map Picker Row
  inlineMapCard: {
    height: 118,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#D8E4DD",
    backgroundColor: "#F2F7F4",
    marginBottom: 10,
  },
  inlineMapCardCompact: {
    height: 74,
  },
  inlineMapOverlayPill: {
    position: "absolute",
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#075B43",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  inlineMapOverlayText: { fontSize: 11, fontWeight: "700", color: colors.white },
  inlineMapEmpty: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 12,
  },
  inlineMapEmptyIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#E0F2E9",
    alignItems: "center",
    justifyContent: "center",
  },
  inlineMapEmptyTitle: { fontSize: 13, fontWeight: "800", color: colors.ink },
  inlineMapEmptySub: { fontSize: 11, color: colors.muted, marginTop: 2 },
  inlineMapOpenPill: {
    backgroundColor: "#075B43",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  inlineMapOpenPillText: { fontSize: 11, fontWeight: "700", color: colors.white },
  locationDisplayCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F6FAF7",
    borderWidth: 1,
    borderColor: "#CBE5D7",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  locationDisplayIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#E0F2E9",
    alignItems: "center",
    justifyContent: "center",
  },
  locationDisplayArea: { fontSize: 14, fontWeight: "700", color: colors.ink },
  locationDisplaySub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  locationDisplayChange: { fontSize: 12, fontWeight: "800", color: "#075B43" },

  // Collapsible Advanced Section
  brandNudgeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#EEF8F2",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#BFE3D0",
  },
  brandNudgeIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  brandNudgeTitle: { fontSize: 13, fontWeight: "800", color: "#075B43" },
  brandNudgeSub: { fontSize: 11, color: "#3D5246", marginTop: 2, lineHeight: 15 },
  advancedCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E5EAE7",
    overflow: "hidden",
  },
  advancedHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  advancedTitle: { fontSize: 14, fontWeight: "700", color: colors.ink },
  advancedSub: { fontSize: 11, color: colors.muted, marginTop: 2 },
  advancedBody: { paddingHorizontal: 16, paddingBottom: 14 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    gap: 12,
  },
  switchTitle: { fontSize: 14, fontWeight: "700", color: colors.ink },
  switchSub: { fontSize: 11, color: colors.muted, marginTop: 2 },
  divider: { height: 1, backgroundColor: "#EEF2F0" },

  deleteLinkWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
  },
  deleteLinkText: { fontSize: 13, fontWeight: "700", color: colors.error },

  actionCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5EAE7",
    gap: 12,
  },
  actionHintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  actionHintText: {
    flex: 1,
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
  },
  primaryCtaWrap: {
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: "#064E3B",
    shadowOpacity: 0.24,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  primaryCta: {
    minHeight: 54,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: "#075B43",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryCtaDisabled: {
    opacity: 0.55,
  },
  primaryCtaText: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.white,
    letterSpacing: 0.2,
  },

  // Category Bottom Sheet
  sheetOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D1D5DB",
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetTitle: { fontSize: 17, fontWeight: "800", color: colors.ink },
  sheetSubtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F3F5F4",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetSearchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F6F8F7",
    borderWidth: 1,
    borderColor: "#E2E8E5",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 12,
  },
  sheetSearchInput: { flex: 1, fontSize: 13, color: colors.ink },
  sheetGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    paddingBottom: 8,
  },
  sheetGridCard: {
    width: "48%",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E6ECE9",
    backgroundColor: "#FAFBFB",
    gap: 6,
  },
  sheetGridCardFull: {
    width: "100%",
  },
  sheetGridCardActive: {
    backgroundColor: "#F0F9F4",
    borderColor: "#075B43",
    borderWidth: 1.5,
  },
  sheetGridCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  sheetIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetIconBoxActive: { backgroundColor: "#075B43" },
  sheetRowTitle: { fontSize: 14, fontWeight: "700", color: colors.ink },
  sheetRowTitleActive: { color: "#075B43" },
  sheetRowSub: { fontSize: 11, color: colors.muted, marginTop: 1 },

  // Map Picker Modal
  mapModalRoot: { flex: 1, backgroundColor: colors.white },
  mapModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  mapBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  mapSearchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 40,
  },
  mapSearchInput: { flex: 1, fontSize: 13, color: colors.ink },
  searchDropdown: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingHorizontal: 14,
  },
  searchResultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.paper,
  },
  searchResultTitle: { fontSize: 13, fontWeight: "700", color: colors.ink },
  searchResultSub: { fontSize: 11, color: colors.muted },
  mapModalFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 10,
  },
  mapPinInfo: { flexDirection: "row", alignItems: "center", gap: 6 },
  mapPinText: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.ink },
});
