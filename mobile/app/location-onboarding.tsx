import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { LocationSheet } from "../src/components/LocationSheet";
import Home from "./(tabs)/index";
import { useAuth } from "../src/auth";
import { locationApi } from "../src/api/locationApi";
import { isValidLocation, useLocation, type SelectedLocation } from "../src/store/location";

export default function LocationOnboarding() {
  const { user, session } = useAuth();
  const [saving, setSaving] = useState(false);
  const [handoffPending, setHandoffPending] = useState(false);
  const saveInFlight = useRef(false);
  const handoffDispatched = useRef(false);
  const handoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (handoffTimerRef.current) {
        clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = null;
      }
    };
  }, []);
  const activeUserId = useLocation((state) => state.activeUserId);
  const location = useLocation((state) => state.location);

  // The root Stack protects the tabs group until this account's location is
  // visible in the store. Navigate only after that guard has re-rendered true.
  useEffect(() => {
    if (handoffDispatched.current || !handoffPending || !user?.id || activeUserId !== user.id || !isValidLocation(location) || !location.address?.trim()) return;
    handoffDispatched.current = true;
    router.replace("/(tabs)");
  }, [handoffPending, user?.id, activeUserId, location]);

  const confirm = useCallback(async (candidate: SelectedLocation) => {
    if (saveInFlight.current || !user?.id || !session?.token || !isValidLocation(candidate) || !candidate.address?.trim()) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await locationApi.saveCurrentLocation({ ...candidate, address: candidate.address.trim() }, session.token);
      if (!isValidLocation(saved) || !saved.address?.trim()) throw new Error("The selected area could not be verified. Please try again.");
      const store = useLocation.getState();
      if (store.activeUserId !== user.id) store.setActiveUser(user.id);
      store.setLocationForUser(user.id, saved);
      store.setPendingLocation(null);
      store.confirmForLaunch(user.id);
      if (handoffTimerRef.current) clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = setTimeout(() => {
        handoffTimerRef.current = null;
        setHandoffPending(true);
      }, 240);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save your location. Please retry.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }, [user?.id, session?.token]);

  return (
    <View style={{ flex: 1, backgroundColor: "#FAF8F2" }}>
      {/* Show the familiar Bulao home beneath the sheet; the root route guard keeps it non-interactive until confirmation. */}
      <Home />
      <LocationSheet mandatory onConfirmed={confirm} isConfirming={saving} confirmationError={saveError} />
    </View>
  );
}
