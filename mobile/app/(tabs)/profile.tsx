import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, View, Text, StyleSheet, ScrollView, RefreshControl, Pressable, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "../../src/api/client";
import {
  CACHE_TIERS,
  queryKeys,
  queryScopeId,
  shouldShowSkeleton,
} from "../../src/api/queryConfig";
import { useAuth } from "../../src/auth";
import { Screen, Copy, Button, Failure, colors } from "../../src/components/ui";
import { AppImage } from "../../src/components/AppImage";
import { t } from "../../src/i18n/en";
import { setTabBarHidden } from "../../src/navigation/tabBarMotion";

import { CommonIdentityCard } from "../../src/features/profile/components/CommonIdentityCard";
import { RoleSwitcher } from "../../src/features/profile/components/RoleSwitcher";
import { ProfileRoleContainer } from "../../src/features/profile/components/ProfileRoleContainer";
import { ProviderProfileView } from "../../src/features/profile/components/ProviderProfileView";
import { SeekerProfileView } from "../../src/features/profile/components/SeekerProfileView";
import { ServiceProfileView } from "../../src/features/profile/components/ServiceProfileView";
import { ProfileIdentityCardSkeleton } from "../../src/components/TabScreenSkeletons";
import type {
  ProfileRole,
  CommonProfileData,
  ProviderRoleData,
  SeekerRoleData,
  ServiceRoleData,
  ServiceItem,
  ReviewItem,
} from "../../src/features/profile/types";

type ProviderStatsResponse = {
  jobsPosted: number;
  active: number;
  interested: number;
  hired: number;
  completed: number;
  acceptedJobs?: number;
  activeJobsPosted?: number;
};

type ProfileDetailResponse = {
  id: string;
  name: string;
  area: string;
  photoUrl: string | null;
  rating: number | null;
  totalReviews?: number;
  totalFeedback?: number;
  stars5?: number;
  stars4?: number;
  stars3?: number;
  stars2?: number;
  stars1?: number;
  completed: number;
  acceptedJobs?: number;
  jobsPosted?: number;
  activeJobsPosted?: number;
  reviews: {
    id?: string;
    stars: number;
    body: string;
    author: string;
    authorId?: string;
    authorPhotoUrl?: string | null;
    createdAt?: number;
    jobTitle?: string;
  }[];
};

export default function Profile() {
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const client = useQueryClient();
  const params = useLocalSearchParams<{ role?: ProfileRole }>();

  // Default to provider role if opened from provider home or unspecified
  const [role, setRole] = useState<ProfileRole>(params.role || "provider");
  const lastScrollY = useRef(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const compactHeaderRef = useRef(false);
  const [compactHeaderVisible, setCompactHeaderVisible] = useState(false);
  const handleProfileScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const nextY = Math.max(0, event.nativeEvent.contentOffset.y);
    scrollY.setValue(nextY);
    if (nextY > 48 && !compactHeaderRef.current) {
      compactHeaderRef.current = true;
      setCompactHeaderVisible(true);
    } else if (nextY < 18 && compactHeaderRef.current) {
      compactHeaderRef.current = false;
      setCompactHeaderVisible(false);
    }
    const delta = nextY - lastScrollY.current;
    if (delta > 12) setTabBarHidden(true);
    else if (delta < -12 || nextY < 8) setTabBarHidden(false);
    lastScrollY.current = nextY;
  }, [scrollY]);

  // 1. Common Identity Query
  const meQuery = useQuery<CommonProfileData>({
    queryKey: queryKeys.me(queryScopeId(userId, token)),
    enabled: !!token,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    placeholderData: (previousData) => previousData,
    queryFn: () => api<CommonProfileData>("/users/me"),
  });

  const resolvedScopeId = queryScopeId(userId || meQuery.data?.id, token);

  // 2. Provider Stats Query
  const statsQuery = useQuery<ProviderStatsResponse>({
    queryKey: queryKeys.providerStats(resolvedScopeId, "all"),
    enabled: !!token && !!resolvedScopeId,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    placeholderData: (previousData) => previousData,
    queryFn: () => api<ProviderStatsResponse>("/jobs/provider/stats?period=all"),
  });

  // 3. User Reputation & Reviews Query (Role-Specific)
  const profileDetailQuery = useQuery<ProfileDetailResponse>({
    queryKey: queryKeys.profiles(resolvedScopeId, role),
    enabled: !!token && !!(userId || meQuery.data?.id),
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    placeholderData: (previousData) => previousData,
    queryFn: () =>
      api<ProfileDetailResponse>(
        `/profiles/${userId || meQuery.data!.id}?role=${encodeURIComponent(role)}`,
      ),
  });

  useFocusEffect(
    useCallback(() => {
      lastScrollY.current = 0;
      setTabBarHidden(false);
      const tasks: Promise<unknown>[] = [
        client.refetchQueries({ queryKey: queryKeys.me(resolvedScopeId), stale: true }),
        client.refetchQueries({ queryKey: queryKeys.profiles(resolvedScopeId, role), stale: true }),
        client.refetchQueries({ queryKey: queryKeys.myServices(resolvedScopeId), stale: true }),
      ];
      if (role === "provider") {
        tasks.push(client.refetchQueries({ queryKey: queryKeys.providerStats(resolvedScopeId, "all"), stale: true }));
      } else if (role === "service") {
        tasks.push(
          client.refetchQueries({ queryKey: queryKeys.serviceProviderStats(resolvedScopeId), stale: true }),
          client.refetchQueries({ queryKey: queryKeys.serviceActivitySummary(resolvedScopeId), stale: true }),
        );
      }
      void Promise.allSettled(tasks);
      return () => setTabBarHidden(false);
    }, [client, resolvedScopeId, role]),
  );

  // 4. My Published Services Query
  const myServicesQuery = useQuery<ServiceItem[]>({
    queryKey: queryKeys.myServices(resolvedScopeId),
    enabled: !!token,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    placeholderData: (previousData) => previousData,
    queryFn: () => api<ServiceItem[]>("/services/mine"),
  });

  // 5. Service Provider Stats Query (for service mode metrics)
  const serviceStatsQuery = useQuery<{
    jobsPosted: number;
    active: number;
    interested: number;
    hired: number;
    completed: number;
    pendingResponses?: number;
  }>({
    queryKey: queryKeys.serviceProviderStats(resolvedScopeId),
    enabled: !!token && role === "service",
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    placeholderData: (previousData) => previousData,
    queryFn: () => api("/services/provider/stats?period=all"),
  });

  // 6. Service Activity Interactions Query
  const serviceActivityQuery = useQuery<{ interactions?: any[] }>({
    queryKey: queryKeys.serviceActivitySummary(resolvedScopeId),
    enabled: !!token && role === "service",
    queryFn: async () => {
      try {
        const recent = await api<any[]>("/services/provider/recent");
        if (Array.isArray(recent)) {
          const currentId = meQuery.data?.id;
          const reqItems = recent
            .filter((r) => r.applicantCount === 1 || !["PUBLISHED", "PAUSED"].includes(r.status))
            .map((r) => ({
              ...r,
              kind: "service",
              ownerId: currentId,
            }));
          return { interactions: reqItems };
        }
      } catch {
        // safe fallback
      }
      return { interactions: [] };
    },
    staleTime: CACHE_TIERS.feed.staleTime,
    gcTime: CACHE_TIERS.feed.gcTime,
  });

  useEffect(() => {
    if (params.role) {
      setRole(params.role);
    } else if (myServicesQuery.data && myServicesQuery.data.length > 0) {
      setRole("service");
    }
  }, [params.role, myServicesQuery.data]);

  const isRefreshing =
    meQuery.isRefetching ||
    statsQuery.isRefetching ||
    myServicesQuery.isRefetching ||
    serviceStatsQuery.isRefetching ||
    serviceActivityQuery.isRefetching;
  const onRefresh = () => {
    void client.invalidateQueries({ queryKey: ["me"] });
    void client.invalidateQueries({ queryKey: ["provider-stats"] });
    void client.invalidateQueries({ queryKey: ["profiles"] });
    void client.invalidateQueries({ queryKey: ["my-services"] });
    void client.invalidateQueries({ queryKey: ["service-provider-stats"] });
    void client.invalidateQueries({ queryKey: ["service-activity-summary"] });
  };

  // ── Provider Role Data Assembly ─────────────────────────────────────────────
  const providerData: ProviderRoleData = useMemo(() => {
    const stats = statsQuery.data;
    const detail = profileDetailQuery.data;
    const revs: ReviewItem[] = (detail?.reviews || []).map((r, i) => ({
      id: r.id || `rev-${i}`,
      stars: r.stars,
      body: r.body,
      author: r.author || "Local Worker",
      jobTitle: r.jobTitle || "Verified Work Completion",
    }));

    const jobsPosted = detail?.jobsPosted ?? stats?.jobsPosted ?? 0;
    const active = detail?.activeJobsPosted ?? stats?.active ?? 0;
    const hired = detail?.acceptedJobs ?? stats?.acceptedJobs ?? stats?.hired ?? 0;
    const completed = detail?.completed ?? stats?.completed ?? 0;

    const starDistribution =
      detail?.stars5 != null
        ? {
            stars5: detail.stars5,
            stars4: detail.stars4 || 0,
            stars3: detail.stars3 || 0,
            stars2: detail.stars2 || 0,
            stars1: detail.stars1 || 0,
          }
        : undefined;

    return {
      jobsPosted,
      active,
      interested: stats?.interested || 0,
      hired,
      completed,
      rating: detail?.rating ?? null,
      totalReviews: detail?.totalReviews ?? revs.length,
      starDistribution,
      feedbackTags: [],
      badges: [],
      reviews: revs,
    };
  }, [statsQuery.data, profileDetailQuery.data]);

  // ── Seeker Role Data Assembly ───────────────────────────────────────────────
  const seekerData: SeekerRoleData = useMemo(() => {
    const detail = profileDetailQuery.data;
    const starDistribution =
      detail?.stars5 != null
        ? {
            stars5: detail.stars5,
            stars4: detail.stars4 || 0,
            stars3: detail.stars3 || 0,
            stars2: detail.stars2 || 0,
            stars1: detail.stars1 || 0,
          }
        : undefined;

    return {
      rating: detail?.rating ?? null,
      totalReviews: detail?.totalReviews ?? detail?.reviews?.length ?? 0,
      completed: detail?.completed ?? 0,
      starDistribution,
      reviews: (detail?.reviews || []).map((r, i) => ({
        id: r.id || `sr-${i}`,
        stars: r.stars,
        body: r.body,
        author: r.author || "Employer",
        jobTitle: r.jobTitle || "Completed job",
      })),
    };
  }, [profileDetailQuery.data]);

  // ── Service Role Data Assembly ──────────────────────────────────────────────
  const serviceData: ServiceRoleData = useMemo(() => {
    const servicesList = myServicesQuery.data || [];
    const interactions = serviceActivityQuery.data?.interactions || [];
    const userId = meQuery.data?.id;

    // Requests for my services
    const myServiceRequests = interactions.filter(
      (i) => i.kind === "service" && i.ownerId === userId,
    );
    const activeRequests = myServiceRequests.filter(
      (i) => i.status === "ACCEPTED" || i.status === "IN_PROGRESS",
    ).length;
    const pendingRequests = myServiceRequests.filter(
      (i) => i.status === "PENDING",
    ).length;
    const completedRequestsCount = myServiceRequests.filter(
      (i) => i.status === "COMPLETED",
    ).length;

    // Aggregate completed bookings across services + interactions
    const totalCompleted = Math.max(
      servicesList.reduce(
        (acc, service) => acc + (service.completedBookings || 0),
        0,
      ),
      serviceStatsQuery.data?.completed || 0,
      completedRequestsCount,
    );
    const maxRadius =
      servicesList.length > 0
        ? servicesList.reduce((max, service) => Math.max(max, service.radiusKm || 0), 0)
        : null;
    // Aggregate rating across services
    const ratedServices = servicesList.filter((s) => (s.totalReviews || 0) > 0 && s.rating !== null);
    const ratedReviewCount = ratedServices.reduce(
      (acc, service) => acc + service.totalReviews,
      0,
    );
    const avgServiceRating = ratedReviewCount > 0
      ? Number((ratedServices.reduce(
          (acc, service) => acc + (service.rating || 0) * service.totalReviews,
          0,
        ) / ratedReviewCount).toFixed(1))
      : null;
    const totalServiceReviews = servicesList.reduce(
      (acc, s) => acc + (s.totalReviews || 0),
      0
    );

    const starDistribution = servicesList.reduce(
      (acc, s) => {
        if (s.ratingBreakdown) {
          acc.stars5 += s.ratingBreakdown.stars5 || 0;
          acc.stars4 += s.ratingBreakdown.stars4 || 0;
          acc.stars3 += s.ratingBreakdown.stars3 || 0;
          acc.stars2 += s.ratingBreakdown.stars2 || 0;
          acc.stars1 += s.ratingBreakdown.stars1 || 0;
        } else if (s.reviews?.length) {
          for (const r of s.reviews) {
            if (r.stars === 5) acc.stars5++;
            else if (r.stars === 4) acc.stars4++;
            else if (r.stars === 3) acc.stars3++;
            else if (r.stars === 2) acc.stars2++;
            else if (r.stars === 1) acc.stars1++;
          }
        }
        return acc;
      },
      { stars5: 0, stars4: 0, stars3: 0, stars2: 0, stars1: 0 },
    );

    const profileData = role === "service" ? profileDetailQuery.data : null;
    const finalDistribution = {
      stars5: Math.max(starDistribution.stars5, profileData?.stars5 || 0),
      stars4: Math.max(starDistribution.stars4, profileData?.stars4 || 0),
      stars3: Math.max(starDistribution.stars3, profileData?.stars3 || 0),
      stars2: Math.max(starDistribution.stars2, profileData?.stars2 || 0),
      stars1: Math.max(starDistribution.stars1, profileData?.stars1 || 0),
    };

    const finalRating =
      avgServiceRating ??
      (profileData?.rating != null ? Number(profileData.rating) : null);
    const finalTotalReviews = Math.max(
      totalServiceReviews,
      profileData?.totalReviews || 0,
    );

    // Deduplicate all feedback across per-service listings & profile reviews
    const seenReviewIds = new Set<string>();
    const allFeedback: NonNullable<ServiceRoleData["recentFeedback"]> = [];

    for (const service of servicesList) {
      for (const review of service.reviews || []) {
        const id = review.id || `${service.id}-${review.createdAt}-${review.authorName}`;
        if (!seenReviewIds.has(id)) {
          seenReviewIds.add(id);
          allFeedback.push({
            ...review,
            id,
            serviceTitle: service.title || service.categoryName,
          });
        }
      }
    }

    if (profileData?.reviews) {
      for (const r of profileData.reviews) {
        const id = r.id || `prof-${r.author}`;
        if (!seenReviewIds.has(id)) {
          seenReviewIds.add(id);
          allFeedback.push({
            id,
            stars: r.stars,
            body: r.body || "",
            createdAt: r.createdAt || Date.now(),
            authorName: r.author || "Customer",
            authorId: r.authorId,
            authorPhoto: r.authorPhotoUrl,
            serviceTitle: r.jobTitle || "Verified Service",
          });
        }
      }
    }

    allFeedback.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    return {
      rating: finalRating,
      totalReviews: finalTotalReviews,
      completed: totalCompleted,
      radiusKm: maxRadius,
      services: servicesList,
      recentFeedback: allFeedback,
      starDistribution: finalDistribution,
      activeRequests,
      pendingRequests,
    };
  }, [
    myServicesQuery.data,
    serviceActivityQuery.data,
    meQuery.data?.id,
    serviceStatsQuery.data,
    role,
    profileDetailQuery.data,
  ]);

  // ── Not signed in ───────────────────────────────────────────────────────────
  if (!token) {
    return (
      <Screen>
        <View style={styles.heroSection}>
          <View style={styles.iconCircle}>
            <Ionicons name="person-outline" size={42} color={colors.green} />
          </View>
          <Text style={styles.heroTitle}>Your Profile</Text>
          <Copy center>
            Sign in to manage your profile, view employer reputation, and post jobs.
          </Copy>
        </View>
        <Button label={t("signIn")} onPress={() => router.push("/auth")} />
      </Screen>
    );
  }

  const profileData: CommonProfileData = {
    id: meQuery.data?.id || auth.user?.id || "user",
    name: meQuery.data?.name || auth.user?.name || "User",
    area: meQuery.data?.area || auth.user?.area || "",
    phone: meQuery.data?.phone || auth.user?.phone,
    phoneVerified: meQuery.data?.phoneVerified ?? 1,
    photoUrl: meQuery.data?.photoUrl || null,
    createdAt: meQuery.data?.createdAt,
  };
  const hasProfileData = Boolean(meQuery.data || auth.user);

  const compactHeaderOpacity = scrollY.interpolate({
    inputRange: [18, 52, 88],
    outputRange: [0, 0.45, 1],
    extrapolate: "clamp",
  });
  const compactHeaderY = scrollY.interpolate({
    inputRange: [18, 88],
    outputRange: [-14, 0],
    extrapolate: "clamp",
  });
  const expandedHeaderOpacity = scrollY.interpolate({
    inputRange: [0, 28, 72],
    outputRange: [1, 0.82, 0],
    extrapolate: "clamp",
  });

  return (
    <Screen
      onScroll={handleProfileScroll}
      overlay={(
        <Animated.View
          pointerEvents={compactHeaderVisible ? "box-none" : "none"}
          style={[
            styles.compactHeader,
            { top: -insets.top, minHeight: 62 + insets.top, paddingTop: insets.top + 8 },
            { opacity: compactHeaderOpacity, transform: [{ translateY: compactHeaderY }] },
          ]}
        >
          <View style={styles.compactHeaderIdentity}>
            {profileData.photoUrl ? (
              <AppImage
                source={{ uri: profileData.photoUrl }}
                style={styles.compactAvatar}
                accessibilityLabel={`${profileData.name}'s profile photo`}
              />
            ) : (
              <View style={styles.compactAvatarFallback}>
                <Text style={styles.compactAvatarInitials}>
                  {profileData.name.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "U"}
                </Text>
              </View>
            )}
            <View style={styles.compactIdentityCopy}>
              <Text style={styles.compactHeaderTitle}>Profile</Text>
              <Text style={styles.compactHeaderName} numberOfLines={1}>{profileData.name}</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open settings"
            onPress={() => router.push("/settings")}
            style={[styles.settingsButton, styles.compactSettingsButton]}
            hitSlop={8}
          >
            <Ionicons name="settings-outline" size={20} color="#FFFFFF" />
          </Pressable>
        </Animated.View>
      )}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[colors.green]}
            tintColor={colors.green}
          />
        }
        onScroll={handleProfileScroll}
        scrollEventThrottle={16}
      >
        {/* ── Top Header ── */}
        <Animated.View style={[styles.header, { opacity: expandedHeaderOpacity }]}>
          <View>
            <Text style={styles.pageTitle}>Profile</Text>
            <Text style={styles.pageSubtitle}>
              Shared identity &amp; role credentials
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open settings"
            onPress={() => router.push("/settings")}
            style={styles.settingsButton}
            hitSlop={8}
          >
            <Ionicons name="settings-outline" size={20} color={colors.greenDark} />
          </Pressable>
        </Animated.View>

        {/* ── 1. Unified Common Identity Card ── */}
        {meQuery.isError && !hasProfileData ? (
          <View style={styles.identityError}>
            <Failure error={meQuery.error} retry={() => void meQuery.refetch()} />
          </View>
        ) : hasProfileData ? (
          <CommonIdentityCard profile={profileData} />
        ) : (
          <ProfileIdentityCardSkeleton />
        )}

        {/* ── 2. Unified Role Dossier Parent Box ── */}
        <ProfileRoleContainer
          activeRole={role}
          switcher={(
            <RoleSwitcher
              activeRole={role}
              onSelectRole={setRole}
              serviceCount={myServicesQuery.data?.length || 0}
            />
          )}
          notice={
            myServicesQuery.data &&
            myServicesQuery.data.length > 0 &&
            role !== "service" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setRole("service")}
                style={styles.serviceSwitchNotice}
              >
                <View style={styles.serviceNoticeIconCircle}>
                  <Ionicons name="flash" size={16} color="#D97706" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.serviceNoticeTitle}>
                    {myServicesQuery.data.length} Published{" "}
                    {myServicesQuery.data.length === 1 ? "Service" : "Services"}{" "}
                    Live
                  </Text>
                  <Text style={styles.serviceNoticeSub}>
                    Tap to view ratings, pricing &amp; manage your service profile
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color="#D97706" />
              </Pressable>
            ) : null
          }
        >
          {role === "provider" && (
            <ProviderProfileView
              data={providerData}
              isOwner={true}
              overviewLoading={shouldShowSkeleton(statsQuery.isPending, statsQuery.data)}
              contentLoading={shouldShowSkeleton(profileDetailQuery.isPending, profileDetailQuery.data)}
            />
          )}
          {role === "seeker" && (
            <SeekerProfileView
              data={seekerData}
              profile={profileData}
              isOwner={true}
              loading={shouldShowSkeleton(profileDetailQuery.isPending, profileDetailQuery.data)}
            />
          )}
          {role === "service" && (
            <ServiceProfileView
              data={serviceData}
              isOwner={true}
              loading={shouldShowSkeleton(myServicesQuery.isPending, myServicesQuery.data)}
              error={myServicesQuery.isError && !myServicesQuery.data ? "Your service listings couldn't be loaded." : undefined}
              onRetry={() => void myServicesQuery.refetch()}
            />
          )}
        </ProfileRoleContainer>

      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 28,
    gap: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 50,
    paddingTop: 4,
    paddingBottom: 2,
  },
  compactHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: "#0D382F",
    borderBottomWidth: 1,
    borderBottomColor: "#245548",
    shadowColor: "#061C16",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 7,
    elevation: 3,
  },
  compactHeaderIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 },
  compactIdentityCopy: { flex: 1, minWidth: 0, gap: 1 },
  compactHeaderTitle: { fontSize: 11, fontWeight: "700", color: "#A9C9BB" },
  compactHeaderName: { maxWidth: "100%", fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
  compactAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.greenLight, borderWidth: 1, borderColor: "#D4E7DB" },
  compactAvatarFallback: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.greenLight, borderWidth: 1, borderColor: "#D4E7DB" },
  compactAvatarInitials: { fontSize: 12, fontWeight: "800", color: colors.greenDark },
  pageTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontSize: 12,
    color: colors.mutedLight,
    marginTop: 2,
  },
  settingsButton: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: "#E3EAE5",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  compactSettingsButton: {
    backgroundColor: "#174A3D",
    borderColor: "#3A6A59",
    shadowColor: "#061C16",
  },
  heroSection: {
    alignItems: "center",
    paddingVertical: 36,
    gap: 12,
  },
  iconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: colors.greenLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: colors.ink,
  },
  serviceSwitchNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFBEB",
    padding: 13,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#FDE68A",
    marginVertical: 2,
  },
  serviceNoticeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  serviceNoticeTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#B45309",
  },
  serviceNoticeSub: {
    fontSize: 11,
    color: "#92400E",
    marginTop: 1,
  },
  identityError: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#FFF6F3",
    borderWidth: 1,
    borderColor: "#F1D7CF",
  },
});
