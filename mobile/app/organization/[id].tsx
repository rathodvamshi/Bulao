import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ORG_TYPE_LABELS, type OrgType } from "@bulao/domain";
import { useAuth } from "../../src/auth";
import { organizationApi } from "../../src/api/organizationApi";
import {
  CACHE_TIERS,
  invalidateOrganizationQueries,
  queryKeys,
  queryScopeId,
} from "../../src/api/queryConfig";
import { Button, Failure, colors } from "../../src/components/ui";
import { AppImage } from "../../src/components/AppImage";

function formatPay(payPaise: number, payUnit: string): string {
  const rs = Math.round((payPaise || 0) / 100);
  return `₹${rs.toLocaleString("en-IN")}/${payUnit || "job"}`;
}

function formatMemberSince(createdAt?: number): string {
  if (!createdAt) return "Active on Bulao";
  const date = new Date(createdAt > 1e11 ? createdAt : createdAt * 1000);
  if (Number.isNaN(date.getTime())) return "Active on Bulao";
  const month = date.toLocaleString("en-US", { month: "short" });
  return `Since ${month} ${date.getFullYear()}`;
}

function getOrgInitials(name?: string | null): string {
  return (
    (name || "B")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "B"
  );
}

export default function OrganizationPublicScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orgId = Array.isArray(id) ? id[0] : id || "";
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"jobs" | "services">("jobs");
  const safeBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(auth.status === "authenticated" ? "/(tabs)" : "/");
  };

  const orgQuery = useQuery({
    queryKey: queryKeys.organizationDetail(orgId, scopeId),
    enabled: Boolean(orgId),
    queryFn: ({ signal }) => organizationApi.getPublic(orgId, token, signal),
    staleTime: CACHE_TIERS.feed.staleTime,
  });

  const followMutation = useMutation({
    mutationFn: async (currentlyFollowing: boolean) => {
      if (!token) {
        router.push("/auth");
        return null;
      }
      const targetId = orgQuery.data?.id || orgId;
      return currentlyFollowing
        ? organizationApi.unfollow(token, targetId)
        : organizationApi.follow(token, targetId);
    },
    onSuccess: async (res) => {
      if (!res) return;
      await invalidateOrganizationQueries(queryClient, scopeId, orgQuery.data?.id || orgId);
    },
    onError: (err: any) => {
      Alert.alert("Could not update", err?.message || "Please try again.");
    },
  });

  const reportMutation = useMutation({
    mutationFn: async () => {
      if (!token) {
        router.push("/auth");
        return null;
      }
      return organizationApi.report(
        token,
        orgQuery.data?.id || orgId,
        "fake_impersonation",
      );
    },
    onSuccess: (res) => {
      if (!res) return;
      Alert.alert(
        "Report Submitted",
        "Thank you. Our trust team will review this organization profile.",
      );
    },
    onError: (err: any) => {
      Alert.alert("Report", err?.message || "Could not submit report.");
    },
  });

  const handleShare = async () => {
    const org = orgQuery.data;
    if (!org) return;
    await Share.share({
      message: `${org.name} (${org.area}) on Bulao — View open positions: @${org.handle}`,
    });
  };

  const handleReport = () => {
    Alert.alert(
      "Report Organization",
      "Report this profile if it is impersonating another business or publishing misleading listings.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Submit Report", style: "destructive", onPress: () => reportMutation.mutate() },
      ],
    );
  };

  const org = orgQuery.data;
  const showServicesTab = Boolean(org?.usesServices);
  const typeLabel = ORG_TYPE_LABELS[(org?.orgType as OrgType) || "other"] || "Business";

  if (orgQuery.isPending) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.topBanner}>
          <View style={styles.topBar}>
            <Pressable onPress={safeBack} style={styles.bannerIconBtn} hitSlop={10}>
              <Ionicons name="arrow-back" size={22} color={colors.white} />
            </Pressable>
          </View>
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.green} />
          <Text style={styles.loadingText}>Loading organization profile...</Text>
        </View>
      </View>
    );
  }

  if (orgQuery.isError || !org) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.topBanner}>
          <View style={styles.topBar}>
            <Pressable onPress={safeBack} style={styles.bannerIconBtn} hitSlop={10}>
              <Ionicons name="arrow-back" size={22} color={colors.white} />
            </Pressable>
          </View>
        </View>
        <View style={styles.center}>
          <Failure error={orgQuery.error} retry={() => void orgQuery.refetch()} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
        refreshControl={
          <RefreshControl
            refreshing={orgQuery.isRefetching}
            onRefresh={() => orgQuery.refetch()}
            tintColor={colors.white}
          />
        }
      >
        {/* Full-bleed Official Header Banner */}
        <View style={[styles.topBanner, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topBar}>
            <Pressable onPress={safeBack} style={styles.bannerIconBtn} hitSlop={10}>
              <Ionicons name="arrow-back" size={22} color={colors.white} />
            </Pressable>
            <Text style={styles.bannerLabel} numberOfLines={1}>
              ORGANIZATION PROFILE
            </Text>
            <View style={styles.bannerActions}>
              <Pressable onPress={handleShare} style={styles.bannerIconBtn} hitSlop={10}>
                <Ionicons name="share-outline" size={20} color={colors.white} />
              </Pressable>
              {!org.isOwner ? (
                <Pressable onPress={handleReport} style={styles.bannerIconBtn} hitSlop={10}>
                  <Ionicons name="flag-outline" size={19} color={colors.white} />
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {/* Overlapping Official Identity Card */}
        <View style={styles.contentWrap}>
          <View style={styles.identityCard}>
            <View style={styles.identityHeader}>
              {org.logoUrl ? (
                <AppImage source={{ uri: org.logoUrl }} style={styles.logo} />
              ) : (
                <View style={styles.logoMonogram}>
                  <Text style={styles.logoMonogramText}>{getOrgInitials(org.name)}</Text>
                </View>
              )}

              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.orgName}>{org.name}</Text>
                  {org.verificationStatus === "verified" ? (
                    <View style={styles.verifiedBadge}>
                      <Ionicons name="checkmark-circle" size={14} color="#0F766E" />
                      <Text style={styles.verifiedText}>Verified</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.handleText}>@{org.handle}</Text>
                <View style={styles.metaRow}>
                  <Ionicons name="location-outline" size={13} color={colors.muted} />
                  <Text style={styles.metaText}>
                    {typeLabel} · {org.area}
                  </Text>
                </View>
              </View>
            </View>

            {/* 3-Column Metrics Tiles */}
            <View style={styles.metricsGrid}>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>
                  {org.isNew ? "New" : `${org.rating?.toFixed(1)} ★`}
                </Text>
                <Text style={styles.metricLabel}>
                  {org.isNew ? "No reviews yet" : `${org.totalReviews} reviews`}
                </Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>{org.activeJobsCount}</Text>
                <Text style={styles.metricLabel}>
                  {org.activeJobsCount === 1 ? "Open Job" : "Open Jobs"}
                </Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>{org.followersCount}</Text>
                <Text style={styles.metricLabel}>
                  {org.followersCount === 1 ? "Follower" : "Followers"}
                </Text>
              </View>
            </View>

            {/* Primary Action Button */}
            <View style={styles.ctaWrap}>
              {org.isOwner ? (
                <Button
                  label="Edit & Manage Organization"
                  onPress={() =>
                    router.push(`/organization/manage?id=${encodeURIComponent(org.id)}`)
                  }
                  secondary
                />
              ) : (
                <Button
                  label={
                    followMutation.isPending
                      ? "Updating..."
                      : org.isFollowing
                        ? "Following · Job Alerts Active"
                        : "Follow for Job Alerts"
                  }
                  onPress={() => followMutation.mutate(org.isFollowing)}
                  secondary={org.isFollowing}
                  disabled={followMutation.isPending}
                />
              )}
            </View>
          </View>

          {/* About & Overview Tile */}
          <View style={styles.sectionTile}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTileTitle}>About</Text>
              <Text style={styles.memberSince}>{formatMemberSince(org.createdAt)}</Text>
            </View>
            <Text style={styles.aboutText}>
              {org.about
                ? org.about
                : `${org.name} operates in ${org.area} under ${typeLabel}. Follow this organization to receive notifications whenever new openings are published.`}
            </Text>
            <View style={styles.trustNotice}>
              <Ionicons name="lock-closed-outline" size={14} color={colors.green} />
              <Text style={styles.trustNoticeText}>
                Exact workplace address and direct contact details unlock only after an application is accepted.
              </Text>
            </View>
          </View>

          {/* Jobs & Services Section */}
          {showServicesTab ? (
            <View style={styles.tabRow}>
              <Pressable
                onPress={() => setActiveTab("jobs")}
                style={[styles.tabBtn, activeTab === "jobs" && styles.tabBtnActive]}
              >
                <Text style={[styles.tabText, activeTab === "jobs" && styles.tabTextActive]}>
                  Open Positions ({org.activeJobs.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setActiveTab("services")}
                style={[styles.tabBtn, activeTab === "services" && styles.tabBtnActive]}
              >
                <Text style={[styles.tabText, activeTab === "services" && styles.tabTextActive]}>
                  Services ({org.services.length})
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.listingsHeader}>
              <Text style={styles.listingsTitle}>Open Positions</Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{org.activeJobs.length}</Text>
              </View>
            </View>
          )}

          {activeTab === "jobs" ? (
            org.activeJobs.length === 0 ? (
              <View style={styles.emptyTile}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="briefcase-outline" size={26} color={colors.green} />
                </View>
                <Text style={styles.emptyTitle}>No open positions right now</Text>
                <Text style={styles.emptyBody}>
                  {org.isOwner
                    ? "When you post a job and select this organization, your active openings will appear here."
                    : "Follow this organization above to get notified immediately when they post a new job."}
                </Text>
              </View>
            ) : (
              org.activeJobs.map((job: any) => (
                <Pressable
                  key={job.id}
                  onPress={() => router.push(`/jobs/${job.id}`)}
                  style={styles.listingCard}
                >
                  <View style={styles.listingTop}>
                    <Text style={styles.listingTitle} numberOfLines={1}>
                      {job.title || job.roleName || "Open Position"}
                    </Text>
                    <View style={styles.payBadge}>
                      <Text style={styles.payBadgeText}>
                        {formatPay(job.payPaise, job.payUnit)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.listingMeta} numberOfLines={1}>
                    {job.area} · {job.workers} {job.workers === 1 ? "position" : "positions"}
                  </Text>
                  {job.details ? (
                    <Text style={styles.listingDesc} numberOfLines={2}>
                      {job.details}
                    </Text>
                  ) : null}
                  <View style={styles.listingFooter}>
                    <Text style={styles.viewJobText}>View details & apply</Text>
                    <Ionicons name="arrow-forward" size={14} color={colors.green} />
                  </View>
                </Pressable>
              ))
            )
          ) : org.services.length === 0 ? (
            <View style={styles.emptyTile}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="construct-outline" size={26} color={colors.green} />
              </View>
              <Text style={styles.emptyTitle}>No active services</Text>
              <Text style={styles.emptyBody}>
                This organization has not published any service offerings yet.
              </Text>
            </View>
          ) : (
            org.services.map((svc: any) => (
              <Pressable
                key={svc.id}
                onPress={() => router.push(`/service-details?id=${svc.id}`)}
                style={styles.listingCard}
              >
                <View style={styles.listingTop}>
                  <Text style={styles.listingTitle} numberOfLines={1}>
                    {svc.title || svc.categoryName}
                  </Text>
                  <View style={styles.payBadge}>
                    <Text style={styles.payBadgeText}>{svc.categoryName}</Text>
                  </View>
                </View>
                <Text style={styles.listingMeta} numberOfLines={1}>
                  {svc.area} · {svc.serviceMode || "doorstep"}
                </Text>
                <View style={styles.listingFooter}>
                  <Text style={styles.viewJobText}>View service details</Text>
                  <Ionicons name="arrow-forward" size={14} color={colors.green} />
                </View>
              </Pressable>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  loadingText: { marginTop: 10, fontSize: 13, color: colors.muted, fontWeight: "600" },
  topBanner: {
    backgroundColor: "#075B43",
    paddingBottom: 44,
    paddingHorizontal: 14,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bannerLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "rgba(255,255,255,0.85)",
    letterSpacing: 1,
  },
  bannerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  bannerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  contentWrap: { paddingHorizontal: 16, marginTop: -28 },
  identityCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
  },
  identityHeader: { flexDirection: "row", gap: 14, alignItems: "center" },
  logo: { width: 64, height: 64, borderRadius: 16 },
  logoMonogram: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.greenLight,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: "center",
    alignItems: "center",
  },
  logoMonogramText: { fontSize: 22, fontWeight: "800", color: colors.green },
  nameRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  orgName: { fontSize: 20, fontWeight: "800", color: colors.ink },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#CCFBF1",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  verifiedText: { fontSize: 11, fontWeight: "700", color: "#0F766E" },
  handleText: { fontSize: 12, color: colors.mutedLight, marginTop: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  metaText: { fontSize: 13, color: colors.muted, fontWeight: "600" },
  metricsGrid: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
  },
  metricTile: {
    flex: 1,
    backgroundColor: colors.paper,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
  },
  metricValue: { fontSize: 16, fontWeight: "800", color: colors.ink },
  metricLabel: { fontSize: 11, color: colors.muted, marginTop: 2, fontWeight: "600" },
  ctaWrap: { marginTop: 14 },
  sectionTile: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  sectionTileTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  memberSince: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  aboutText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  trustNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.greenLight,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  trustNoticeText: { flex: 1, fontSize: 12, color: colors.ink, lineHeight: 16 },
  tabRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  tabBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
  },
  tabBtnActive: { backgroundColor: colors.green, borderColor: colors.green },
  tabText: { fontSize: 13, fontWeight: "700", color: colors.ink },
  tabTextActive: { color: colors.white },
  listingsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  listingsTitle: { fontSize: 16, fontWeight: "800", color: colors.ink },
  countPill: {
    backgroundColor: colors.greenLight,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countPillText: { fontSize: 12, fontWeight: "700", color: colors.green },
  emptyTile: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.greenLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  emptyBody: {
    fontSize: 13,
    color: colors.muted,
    textAlign: "center",
    marginTop: 4,
    lineHeight: 18,
  },
  listingCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 10,
  },
  listingTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  listingTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.ink },
  payBadge: {
    backgroundColor: colors.greenLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  payBadgeText: { fontSize: 12, fontWeight: "700", color: colors.green },
  listingMeta: { fontSize: 12, color: colors.muted, marginTop: 4, fontWeight: "600" },
  listingDesc: { fontSize: 13, color: colors.ink, marginTop: 6, lineHeight: 18 },
  listingFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  viewJobText: { fontSize: 12, fontWeight: "700", color: colors.green },
});
