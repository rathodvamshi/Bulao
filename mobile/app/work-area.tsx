import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../src/auth";
import { locationApi } from "../src/api/locationApi";
import { useLocation } from "../src/store/location";
import type { WorkArea } from "@bulao/domain";

export default function WorkAreaScreen() {
  const { user, session } = useAuth();
  const client = useQueryClient();
  const browsing = useLocation((state) => state.location);
  const [radiusKm, setRadiusKm] = useState(10);
  const [enabled, setEnabled] = useState(true);
  const [dirty, setDirty] = useState(false);
  const key = ["work-area", user?.id];
  const query = useQuery({ queryKey: key, queryFn: () => locationApi.getWorkArea(session!.token), enabled: Boolean(session?.token) });
  useEffect(() => {
    if (dirty) return;
    setRadiusKm(query.data?.radiusKm ?? 10);
    setEnabled(query.data?.enabled ?? true);
  }, [query.data, dirty]);
  useEffect(() => { setDirty(false); }, [user?.id]);
  const save = useMutation({
    mutationFn: (area: WorkArea) => locationApi.saveWorkArea(area, session!.token),
    onSuccess: (area) => { client.setQueryData(key, area); setDirty(false); },
  });
  const chooseBase = () => router.push({ pathname: "/location-search", params: { purpose: "work", radiusKm: String(radiusKm), alertsEnabled: String(enabled) } });
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.iconButton}><Ionicons name="arrow-back" size={22} color="#176B58" /></Pressable>
        <Text accessibilityRole="header" style={styles.title}>Work area & alerts</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>Choose where you want to work. Browsing another area won’t change this location.</Text>
        {query.isPending ? <ActivityIndicator color="#176B58" /> : query.isError ? (
          <View style={styles.card}><Text style={styles.body}>Couldn’t load your work area.</Text><Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.secondary}><Text style={styles.link}>Retry</Text></Pressable></View>
        ) : <>
          <View style={styles.card}>
            <Text style={styles.label}>YOUR WORK BASE</Text>
            <Text style={styles.area}>{query.data?.area ?? "Choose a base location"}</Text>
            <Text style={styles.body}>{query.data?.address ?? "Use the place you normally start work from."}</Text>
            <Pressable accessibilityRole="button" disabled={save.isPending} onPress={chooseBase} style={styles.secondary}><Ionicons name="search-outline" size={18} color="#176B58" /><Text style={styles.link}>{query.data ? "Change work base" : "Choose work base"}</Text></Pressable>
            {!query.data && browsing?.address ? <Pressable accessibilityRole="button" disabled={save.isPending} onPress={() => save.mutate({ area: browsing.area, address: browsing.address!, latitude: browsing.latitude, longitude: browsing.longitude, radiusKm, enabled })} style={styles.secondary}><Text style={styles.link}>Use {browsing.area} as my work base</Text></Pressable> : null}
          </View>
          <View style={styles.card}>
            <Text style={styles.area}>How far can you travel?</Text>
            <Text style={styles.body}>Distances are approximate straight-line distances from your work base, not road travel distances.</Text>
            <View style={styles.chips}>{[3, 5, 10, 15, 25, 50].map((radius) => <Pressable key={radius} accessibilityRole="button" accessibilityState={{ selected: radiusKm === radius }} disabled={save.isPending} onPress={() => { setDirty(true); setRadiusKm(radius); }} style={[styles.chip, radiusKm === radius && styles.activeChip]}><Text style={[styles.link, radiusKm === radius && styles.activeText]}>{radius} km</Text></Pressable>)}</View>
            <View style={styles.toggle}><View style={styles.copy}><Text style={styles.area}>Nearby work alerts</Text><Text style={styles.body}>Also requires push notifications to be enabled in Settings.</Text></View><Switch accessibilityLabel="Nearby work alerts" disabled={save.isPending} value={enabled} onValueChange={(value) => { setDirty(true); setEnabled(value); }} trackColor={{ true: "#95CBB1", false: "#D6DED8" }} thumbColor={enabled ? "#176B58" : "#FFFFFF"} /></View>
          </View>
          <Text style={styles.body}>Your service listings keep their own service areas. Setting a work base controls new-job alerts; it does not change where your services are available.</Text>
          {save.isError ? <Text accessibilityRole="alert" style={styles.error}>{save.error.message}</Text> : null}
          {save.isSuccess && !dirty ? <Text accessibilityLiveRegion="polite" style={styles.link}>Work preferences saved.</Text> : null}
          {query.data ? <Pressable accessibilityRole="button" disabled={save.isPending} onPress={() => save.mutate({ ...query.data!, radiusKm, enabled })} style={styles.primary}>{save.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.activeText}>Save preferences</Text>}</Pressable> : null}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F8F5" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, padding: 16 },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 21, fontWeight: "700", color: "#173C2D" },
  content: { padding: 20, gap: 18, width: "100%", maxWidth: 600, alignSelf: "center" },
  intro: { fontSize: 15, lineHeight: 22, color: "#42634F" },
  card: { padding: 18, backgroundColor: "#FFFFFF", borderRadius: 18, gap: 12 },
  label: { fontSize: 11, fontWeight: "700", letterSpacing: 1, color: "#567963" },
  area: { fontSize: 16, fontWeight: "700", color: "#173C2D" },
  body: { fontSize: 13, lineHeight: 20, color: "#5B7465" },
  secondary: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: "#EDF6F0" },
  link: { fontSize: 13, fontWeight: "600", color: "#176B58", flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, minWidth: 72, padding: 12, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#EDF6F0" },
  activeChip: { backgroundColor: "#176B58" },
  activeText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 12 },
  copy: { flex: 1, gap: 4 },
  primary: { minHeight: 48, padding: 12, backgroundColor: "#176B58", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  error: { color: "#A13A30", fontSize: 13, lineHeight: 19 },
});
