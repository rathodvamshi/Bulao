import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ORG_TYPE_LABELS, type OrgSortOption, type OrgType } from "@bulao/domain";
import { useAuth } from "../auth";
import { useLocation } from "../store/location";
import { organizationApi, type OrganizationSearchItem } from "../api/organizationApi";
import {
  CACHE_TIERS,
  normalizeLocationKey,
  queryKeys,
  queryScopeId,
} from "../api/queryConfig";
import { AppImage } from "./AppImage";
import { Failure, colors } from "./ui";

const SORT_OPTIONS: Array<{ value: OrgSortOption; label: string }> = [
  { value: "recommended", label: "Recommended" },
  { value: "nearest", label: "Nearest" },
  { value: "farthest", label: "Farthest" },
  { value: "highest_rated", label: "Highest Rated" },
  { value: "hiring_now", label: "Hiring Now" },
];

const RADIUS_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: 5, label: "5 km" },
  { value: 10, label: "10 km" },
  { value: 25, label: "25 km" },
  { value: null, label: "All" },
];

interface Props {
  searchQuery: string;
  onSwitchToJobs?: () => void;
}

export function OrganizationDiscoveryView({ searchQuery, onSwitchToJobs }: Props) {
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);
  const activeLoc = useLocation((s) => s.location);

  const [debouncedQ, setDebouncedQ] = useState(searchQuery);
  const [sort, setSort] = useState<OrgSortOption>("recommended");
  const [radiusKm, setRadiusKm] = useState<number | null>(25);
  const [hiringNow, setHiringNow] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const locKey = normalizeLocationKey(activeLoc);

  const orgQuery = useQuery({
    queryKey: queryKeys.organizationSearch(
      scopeId,
      locKey,
      debouncedQ,
      sort,
      radiusKm,
      hiringNow,
      verifiedOnly,
    ),
    queryFn: ({ signal }) =>
      organizationApi.search(
        {
          q: debouncedQ || undefined,
          lat: activeLoc?.latitude,
          lng: activeLoc?.longitude,
          radiusKm: radiusKm ?? undefined,
          sort,
          hiringNow: hiringNow || undefined,
          verifiedOnly: verifiedOnly || undefined,
          limit: 30,
        },
        token,
        signal,
      ),
    staleTime: CACHE_TIERS.feed.staleTime,
  });

  const items = orgQuery.data?.items || [];

  const renderCard = ({ item }: { item: OrganizationSearchItem }) => {
    const typeLabel =
      item.orgType === "other" && item.customOrgType
        ? item.customOrgType
        : ORG_TYPE_LABELS[(item.orgType as OrgType) || "other"] || "Business";
    return (
      <Pressable
        onPress={() => router.push(`/profile/${item.ownerUserId}?role=provider&orgId=${encodeURIComponent(item.id)}`)}
        style={styles.card}
      >
        <View style={styles.cardRow}>
          {item.logoUrl ? (
            <AppImage source={{ uri: item.logoUrl }} style={styles.logo} />
          ) : (
            <View style={styles.logoFallback}>
              <Ionicons name="business" size={22} color={colors.green} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.orgName} numberOfLines={1}>
                {item.name}
              </Text>
              {item.verificationStatus === "verified" ? (
                <Ionicons name="checkmark-circle" size={15} color="#0F766E" />
              ) : null}
            </View>
            <Text style={styles.metaText} numberOfLines={1}>
              {typeLabel} · {item.area}
              {item.distanceKm !== null ? ` · ~${item.distanceKm} km` : ""}
            </Text>
            <View style={styles.badgeRow}>
              {item.isNew ? (
                <View style={styles.newPill}>
                  <Text style={styles.newText}>New</Text>
                </View>
              ) : (
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={11} color="#B45309" />
                  <Text style={styles.ratingText}>
                    {item.rating?.toFixed(1)} ({item.totalReviews})
                  </Text>
                </View>
              )}
              <View
                style={[
                  styles.jobsPill,
                  item.activeJobsCount === 0 && styles.jobsPillEmpty,
                ]}
              >
                <Text
                  style={[
                    styles.jobsPillText,
                    item.activeJobsCount === 0 && styles.jobsPillEmptyText,
                  ]}
                >
                  {item.activeJobsCount > 0
                    ? `${item.activeJobsCount} open ${item.activeJobsCount === 1 ? "job" : "jobs"}`
                    : "No open jobs"}
                </Text>
              </View>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.filtersWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {RADIUS_OPTIONS.map((opt) => {
            const active = radiusKm === opt.value;
            return (
              <Pressable
                key={String(opt.value)}
                onPress={() => setRadiusKm(opt.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => setHiringNow((v) => !v)}
            style={[styles.chip, hiringNow && styles.chipActive]}
          >
            <Text style={[styles.chipText, hiringNow && styles.chipTextActive]}>
              Hiring Now
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setVerifiedOnly((v) => !v)}
            style={[styles.chip, verifiedOnly && styles.chipActive]}
          >
            <Text style={[styles.chipText, verifiedOnly && styles.chipTextActive]}>
              Verified Only
            </Text>
          </Pressable>
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {SORT_OPTIONS.map((opt) => {
            const active = sort === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => setSort(opt.value)}
                style={[styles.sortChip, active && styles.sortChipActive]}
              >
                <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {orgQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.green} />
        </View>
      ) : orgQuery.isError ? (
        <View style={styles.center}>
          <Failure
            error={orgQuery.error}
            retry={() => void orgQuery.refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderCard}
          contentContainerStyle={{ padding: 14, paddingBottom: 110 }}
          refreshControl={
            <RefreshControl
              refreshing={orgQuery.isRefetching}
              onRefresh={() => orgQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Ionicons name="business-outline" size={30} color={colors.muted} />
              <Text style={styles.emptyTitle}>No organizations found</Text>
              <Text style={styles.emptySub}>
                {debouncedQ
                  ? `No business page matched "${debouncedQ}" nearby.`
                  : "Try widening your distance filter or searching by name."}
              </Text>
              {debouncedQ && onSwitchToJobs ? (
                <Pressable onPress={onSwitchToJobs} style={styles.fallbackBtn}>
                  <Text style={styles.fallbackBtnText}>
                    Search jobs mentioning "{debouncedQ}"
                  </Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filtersWrap: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.white,
    gap: 6,
  },
  chipsRow: { paddingHorizontal: 14, gap: 8, alignItems: "center" },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.ink },
  chipTextActive: { color: colors.white },
  sortChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
  },
  sortChipActive: { backgroundColor: colors.ink },
  sortChipText: { fontSize: 11, fontWeight: "600", color: colors.muted },
  sortChipTextActive: { color: colors.white },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 46, height: 46, borderRadius: 12 },
  logoFallback: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.greenLight,
    justifyContent: "center",
    alignItems: "center",
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  orgName: { fontSize: 15, fontWeight: "700", color: colors.ink, flexShrink: 1 },
  metaText: { fontSize: 12, color: colors.muted, marginTop: 2 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  newPill: {
    backgroundColor: "#E0F2FE",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  newText: { fontSize: 11, fontWeight: "700", color: "#0369A1" },
  ratingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  ratingText: { fontSize: 11, fontWeight: "700", color: "#B45309" },
  jobsPill: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  jobsPillEmpty: { backgroundColor: "#F1F5F9" },
  jobsPillText: { fontSize: 11, fontWeight: "700", color: "#15803D" },
  jobsPillEmptyText: { color: colors.muted },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: colors.ink, marginTop: 8 },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: "center", marginTop: 4 },
  fallbackBtn: {
    marginTop: 12,
    backgroundColor: colors.greenLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  fallbackBtnText: { fontSize: 13, fontWeight: "700", color: colors.green },
});
