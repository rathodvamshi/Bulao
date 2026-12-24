import { AppImage as Image } from '../src/components/AppImage';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Pressable,
  Animated,
  Alert,
  ActivityIndicator,
  Modal,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BusinessEmblem } from "../src/components/BusinessEmblem";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../src/api/client";
import { useAuth } from "../src/auth";
import {
  CACHE_TIERS,
  invalidateOrganizationQueries,
  queryKeys,
  queryScopeId,
  shouldShowSkeleton,
} from "../src/api/queryConfig";
import { invalidateJobLifecycleQueries } from "../src/api/jobLifecycleCache";
import { colors, Failure, Button, Copy } from "../src/components/ui";
import { ProfileIdentityCardSkeleton } from "../src/components/TabScreenSkeletons";
import { ProviderBottomNav } from "../src/components/provider/ProviderBottomNav";
import { PageTransition } from "../src/components/PageTransition";

import { CommonIdentityCard } from "../src/features/profile/components/CommonIdentityCard";
import { ProviderProfileView } from "../src/features/profile/components/ProviderProfileView";
import { organizationApi, type OrganizationRecord } from "../src/api/organizationApi";
import type {
  CommonProfileData,
  ProviderRoleData,
  ReviewItem,
} from "../src/features/profile/types";

type ProviderStatsResponse = {
  jobsPosted: number;
  active: number;
  interested: number;
  hired: number;
  completed: number;
  acceptedJobs?: number;
  currentHires?: number;
  activeJobsPosted?: number;
};

type ProfileDetailResponse = {
  id: string;
  name: string;
  area: string;
  photoUrl: string | null;
  phone?: string;
  phoneVerified?: number;
  createdAt?: number;
  rating: number | null;
  totalReviews: number;
  stars5?: number;
  stars4?: number;
  stars3?: number;
  stars2?: number;
  stars1?: number;
  completed: number;
  jobsPosted?: number;
  activeJobsPosted?: number;
  acceptedJobs?: number;
  currentHires?: number;
  reviews: {
    id?: string;
    stars: number;
    body: string;
    author: string;
    authorId?: string;
    authorPhotoUrl?: string | null;
    authorOrgId?: string | null;
    authorIdentity?: "business" | "personal";
    jobTitle?: string;
    createdAt?: number;
  }[];
};

function getInitials(name?: string | null) {
  return (name || "U")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "U";
}

export default function ProviderProfileScreen() {
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const client = useQueryClient();
  const scrollViewRef = useRef<any>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  // Title: fades out and moves up as scroll starts
  const titleOpacity = scrollY.interpolate({
    inputRange: [0, 45],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const titleTranslateY = scrollY.interpolate({
    inputRange: [0, 45],
    outputRange: [0, -14],
    extrapolate: "clamp",
  });

  // Profile Identity: moves upwards towards navbar, scales down into place, and fades in
  const profileOpacity = scrollY.interpolate({
    inputRange: [25, 70],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const profileTranslateY = scrollY.interpolate({
    inputRange: [25, 75],
    outputRange: [22, 0],
    extrapolate: "clamp",
  });
  const profileScale = scrollY.interpolate({
    inputRange: [25, 75],
    outputRange: [1.14, 1],
    extrapolate: "clamp",
  });

  // Navbar Surface: subtle shadow, elevation, and border fade in on scroll
  const navBgOpacity = scrollY.interpolate({
    inputRange: [15, 60],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  const scopeId = queryScopeId(userId, token);

  // 1. User Identity Query
  const meQuery = useQuery<CommonProfileData>({
    queryKey: queryKeys.me(scopeId),
    enabled: !!token,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    queryFn: () => api<CommonProfileData>("/users/me"),
  });

  const resolvedScopeId = queryScopeId(userId || meQuery.data?.id, token);
  const skipMountAnimation = useRef(
    client.getQueryData(queryKeys.me(scopeId)) !== undefined ||
      client.getQueryData(queryKeys.providerStats(resolvedScopeId, "all")) !== undefined ||
      client.getQueryData(queryKeys.profiles(resolvedScopeId, "provider")) !== undefined,
  ).current;

  // 2. Provider Stats Query
  const statsQuery = useQuery<ProviderStatsResponse>({
    queryKey: queryKeys.providerStats(resolvedScopeId, "all"),
    enabled: !!token && !!resolvedScopeId,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    queryFn: () => api<ProviderStatsResponse>("/jobs/provider/stats?period=all"),
  });

  // 3. User Reputation & Reviews Query (automatically follows active Business vs Personal mode)
  const profileDetailQuery = useQuery<ProfileDetailResponse>({
    queryKey: queryKeys.profiles(resolvedScopeId, "provider"),
    enabled: !!token && !!(userId || meQuery.data?.id),
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    queryFn: () => api<ProfileDetailResponse>(`/profiles/${userId || meQuery.data!.id}?role=provider`),
  });

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      void Promise.allSettled([
        client.refetchQueries({ queryKey: queryKeys.me(scopeId), stale: true }),
        client.refetchQueries({ queryKey: queryKeys.providerStats(resolvedScopeId, "all"), stale: true }),
        client.refetchQueries({ queryKey: queryKeys.profiles(resolvedScopeId, "provider"), stale: true }),
      ]);
    }, [client, resolvedScopeId, scopeId, token]),
  );

  const isRefreshing = meQuery.isRefetching || statsQuery.isRefetching;
  const myOrgQuery = useQuery({
    queryKey: queryKeys.myOrganization(scopeId),
    enabled: Boolean(token),
    queryFn: ({ signal }) => organizationApi.getMine(token!, signal),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  const orgItems = myOrgQuery.data?.items ?? [];
  const activeOrg = myOrgQuery.data?.active ?? null;
  const maxOrgs = myOrgQuery.data?.maxOrgs ?? 3;

  type PendingSwitch =
    | { type: "personal"; currentOrgId: string; currentOrgName: string }
    | { type: "org"; org: OrganizationRecord }
    | null;

  const modeSwitchSeqRef = useRef(0);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch>(null);
  const [isModeTransitioning, setIsModeTransitioning] = useState(false);

  const switchModeMutation = useMutation({
    mutationFn: async (target: Exclude<PendingSwitch, null>) => {
      if (!token) return null;
      const expectedSeq = ++modeSwitchSeqRef.current;
      // Cancel in-flight mode-sensitive fetches before mutating so delayed responses cannot overwrite new mode.
      await Promise.all([
        client.cancelQueries({ queryKey: queryKeys.providerStats(resolvedScopeId, "all") }),
        client.cancelQueries({ queryKey: ["profiles", resolvedScopeId] }),
        client.cancelQueries({ queryKey: queryKeys.providerRecentJobs(resolvedScopeId) }),
        client.cancelQueries({ queryKey: ["provider-job-history", resolvedScopeId] }),
      ]);
      if (target.type === "personal") {
        await organizationApi.update(token, target.currentOrgId, { status: "inactive" });
      } else {
        await organizationApi.activate(token, target.org.id);
      }
      const latestMine = await organizationApi.getMine(token);
      return { latestMine, expectedSeq };
    },
    onSuccess: async (payload) => {
      if (!payload || payload.expectedSeq !== modeSwitchSeqRef.current) return;
      setIsModeTransitioning(true);
      if (payload.latestMine) {
        client.setQueryData(queryKeys.myOrganization(scopeId), payload.latestMine);
      }
      setPendingSwitch(null);
      await Promise.all([
        invalidateOrganizationQueries(client, scopeId),
        invalidateJobLifecycleQueries(client, resolvedScopeId),
        client.invalidateQueries({ queryKey: ["profiles", resolvedScopeId] }),
      ]);
    },
    onError: (err: any) => {
      setIsModeTransitioning(false);
      Alert.alert("Could not switch mode", err?.message || "Please try again.");
    },
  });

  useEffect(() => {
    if (
      isModeTransitioning &&
      !switchModeMutation.isPending &&
      !statsQuery.isFetching &&
      !profileDetailQuery.isFetching
    ) {
      setIsModeTransitioning(false);
    }
  }, [
    isModeTransitioning,
    switchModeMutation.isPending,
    statsQuery.isFetching,
    profileDetailQuery.isFetching,
  ]);
  const onRefresh = () => {
    void client.invalidateQueries({ queryKey: queryKeys.me(scopeId) });
    void client.invalidateQueries({ queryKey: queryKeys.providerStats(resolvedScopeId, "all") });
    void client.invalidateQueries({ queryKey: ["profiles", resolvedScopeId] });
    void client.invalidateQueries({ queryKey: queryKeys.myOrganization(scopeId) });
  };

  // Provider Data (Strictly Connected to Real Backend Data)
  const providerData: ProviderRoleData = useMemo(() => {
    const stats = statsQuery.data;
    const detail = profileDetailQuery.data;
    const revs: ReviewItem[] = (detail?.reviews || []).map((r, i) => ({
      id: r.id || `rev-${i}`,
      stars: r.stars,
      body: r.body,
      author: r.author || "Worker",
      authorId: r.authorId,
      authorPhotoUrl: r.authorPhotoUrl,
      authorOrgId: r.authorOrgId,
      authorIdentity: r.authorIdentity,
      jobTitle: r.jobTitle || "Verified Work",
      createdAt: r.createdAt,
    }));

    const totalRev = detail?.totalReviews ?? revs.length;
    const isPhoneVerified = Boolean(
      detail?.phoneVerified ?? meQuery.data?.phoneVerified,
    );
    const jobsPosted = detail?.jobsPosted ?? stats?.jobsPosted ?? 0;
    const active = detail?.activeJobsPosted ?? stats?.active ?? 0;
    const hired = detail?.acceptedJobs ?? stats?.acceptedJobs ?? stats?.hired ?? 0;
    const completedCount = detail?.completed ?? stats?.completed ?? 0;
    const ratingValue = detail?.rating ?? null;

    const badges = [];
    if (isPhoneVerified) {
      badges.push({
        id: "b1",
        title: "Verified Hirer",
        description: "Phone & KYC identity verified on Bulao Trust Network",
        icon: "🛡️",
      });
    }
    if (completedCount > 0) {
      badges.push({
        id: "b2",
        title: "Prompt Payer",
        description: "Confirmed track record of releasing worker wages",
        icon: "⚡",
      });
    }
    if (totalRev > 0 && ratingValue !== null && ratingValue >= 4.5) {
      badges.push({
        id: "b3",
        title: "Top Employer",
        description: "Consistently rated 4.5+ stars by local workers",
        icon: "⭐",
      });
    }
    if (badges.length === 0) {
      badges.push({
        id: "b-new",
        title: "Registered Employer",
        description: "Active member of Bulao employer community",
        icon: "🤝",
      });
    }

    return {
      jobsPosted,
      active,
      interested: stats?.interested ?? 0,
      hired,
      currentHires: detail?.currentHires ?? stats?.currentHires ?? 0,
      completed: completedCount,
      rating: ratingValue,
      totalReviews: totalRev,
      starDistribution: {
        stars5: detail?.stars5 ?? 0,
        stars4: detail?.stars4 ?? 0,
        stars3: detail?.stars3 ?? 0,
        stars2: detail?.stars2 ?? 0,
        stars1: detail?.stars1 ?? 0,
      },
      feedbackTags: [],
      badges,
      reviews: revs,
    };
  }, [statsQuery.data, profileDetailQuery.data, meQuery.data?.phoneVerified]);

  // Unauthenticated
  if (!token) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 10 }]}>
        <View style={styles.heroSection}>
          <View style={styles.iconCircle}>
            <Ionicons name="person-outline" size={44} color="#075B43" />
          </View>
          <Text style={styles.heroTitle}>Provider Profile</Text>
          <Copy center>
            Sign in to manage your hirer profile, view ratings, and post jobs.
          </Copy>
        </View>
        <Button label="Sign In to Bulao" onPress={() => router.push("/auth")} />
        <ProviderBottomNav active="profile" />
      </View>
    );
  }

  // Error
  if (meQuery.isError) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 20 }]}>
        <Failure error={meQuery.error} retry={() => void meQuery.refetch()} />
        <ProviderBottomNav active="profile" />
      </View>
    );
  }

  const myOrg = activeOrg;
  const isBusinessActive = Boolean(myOrg && myOrg.status === "active");

  const profileData: CommonProfileData = {
    id: meQuery.data?.id || auth.user?.id || "user",
    name: meQuery.data?.name || auth.user?.name || "User",
    area: meQuery.data?.area || auth.user?.area || "",
    phone: meQuery.data?.phone || auth.user?.phone,
    phoneVerified: meQuery.data?.phoneVerified ?? profileDetailQuery.data?.phoneVerified ?? 1,
    photoUrl: meQuery.data?.photoUrl || null,
    createdAt: meQuery.data?.createdAt,
    rating: profileDetailQuery.data?.rating ?? null,
  };
  const businessIdentityTarget =
    isBusinessActive && myOrg
      ? {
          id: myOrg.id,
          name: myOrg.name,
          area: myOrg.area,
          logoUrl: myOrg.logoUrl,
        }
      : null;
  const stickyHeaderName = businessIdentityTarget?.name || profileData.name;
  const stickyHeaderPhotoUrl = businessIdentityTarget
    ? (businessIdentityTarget.logoUrl ?? null)
    : profileData.photoUrl;

  return (
    <View style={styles.screen}>
      <PageTransition skipAnimation={skipMountAnimation} style={{ flex: 1 }}>
        {/* ── Fixed Profile Top Navbar ── */}
        <View
          style={[
            styles.fixedHeader,
            { paddingTop: Math.max(insets.top + 6, 14) },
          ]}
        >
          {/* Animated Surface: White background, subtle border & shadow emerge on scroll */}
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.navBgSurface,
              { opacity: navBgOpacity },
            ]}
          />

          <View style={styles.topHeaderContent}>
            {/* Title & Profile Container: "Profile" glides up, docked profile rises & scales into place */}
            <View style={styles.titleContainer}>
              {/* 1. Large "Profile" Title */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.titleAnimWrap,
                  {
                    opacity: titleOpacity,
                    transform: [{ translateY: titleTranslateY }],
                  },
                ]}
              >
                <Text style={styles.screenTitle}>Profile</Text>
              </Animated.View>

              {/* 2. Docked Profile Identity (Moves towards navbar & scales down) */}
              <Animated.View
                style={[
                  styles.profileAnimWrap,
                  {
                    opacity: profileOpacity,
                    transform: [
                      { translateY: profileTranslateY },
                      { scale: profileScale },
                    ],
                  },
                ]}
              >
                <Pressable
                  onPress={() => scrollViewRef.current?.scrollTo({ y: 0, animated: true })}
                  style={styles.scrolledProfileRow}
                >
                  {stickyHeaderPhotoUrl ? (
                    <Image source={{ uri: stickyHeaderPhotoUrl }} style={styles.miniAvatar} />
                  ) : (
                    <View style={styles.miniAvatarFallback}>
                      <Text style={styles.miniAvatarText}>{getInitials(stickyHeaderName)}</Text>
                    </View>
                  )}
                  <View style={styles.scrolledNameCol}>
                    <View style={styles.nameBadgeRow}>
                      <Text style={styles.scrolledName} numberOfLines={1}>
                        {stickyHeaderName}
                      </Text>
                      <Ionicons name="shield-checkmark" size={13} color="#075B43" />
                    </View>
                    <View style={styles.roleTag}>
                      <Text style={styles.roleTagText}>Provider</Text>
                      <Text style={styles.roleTagDot}>·</Text>
                      <Ionicons name="star" size={11} color="#F5B928" />
                      <Text style={styles.ratingTagText}>
                        {profileData.rating != null ? profileData.rating.toFixed(1) : "New"}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </Animated.View>
            </View>

            {/* Settings Gear Button (Always fixed & accessible) */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push("/settings")}
              style={({ pressed }) => [
                styles.settingsHeaderBtn,
                pressed && { opacity: 0.75, transform: [{ scale: 0.94 }] },
              ]}
            >
              <Ionicons name="settings-outline" size={20} color="#075B43" />
            </Pressable>
          </View>
        </View>

        {/* ── Scrollable Profile Body ── */}
        <Animated.ScrollView
          ref={scrollViewRef}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true }
          )}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              colors={["#075B43"]}
              tintColor="#075B43"
            />
          }
        >
          {/* 1. Unified Common Identity Card */}
          {shouldShowSkeleton(meQuery.isPending, meQuery.data) || isModeTransitioning ? (
            <ProfileIdentityCardSkeleton />
          ) : (
            <CommonIdentityCard
              profile={profileData}
              businessOrg={businessIdentityTarget}
              onEditBusiness={(orgId) =>
                router.push(`/organization/manage?id=${encodeURIComponent(orgId)}`)
              }
            />
          )}

          {/* 1b. Business Setup (when 0 businesses) OR Swipeable Identity Switcher (1-3 businesses) */}
          {orgItems.length === 0 ? (
            <View style={styles.createBizCard}>
              <View style={styles.createBizRow}>
                <BusinessEmblem size={48} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.createBizTitle}>Add Your Business</Text>
                  <Text style={styles.createBizSub} numberOfLines={1}>
                    Post jobs under your business name.
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => router.push("/organization/manage?mode=create")}
                style={styles.createBizBtn}
              >
                <Text style={styles.createBizBtnText}>Set Up Organization</Text>
                <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
          <View style={styles.switcherSection}>
            <View style={styles.switcherHeader}>
              <View style={styles.switcherTitleRow}>
                <View style={styles.switcherTitleIcon}>
                  <Ionicons name="swap-horizontal" size={14} color="#075B43" />
                </View>
                <Text style={styles.switcherTitle}>Switch Identity</Text>
                <View style={styles.switcherCountPill}>
                  <Text style={styles.switcherCountText}>
                    {orgItems.length}/{maxOrgs}
                  </Text>
                </View>
              </View>
              {orgItems.length < maxOrgs ? (
                <Pressable
                  onPress={() => router.push("/organization/manage?mode=create")}
                  style={styles.addMiniBtn}
                >
                  <Ionicons name="add" size={14} color="#075B43" />
                  <Text style={styles.addMiniBtnText}>Add Business</Text>
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={242}
              decelerationRate="fast"
              contentContainerStyle={styles.switcherCardsList}
            >
              {/* Business Identity Cards */}
              {orgItems.map((org) => {
                const active = org.status === "active";
                return (
                  <Pressable
                    key={org.id}
                    onPress={() => {
                      if (switchModeMutation.isPending || active) return;
                      setPendingSwitch({ type: "org", org });
                    }}
                    disabled={active || switchModeMutation.isPending}
                  >
                    <View
                      style={[
                        styles.identityCompactCard,
                        active ? styles.identityCompactCardActive : styles.identityCompactCardInactive,
                      ]}
                    >
                    <View style={styles.identityCompactTop}>
                      {org.logoUrl ? (
                        <Image source={{ uri: org.logoUrl }} style={styles.identityAvatar} />
                      ) : (
                        <View
                          style={[
                            styles.identityAvatarFallback,
                            active && styles.identityAvatarFallbackActive,
                          ]}
                        >
                          <Ionicons
                            name="business"
                            size={18}
                            color={active ? "#FFFFFF" : "#075B43"}
                          />
                        </View>
                      )}

                      <View style={styles.identityCardInfo}>
                        <Text
                          style={[styles.identityCardName, active && { color: "#075B43" }]}
                          numberOfLines={1}
                        >
                          {org.name}
                        </Text>
                        <View style={styles.identityMetaRow}>
                          <Ionicons
                            name="location-outline"
                            size={11}
                            color={active ? "#075B43" : "#64748B"}
                          />
                          <Text
                            style={[styles.identityMetaText, active && { color: "#075B43" }]}
                            numberOfLines={1}
                          >
                            {org.activeJobsCount > 0
                            ? `${org.area} · ${org.activeJobsCount} live`
                            : org.area}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.identityTick,
                          active && styles.identityTickActive,
                        ]}
                      >
                        {active ? (
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.identityCompactFooter}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push(`/organization/manage?id=${encodeURIComponent(org.id)}`);
                        }}
                        style={[styles.manageBtn, active && styles.manageBtnActive]}
                        hitSlop={6}
                      >
                        <Ionicons name="create-outline" size={13} color="#0F172A" />
                        <Text style={styles.manageBtnText}>Manage</Text>
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push(
                            `/profile/${profileData.id}?role=provider&orgId=${encodeURIComponent(org.id)}`,
                          );
                        }}
                        style={[styles.publicIconBtn, active && styles.publicIconBtnActive]}
                        hitSlop={6}
                        accessibilityLabel={`View public profile for ${org.name}`}
                      >
                        <Ionicons name="eye-outline" size={15} color="#0F172A" />
                      </Pressable>
                    </View>
                    </View>
                  </Pressable>
                );
              })}

              {/* Personal Identity Card */}
              <Pressable
                onPress={() => {
                  if (switchModeMutation.isPending) return;
                  if (isBusinessActive && myOrg) {
                    setPendingSwitch({
                      type: "personal",
                      currentOrgId: myOrg.id,
                      currentOrgName: myOrg.name,
                    });
                  }
                }}
                disabled={!isBusinessActive || switchModeMutation.isPending}
              >
                <View
                  style={[
                    styles.identityCompactCard,
                    !isBusinessActive ? styles.identityCompactCardActive : styles.identityCompactCardInactive,
                  ]}
                >
                <View style={styles.identityCompactTop}>
                  {meQuery.data?.photoUrl ? (
                    <Image source={{ uri: meQuery.data.photoUrl }} style={styles.identityAvatar} />
                  ) : (
                    <View
                      style={[
                        styles.identityAvatarFallback,
                        !isBusinessActive && styles.identityAvatarFallbackActive,
                      ]}
                    >
                      <Ionicons
                        name="person"
                        size={18}
                        color={!isBusinessActive ? "#FFFFFF" : "#075B43"}
                      />
                    </View>
                  )}

                  <View style={styles.identityCardInfo}>
                    <Text
                      style={[styles.identityCardName, !isBusinessActive && { color: "#075B43" }]}
                      numberOfLines={1}
                    >
                      {meQuery.data?.name || auth.user?.name || "Personal Account"}
                    </Text>
                    <View style={styles.identityMetaRow}>
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={11}
                        color={!isBusinessActive ? "#075B43" : "#64748B"}
                      />
                      <Text
                        style={[styles.identityMetaText, !isBusinessActive && { color: "#075B43" }]}
                        numberOfLines={1}
                      >
                        Personal Hirer
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.identityTick,
                      !isBusinessActive && styles.identityTickActive,
                    ]}
                  >
                    {!isBusinessActive ? (
                      <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                    ) : null}
                  </View>
                </View>

                <View style={styles.identityCompactFooter}>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      router.push(`/profile/${profileData.id}?role=provider&identity=personal`);
                    }}
                    style={[styles.manageBtn, !isBusinessActive && styles.manageBtnActive]}
                    hitSlop={6}
                  >
                    <Ionicons name="eye-outline" size={13} color="#0F172A" />
                    <Text style={styles.manageBtnText}>View</Text>
                  </Pressable>
                </View>
                </View>
              </Pressable>
            </ScrollView>
          </View>
          )}

          {/* 2. Focused Provider Role Profile (Reputation, Ratings, Active Postings & Feedback) */}
          <ProviderProfileView
            data={providerData}
            isOwner={true}
            overviewLoading={shouldShowSkeleton(statsQuery.isPending, statsQuery.data) || isModeTransitioning}
            contentLoading={shouldShowSkeleton(profileDetailQuery.isPending, profileDetailQuery.data) || isModeTransitioning}
          />

        </Animated.ScrollView>
      </PageTransition>

      {/* ── Floating Provider Bottom Nav ── */}
      <ProviderBottomNav active="profile" />

      {/* ── Switch Identity Confirmation Modal ── */}
      <Modal
        visible={pendingSwitch !== null}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => {
          if (!switchModeMutation.isPending) setPendingSwitch(null);
        }}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            if (!switchModeMutation.isPending) setPendingSwitch(null);
          }}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={[styles.modalIconCircle, { backgroundColor: "#E8F5EE" }]}>
              <Ionicons
                name={pendingSwitch?.type === "personal" ? "person" : "business"}
                size={24}
                color="#075B43"
              />
            </View>
            <Text style={styles.modalTitle}>
              {pendingSwitch?.type === "personal"
                ? `Switch to ${meQuery.data?.name || auth.user?.name || "Personal"}?`
                : `Switch to ${pendingSwitch?.org.name || "Business"}?`}
            </Text>
            <Text style={styles.modalBody}>
              {pendingSwitch?.type === "personal"
                ? `Show ${meQuery.data?.name || auth.user?.name || "your personal name"} on your profile, stats, and jobs.`
                : `Show ${pendingSwitch?.org.name || "this business"} on your profile, stats, and jobs.`}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setPendingSwitch(null)}
                disabled={switchModeMutation.isPending}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (pendingSwitch) {
                    switchModeMutation.mutate(pendingSwitch);
                  }
                }}
                disabled={switchModeMutation.isPending}
                style={styles.modalConfirmBtn}
              >
                {switchModeMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmText}>Switch</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F8FAF7",
  },
  activeWallpaperWrap: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  activeWallpaperImg: {
    width: "100%",
    height: 112,
  },
  orgCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  switcherSection: {
    marginBottom: 6,
  },
  switcherTitleIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
  },
  switcherCardsList: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 4,
    gap: 10,
  },
  identityCompactCard: {
    width: 232,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  identityCompactCardInactive: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
  },
  identityCompactCardActive: {
    backgroundColor: "#E6F6EE",
    borderWidth: 2,
    borderColor: "#075B43",
  },
  identityCompactTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  identityCompactFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F0",
  },
  identityActiveText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#075B43",
  },
  identityHintText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
  },
  manageBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#F1F5F4",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8E5",
  },
  manageBtnActive: {
    backgroundColor: "#FFFFFF",
    borderColor: "#BDE3CE",
  },
  publicIconBtn: {
    width: 34,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#F1F5F4",
    borderWidth: 1,
    borderColor: "#E2E8E5",
    alignItems: "center",
    justifyContent: "center",
  },
  publicIconBtnActive: {
    backgroundColor: "#FFFFFF",
    borderColor: "#BDE3CE",
  },
  manageBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0F172A",
  },
  identityTick: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  identityTickActive: {
    backgroundColor: "#075B43",
    borderColor: "#075B43",
  },
  switcherCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8E5",
    shadowColor: "#000000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  switcherHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  switcherTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  switcherTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.1,
  },
  switcherCountPill: {
    backgroundColor: "#F1F5F4",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  switcherCountText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#475569",
  },
  addMiniBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#E8F5EE",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  addMiniBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#075B43",
  },
  switcherRows: {
    gap: 8,
  },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#EDF1EF",
    backgroundColor: "#FAFBFB",
  },
  identityRowActive: {
    borderColor: "#075B43",
    borderWidth: 1.5,
    backgroundColor: "#F0F9F4",
  },
  identityRowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  identityIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8E5",
    alignItems: "center",
    justifyContent: "center",
  },
  identityAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#E8F5EE",
  },
  identityAvatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
  },
  identityAvatarFallbackActive: {
    backgroundColor: "#075B43",
  },
  identityCardInfo: {
    flex: 1,
    gap: 2,
  },
  identityCardName: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0F172A",
  },
  identityMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  identityMetaText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
    flexShrink: 1,
  },
  identityRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  identityRadioActive: {
    backgroundColor: "#075B43",
    borderColor: "#075B43",
  },
  identityCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F0",
  },
  identityActiveLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#075B43",
  },
  identityTapLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
  },
  identityActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  identityActionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  identityActionText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0F172A",
  },
  createBizCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 12,
  },
  createBizRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  createBizIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#075B43",
    borderWidth: 3,
    borderColor: "#D1FAE5",
    alignItems: "center",
    justifyContent: "center",
  },
  createBizTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0F172A",
  },
  createBizSub: {
    fontSize: 12,
    color: "#475569",
    marginTop: 3,
    lineHeight: 17,
  },
  createBizBtn: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: "#075B43",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  createBizBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  orgCardLabel: { fontSize: 10, fontWeight: "700", color: "#075B43", letterSpacing: 0.6 },
  modePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  modePillActive: { backgroundColor: "#DCFCE7" },
  modePillPaused: { backgroundColor: "#F1F5F9" },
  modeDot: { width: 6, height: 6, borderRadius: 3 },
  modePillText: { fontSize: 11, fontWeight: "700" },
  toggleTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 3,
    justifyContent: "center",
  },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  orgLocationPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#E8F5EE",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  orgLocationPillText: { fontSize: 10, fontWeight: "700", color: "#075B43" },
  orgCardTitle: { fontSize: 16, fontWeight: "700", color: "#0F172A", marginTop: 2 },
  orgCardSub: { fontSize: 12, color: "#64748B", marginTop: 3 },
  orgPrimaryBtn: {
    flex: 1,
    backgroundColor: "#075B43",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  orgPrimaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  orgSecondaryBtn: {
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  orgSecondaryBtnText: { color: "#0F172A", fontSize: 13, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.52)",
    justifyContent: "center",
    alignItems: "center",
    padding: 22,
  },
  modalCard: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  modalIconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
    textAlign: "center",
  },
  modalBody: {
    fontSize: 13,
    color: "#475569",
    textAlign: "center",
    lineHeight: 18,
    marginTop: 6,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
    marginTop: 16,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#334155",
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#075B43",
    alignItems: "center",
    justifyContent: "center",
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  fixedHeader: {
    backgroundColor: "#F8FAF7",
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 20,
    overflow: "hidden",
  },
  navBgSurface: {
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E6ECE8",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  topHeaderContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 42,
  },
  titleContainer: {
    flex: 1,
    height: 42,
    justifyContent: "center",
    position: "relative",
    marginRight: 12,
  },
  titleAnimWrap: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  profileAnimWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  screenTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -0.6,
  },
  scrolledProfileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  miniAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: "#176B58",
  },
  miniAvatarFallback: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#E9F8EF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#176B58",
  },
  miniAvatarText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#075B43",
  },
  scrolledNameCol: {
    flex: 1,
    gap: 2,
  },
  nameBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  scrolledName: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.ink,
    letterSpacing: -0.2,
  },
  roleTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  roleTagText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#075B43",
  },
  roleTagDot: {
    fontSize: 10,
    color: "#A0AEC0",
    fontWeight: "600",
  },
  ratingTagText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#D97706",
  },
  settingsHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E6ECE8",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 115, // Clearance for floating ProviderBottomNav
    gap: 14,
  },
  heroSection: {
    alignItems: "center",
    paddingVertical: 40,
    gap: 12,
    paddingHorizontal: 20,
  },
  iconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: "#E9F8EF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: "900",
    color: colors.ink,
  },
});
