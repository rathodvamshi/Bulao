import { AppText as Text } from "../../src/components/AppText";
import { AppPressable as Pressable } from "../../src/components/AppPressable";
import { colors } from "../../src/components/ui";
import React, { useState, useCallback, useRef, useEffect, useMemo } from "react";
import {
  View,
  ScrollView,
  Linking,
  Alert,
  Share,
  StyleSheet,
  Platform,
  Modal,
  Animated,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ORG_TYPE_LABELS, type OrgType } from "@bulao/domain";
import { api } from "../../src/api/client";
import { submitJobApplication } from "../../src/api/jobApplications";
import { organizationApi } from "../../src/api/organizationApi";
import { serviceApi } from "../../src/api/serviceApi";
import { useLocation } from "../../src/store/location";
import {
  CACHE_TIERS,
  invalidateOrganizationQueries,
  queryScopeId,
} from "../../src/api/queryConfig";
import { useAuth } from "../../src/auth";
import { AppImage } from "../../src/components/AppImage";
import { Skeleton, SkeletonCircle } from "../../src/components/SkeletonLoader";
import { JobCard } from "../../src/components/JobCard";
import type { Job } from "../../src/api/types";
import { MyServiceCollection } from "../../src/features/profile/components/MyServiceCollection";

const ORG_WATERMARK_ICONS: Record<OrgType, keyof typeof Ionicons.glyphMap> = {
  retail: "cart",
  food_hospitality: "restaurant",
  education_tuition: "school",
  construction_trade: "construct",
  healthcare: "medkit",
  logistics_warehouse: "cube",
  home_services: "home",
  corporate_office: "briefcase",
  other: "business",
};

export type ActiveJobItem = {
  id: string;
  ownerId?: string;
  title: string;
  roleId?: string;
  roleName?: string;
  roleIcon?: string;
  categoryId?: string;
  categoryName?: string;
  categoryIcon?: string;
  area: string;
  latitude?: number;
  longitude?: number;
  startsAt: number;
  endsAt?: number | null;
  duration?: string;
  hours?: string;
  startTime?: string;
  endTime?: string;
  workers: number;
  acceptedCount?: number;
  remainingWorkers?: number;
  payPaise: number;
  payUnit: string;
  details?: string;
  status: string;
  createdAt?: number;
  applicantCount?: number;
  myApplicationId?: string | null;
  myApplicationStatus?: string | null;
  myApplicationAssignmentKey?: string | null;
  v2?: Job["v2"];
};

type ReputationSummaryBlock = {
  rating: number | null;
  totalReviews: number;
  totalFeedback?: number;
  stars5?: number;
  stars4?: number;
  stars3?: number;
  stars2?: number;
  stars1?: number;
  reviews?: {
    id: string;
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

type PublicProfileData = {
  id: string;
  name: string;
  area: string | null;
  photoUrl: string | null;
  coverUrl?: string | null;
  isBusiness?: boolean;
  ownerPersonalRating?: number | null;
  ownerPersonalReviewsCount?: number;
  organization?: {
    id: string;
    handle: string;
    orgType: string;
    customOrgType?: string | null;
    about: string;
    area: string;
    coverUrl?: string | null;
    verificationStatus: string;
    activeJobsCount: number;
    followersCount: number;
    isFollowing: boolean;
  } | null;
  phone: string | null;
  contactUnlocked?: boolean;
  phoneVerified: number;
  rating: number | null;
  totalReviews: number;
  totalFeedback?: number;
  stars5?: number;
  stars4?: number;
  stars3?: number;
  stars2?: number;
  stars1?: number;
  completed: number;
  jobsPosted?: number;
  activeJobsPosted?: number;
  acceptedJobs?: number;
  completionRate?: number | null;
  reliabilityScore?: number | null;
  createdAt?: number;
  activeJobs?: ActiveJobItem[];
  workerReputation?: ReputationSummaryBlock | null;
  serviceReputation?: ReputationSummaryBlock | null;
  reviews: {
    id: string;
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

function formatReviewDate(timestamp?: number): string {
  if (!timestamp) return "Recent";
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getInitials(name?: string | null): string {
  if (!name) return "U";
  const trimmed = name.trim();
  if (!trimmed) return "U";
  const parts = trimmed.split(" ").filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]?.charAt(0) || "";
    const second = parts[1]?.charAt(0) || "";
    return (first + second).toUpperCase() || "U";
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export default function PublicProfile() {
  const { id, serviceId, jobId, role: queryRole, orgId, identity } = useLocalSearchParams<{
    id: string;
    serviceId?: string;
    jobId?: string;
    role?: string;
    orgId?: string;
    identity?: string;
  }>();
  const client = useQueryClient();
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [showAllActiveJobs, setShowAllActiveJobs] = useState(false);
  const { session, user } = useAuth();
  const isOwnProfile = user?.id === id;
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [reputationTab, setReputationTab] = useState<"rating" | "feedback">("rating");
  const [reputationWindowWidth, setReputationWindowWidth] = useState(0);
  const [reputationTabsWidth, setReputationTabsWidth] = useState(0);
  const repSlideAnim = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(new Animated.Value(0)).current;
  const stickyNavOpacity = scrollY.interpolate({
    inputRange: [70, 145],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const stickyTitleTranslateY = scrollY.interpolate({
    inputRange: [90, 155],
    outputRange: [6, 0],
    extrapolate: "clamp",
  });

  const queryParams = [
    jobId ? `jobId=${encodeURIComponent(jobId)}` : "",
    serviceId ? `serviceId=${encodeURIComponent(serviceId)}` : "",
    queryRole ? `role=${encodeURIComponent(queryRole)}` : "",
    orgId ? `orgId=${encodeURIComponent(orgId)}` : "",
    identity ? `identity=${encodeURIComponent(identity)}` : "",
  ]
    .filter(Boolean)
    .join("&");

  const scopeId = queryScopeId(user?.id || session?.userId, session?.token);
  const activeScopeIdRef = useRef(scopeId);
  activeScopeIdRef.current = scopeId;
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const profileQuery = useQuery({
    queryKey: ["profile", id, scopeId, jobId, serviceId, queryRole, orgId || "", identity || ""],
    enabled: Boolean(id),
    queryFn: () =>
      api<PublicProfileData>(
        `/profiles/${encodeURIComponent(id)}${queryParams ? `?${queryParams}` : ""}`,
      ),
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
  });

  const servicesQuery = useQuery({
    queryKey: ["profile-services", id, scopeId],
    enabled: Boolean(id),
    queryFn: () => serviceApi.providerListings(id),
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
  });

  const isSeekerContext = queryRole === "seeker";

  const followOrgMutation = useMutation({
    mutationFn: async () => {
      const org = profileQuery.data?.organization;
      if (!org) return null;
      const authToken = session?.token;
      if (!authToken) {
        router.push("/auth");
        return null;
      }
      return org.isFollowing
        ? organizationApi.unfollow(authToken, org.id)
        : organizationApi.follow(authToken, org.id);
    },
    onSuccess: async (res) => {
      if (!res) return;
      await invalidateOrganizationQueries(client);
      await client.invalidateQueries({ queryKey: ["profile", id] });
    },
  });

  const activeJobsQuery = useQuery({
    queryKey: ["provider-active-jobs", id, scopeId],
    enabled: Boolean(id && !isSeekerContext),
    queryFn: async () => {
      try {
        const res = await api<ActiveJobItem[]>(
          `/jobs/provider/${encodeURIComponent(id)}/active`,
        );
        return Array.isArray(res) ? res : [];
      } catch {
        return null;
      }
    },
    staleTime: CACHE_TIERS.feed.staleTime,
    gcTime: CACHE_TIERS.feed.gcTime,
  });

  const currentJobQuery = useQuery({
    queryKey: ["profile-context-job", jobId],
    enabled: Boolean(jobId && !isSeekerContext),
    queryFn: async () => {
      try {
        const res = await api<any>(`/jobs/${encodeURIComponent(jobId!)}`);
        return res ? (res as ActiveJobItem) : null;
      } catch {
        return null;
      }
    },
    staleTime: CACHE_TIERS.detail.staleTime,
    gcTime: CACHE_TIERS.detail.gcTime,
  });

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      void Promise.allSettled([
        client.refetchQueries({ queryKey: ["profile", id], stale: true }),
        client.refetchQueries({ queryKey: ["profile-services", id], stale: true }),
        client.refetchQueries({ queryKey: ["provider-active-jobs", id], stale: true }),
        ...(jobId ? [client.refetchQueries({ queryKey: ["profile-context-job", jobId], stale: true })] : []),
      ]);
    }, [client, id, jobId]),
  );

  const data = profileQuery.data;

  const activeJobs: ActiveJobItem[] = useMemo(() => {
    if (data?.activeJobs && Array.isArray(data.activeJobs)) {
      return data.activeJobs;
    }
    if (activeJobsQuery.data && Array.isArray(activeJobsQuery.data)) {
      return activeJobsQuery.data;
    }
    if (currentJobQuery.data) {
      return [currentJobQuery.data];
    }
    return [];
  }, [data?.activeJobs, activeJobsQuery.data, currentJobQuery.data]);
  // Contact unlocks only for the accepted job or service that opened this profile.
  const canCallProvider = Boolean(data?.phone) && Boolean(jobId || serviceId) &&
    data?.contactUnlocked === true;
  const services = servicesQuery.data || [];
  const activeServices = services.filter((service) => service.available);
  const primaryService =
    services.find((service) => service.id === serviceId) || activeServices[0] || services[0];

  // Derived fields
  const providerName = data?.name || "Service Provider";
  const providerPhoto = data?.photoUrl || null;
  const isVerified = Boolean(data?.phoneVerified);
  const isServiceContext = Boolean(serviceId) || queryRole === "service";

  const hasPrimaryReviews = Number(data?.totalReviews ?? data?.reviews?.length ?? 0) > 0;
  const hasWorkerFallback = !isSeekerContext && !isServiceContext && !hasPrimaryReviews && Number(data?.workerReputation?.totalReviews || 0) > 0;
  const hasServiceFallback = !isSeekerContext && !isServiceContext && !hasPrimaryReviews && !hasWorkerFallback && Number(data?.serviceReputation?.totalReviews || 0) > 0;

  const activeReputation: ReputationSummaryBlock | undefined = hasWorkerFallback
    ? (data?.workerReputation ?? undefined)
    : hasServiceFallback
      ? (data?.serviceReputation ?? undefined)
      : data;

  const activeRepContext: "seeker" | "service" | "employer" =
    isSeekerContext || hasWorkerFallback
      ? "seeker"
      : isServiceContext || hasServiceFallback
        ? "service"
        : "employer";

  const ratingValue =
    activeReputation?.rating !== null && activeReputation?.rating !== undefined
      ? Number(activeReputation.rating).toFixed(1)
      : "New";
  const reviewCount = activeReputation?.totalReviews ?? (activeReputation?.reviews?.length || 0);
  const allRepReviews = activeReputation?.reviews ?? [];
  const textFeedbackReviews = allRepReviews.filter((review) => Boolean(review.body?.trim()));
  const feedbackReviews = textFeedbackReviews.length > 0 ? textFeedbackReviews : allRepReviews;
  const feedbackCount =
    textFeedbackReviews.length > 0
      ? (activeReputation?.totalFeedback ?? textFeedbackReviews.length)
      : allRepReviews.length;
  const feedbackCountLabel = activeReputation?.totalFeedback == null && feedbackReviews.length >= 20
    ? "20+"
    : String(feedbackCount);
  const completedJobs = data?.completed ?? 0;
  const acceptedJobs = Number(data?.acceptedJobs ?? 0);
  const jobsPosted = data?.jobsPosted ?? 0;
  const activeJobsPosted = data?.activeJobsPosted ?? 0;
  const completedServiceRequests = services.reduce(
    (total, service) => total + (service.completedBookings || 0),
    0,
  );
  const completionRate = data?.completionRate;
  const memberSince = data?.createdAt
    ? new Date(data.createdAt * 1000).toLocaleDateString("en-IN", { month: "short", year: "numeric" })
    : "Recently";
  const ratingBreakdown = [
    { stars: 5, count: activeReputation?.stars5 ?? 0 },
    { stars: 4, count: activeReputation?.stars4 ?? 0 },
    { stars: 3, count: activeReputation?.stars3 ?? 0 },
    { stars: 2, count: activeReputation?.stars2 ?? 0 },
    { stars: 1, count: activeReputation?.stars1 ?? 0 },
  ];
  const selectReputationTab = (tab: "rating" | "feedback") => {
    setReputationTab(tab);
    Animated.spring(repSlideAnim, {
      toValue: tab === "rating" ? 0 : 1,
      damping: 22,
      stiffness: 240,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  };
  const hasTrustHighlights =
    (completedJobs > 0 && completionRate != null) ||
    primaryService?.experienceYears != null ||
    completedJobs > 0;

  const reputationTitle = activeRepContext === "seeker"
    ? "Worker reputation"
    : activeRepContext === "service"
      ? "Service reputation"
      : "Employer reputation";

  const verifiedRoleLabel = isSeekerContext
    ? "Verified worker"
    : isServiceContext
      ? "Verified provider"
      : "Verified employer";

  const ratingOverviewCaption = activeRepContext === "seeker"
    ? "Ratings from employers after completed jobs"
    : activeRepContext === "service"
      ? "Ratings from completed service bookings"
      : "Ratings from hired workers after completed jobs";

  const emptyRatingCaption = activeRepContext === "seeker"
    ? "No employer ratings yet"
    : activeRepContext === "service"
      ? "No client ratings yet"
      : "No worker ratings yet";

  const feedbackPanelTitle = activeRepContext === "seeker"
    ? "Employer feedback"
    : activeRepContext === "service"
      ? "Customer feedback"
      : "Worker feedback";

  const feedbackPanelCaption = activeRepContext === "seeker"
    ? "Reviews from employers after completed jobs"
    : activeRepContext === "service"
      ? "Reviews from verified service clients"
      : "Reviews from hired workers after completed jobs";

  const defaultReviewerName = activeRepContext === "seeker"
    ? "Employer"
    : activeRepContext === "service"
      ? "Customer"
      : "Worker";

  const feedbackTagLabel = activeRepContext === "seeker"
    ? "EMPLOYER FEEDBACK"
    : activeRepContext === "service"
      ? "CUSTOMER FEEDBACK"
      : "WORKER FEEDBACK";

  const emptyFeedbackTitle = activeRepContext === "seeker"
    ? "No employer feedback yet"
    : activeRepContext === "service"
      ? "No customer feedback yet"
      : "No worker feedback yet";

  const emptyFeedbackText = activeRepContext === "seeker"
    ? "Employer comments will appear here after completed jobs."
    : activeRepContext === "service"
      ? "Customer comments will appear here after completed services."
      : "Worker comments will appear here after completed jobs.";

  const professionalTitle =
    primaryService?.title ||
    primaryService?.categoryName ||
    "Work provider";

  const bioDescription =
    primaryService?.description ||
    "No profile introduction has been added yet.";

  // Work photos
  const workPhotos: string[] = [];
  if (
    primaryService?.portfolioUrls &&
    Array.isArray(primaryService.portfolioUrls)
  ) {
    workPhotos.push(...primaryService.portfolioUrls);
  }
  if (
    primaryService?.wizardState?.shopPhotos &&
    Array.isArray(primaryService.wizardState.shopPhotos)
  ) {
    workPhotos.push(...primaryService.wizardState.shopPhotos);
  }
  if (
    primaryService?.wizardState?.servicePhotos &&
    Array.isArray(primaryService.wizardState.servicePhotos)
  ) {
    workPhotos.push(...primaryService.wizardState.servicePhotos);
  }

  const handleShare = async () => {
    try {
      await Share.share({
        title: `${providerName} on Bulao`,
        message: `Check out ${providerName}'s profile on Bulao for ${professionalTitle}.`,
      });
    } catch {
      // Ignored
    }
  };

  const handleContact = () => {
    if (!data?.phone || !canCallProvider) return;
    Linking.openURL(`tel:${data.phone}`).catch(() => {
      Alert.alert("Contact Unavailable", "Could not open phone dialer.");
    });
  };

  const handleApplyJob = async (targetJob: Job) => {
    const expectedScope = scopeId;
    const expectedUserId = user?.id || session?.userId || null;
    try {
      const singleAssignmentKey =
        targetJob.assignments && targetJob.assignments.length === 1
          ? targetJob.assignments[0]!.assignmentKey
          : undefined;
      const result = await submitJobApplication({
        queryClient: client,
        scopeId: expectedScope,
        expectedUserId,
        getCurrentScopeId: () => activeScopeIdRef.current,
        getCurrentUserId: () => useLocation.getState().activeUserId,
        jobId: targetJob.id,
        ownerId: targetJob.ownerId || data?.id,
        jobSnapshot: targetJob,
        input: {
          assignmentIds: singleAssignmentKey ? [singleAssignmentKey] : undefined,
          acknowledgedDemoTerms: Boolean(targetJob.v2?.demo?.offered),
        },
      });
      if (!isMountedRef.current || activeScopeIdRef.current !== expectedScope) return;
      Alert.alert(
        "Application Sent",
        result.recoveredFromTimeout
          ? "Your application was confirmed on the server."
          : "Your application has been sent to the employer.",
      );
    } catch (err: any) {
      throw new Error(err?.message || "Failed to submit application.");
    }
  };

  if (profileQuery.isPending && !profileQuery.data) {
    return (
      <View style={styles.container}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <View style={styles.coverContainer}>
            <Skeleton width="100%" height={205} borderRadius={0} />
            <SafeAreaView edges={["top"]} style={styles.navBarOverlay}>
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.navCircleBtn} accessibilityLabel="Back">
                <Ionicons name="arrow-back" size={20} color={colors.marketplaceInk} />
              </Pressable>
              <Skeleton width={38} height={38} borderRadius={19} />
            </SafeAreaView>
          </View>
          <View style={styles.profileCard} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.avatarRow}>
              <SkeletonCircle size={76} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton width="70%" height={20} borderRadius={6} />
                <Skeleton width="48%" height={13} borderRadius={4} />
                <Skeleton width="82%" height={12} borderRadius={4} />
              </View>
            </View>
            <View style={styles.overviewHeader}>
              <Skeleton width={128} height={17} borderRadius={5} />
              <Skeleton width={92} height={23} borderRadius={12} />
            </View>
            <View style={styles.overviewGrid}>
              {[0, 1, 2, 3].map((item) => (
                <View key={item} style={styles.overviewMetric}>
                  <Skeleton width={19} height={19} borderRadius={8} />
                  <Skeleton width={38} height={20} borderRadius={5} />
                  <Skeleton width="68%" height={10} borderRadius={4} />
                </View>
              ))}
            </View>
          </View>
          <View style={{ marginHorizontal: 16, marginTop: 16, gap: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Skeleton width="42%" height={18} borderRadius={5} />
            <View style={{ height: 168, borderRadius: 18, padding: 16, backgroundColor: "#FFFFFF", gap: 12 }}>
              <Skeleton width="62%" height={16} borderRadius={5} />
              <Skeleton width="100%" height={13} borderRadius={4} />
              <Skeleton width="88%" height={13} borderRadius={4} />
              <Skeleton width="72%" height={13} borderRadius={4} />
              <Skeleton width="100%" height={44} borderRadius={12} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  if (profileQuery.isError || !data) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <Ionicons name="alert-circle-outline" size={44} color="#EF4444" />
        <Text style={styles.errorTitle}>Profile Unavailable</Text>
        <Text style={styles.errorSubtitle}>
          Could not load provider profile details.
        </Text>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
          style={styles.backButtonDefault}
        >
          <Text style={styles.backButtonDefaultText}>Go Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const heroCoverUrl = data?.isBusiness
    ? (data?.coverUrl || data?.organization?.coverUrl || null)
    : isServiceContext
      ? (data?.coverUrl || workPhotos[0] || null)
      : (data?.coverUrl || null);

  return (
    <View style={styles.container}>
      {/* ── Sticky Scroll-Aware Top Navbar ── */}
      <View style={styles.stickyNavRoot} pointerEvents="box-none">
        <Animated.View
          pointerEvents="none"
          style={[styles.stickyNavBg, { opacity: stickyNavOpacity }]}
        />
        <SafeAreaView edges={["top"]} style={styles.navBarOverlay} pointerEvents="box-none">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
            style={styles.navCircleBtn}
            accessibilityLabel="Back"
          >
            <Ionicons
              name="arrow-back"
              size={20}
              color={colors.marketplaceInk}
            />
          </Pressable>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.stickyNavTitleWrap,
              {
                opacity: stickyNavOpacity,
                transform: [{ translateY: stickyTitleTranslateY }],
              },
            ]}
          >
            <Text style={styles.stickyNavTitle} numberOfLines={1}>
              {providerName}
            </Text>
          </Animated.View>

          <View style={styles.navRightGroup}>
            <Pressable
              onPress={handleShare}
              style={styles.navCircleBtn}
              accessibilityLabel="Share profile"
            >
              <Ionicons
                name="share-social-outline"
                size={18}
                color={colors.marketplaceInk}
              />
            </Pressable>
          </View>
        </SafeAreaView>
      </View>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
      >
        {/* ── Cover Hero Header ── */}
        <View style={styles.coverContainer}>
          <View style={styles.coverPlaceholder}>
            <View style={styles.coverIconBadge}>
              <Ionicons
                name={isSeekerContext ? "person" : isServiceContext ? "storefront" : "briefcase"}
                size={34}
                color="#0A6B4A"
              />
            </View>
          </View>
          {heroCoverUrl && (
            <AppImage
              source={{ uri: heroCoverUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          )}
        </View>

        {/* ── Main Profile Card ── */}
        {data?.isBusiness && data?.organization ? (
          <>
            <View style={styles.bizHeroCard}>
              <View style={styles.bizHeroDecorClip} pointerEvents="none">
                <Ionicons
                  name={ORG_WATERMARK_ICONS[(data.organization.orgType as OrgType) || "other"] || "business"}
                  size={56}
                  color="rgba(255, 255, 255, 0.14)"
                  style={styles.bizHeroWatermarkIcon}
                />
              </View>
              <View style={styles.bizHeroTopRow}>
                <View style={styles.bizLeftCol}>
                  <Pressable
                    style={styles.bizAvatarContainer}
                    disabled={!providerPhoto}
                    onPress={() => providerPhoto && setSelectedPhoto(providerPhoto)}
                    accessibilityRole={providerPhoto ? "button" : undefined}
                    accessibilityLabel={providerPhoto ? `View ${providerName}'s profile photo` : undefined}
                  >
                    {providerPhoto ? (
                      <AppImage
                        source={{ uri: providerPhoto }}
                        style={styles.bizAvatar}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.bizAvatarFallback}>
                        <Text style={styles.avatarInitials}>
                          {getInitials(providerName)}
                        </Text>
                      </View>
                    )}
                    {isVerified && (
                      <View style={styles.verifiedBadge}>
                        <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                      </View>
                    )}
                  </Pressable>

                  <View style={styles.bizCategoryPill}>
                    <Ionicons name="bag-handle" size={10} color="#FFFFFF" />
                    <Text style={styles.bizCategoryPillText} numberOfLines={1}>
                      {data.organization.orgType === "other" && data.organization.customOrgType
                        ? data.organization.customOrgType
                        : ORG_TYPE_LABELS[(data.organization.orgType as OrgType) || "other"] || "Business"}
                    </Text>
                  </View>
                </View>

                <View style={styles.bizHeroInfo}>
                  <Text
                    style={[
                      styles.providerName,
                      styles.bizProviderName,
                      providerName.length > 24 && styles.bizProviderNameCompact,
                    ]}
                    numberOfLines={3}
                  >
                    {providerName}
                    {isVerified ? (
                      <>
                        {" "}
                        <Ionicons name="shield-checkmark" size={16} color="#6EE7B7" />
                      </>
                    ) : null}
                  </Text>

                  {data?.area ? (
                    <View style={styles.bizMetaLine}>
                      <Ionicons name="location" size={13} color="rgba(255, 255, 255, 0.85)" />
                      <Text style={styles.bizMetaText} numberOfLines={1}>
                        {data.area}
                      </Text>
                    </View>
                  ) : null}

                  {data.organization.verificationStatus === "verified" ? (
                    <View style={[styles.bizVerifiedPill, { alignSelf: "flex-start", marginTop: 4 }]}>
                      <Ionicons name="checkmark-circle" size={11} color="#FFFFFF" />
                      <Text style={styles.bizVerifiedPillText}>Verified Business</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {data.organization.about ? (
                <View style={styles.bizBioWrap}>
                  <Text
                    style={styles.bizBioText}
                    numberOfLines={aboutExpanded ? undefined : 2}
                  >
                    {data.organization.about}
                  </Text>
                  {data.organization.about.trim().length > 95 ? (
                    <Pressable
                      onPress={() => setAboutExpanded((prev) => !prev)}
                      hitSlop={8}
                      style={styles.bizBioToggle}
                    >
                      <Text style={styles.bizBioToggleText}>
                        {aboutExpanded ? "Show less" : "Read more"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            {!isOwnProfile ? (
              <View style={styles.orgFollowWrap}>
                <Pressable
                  onPress={() => followOrgMutation.mutate()}
                  disabled={followOrgMutation.isPending}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    paddingVertical: 11,
                    borderRadius: 14,
                    backgroundColor: data.organization.isFollowing ? "#E8F5EE" : "#075B43",
                  }}
                >
                  <Ionicons
                    name={data.organization.isFollowing ? "notifications" : "notifications-outline"}
                    size={16}
                    color={data.organization.isFollowing ? "#075B43" : "#FFFFFF"}
                  />
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "700",
                      color: data.organization.isFollowing ? "#075B43" : "#FFFFFF",
                    }}
                  >
                    {data.organization.isFollowing
                      ? `Following (${data.organization.followersCount})`
                      : `Follow for Job Alerts (${data.organization.followersCount})`}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : null}

        <View style={[styles.profileCard, data?.isBusiness && data?.organization && styles.profileCardOrgBody]}>
          {!(data?.isBusiness && data?.organization) ? (
            <View style={styles.avatarRow}>
              <View style={styles.personalAvatarCol}>
                <Pressable
                  style={styles.avatarContainer}
                  disabled={!providerPhoto}
                  onPress={() => providerPhoto && setSelectedPhoto(providerPhoto)}
                  accessibilityRole={providerPhoto ? "button" : undefined}
                  accessibilityLabel={providerPhoto ? `View ${providerName}'s profile photo` : undefined}
                >
                  {providerPhoto ? (
                    <AppImage
                      source={{ uri: providerPhoto }}
                      style={styles.avatar}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarInitials}>
                        {getInitials(providerName)}
                      </Text>
                    </View>
                  )}

                  {isVerified && (
                    <View style={styles.verifiedBadge}>
                      <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                    </View>
                  )}
                </Pressable>

                {!isServiceContext ? (
                  <View style={styles.personalRolePill}>
                    <Ionicons name="briefcase-outline" size={9.5} color="#075B43" />
                    <Text style={styles.personalRolePillText} numberOfLines={1}>
                      {professionalTitle}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={[styles.identityText, styles.personalIdentityText]}>
                <Text style={styles.providerName} numberOfLines={2}>
                  {providerName}
                </Text>

                {data?.area ? (
                  <View style={styles.personalLocationRow}>
                    <Ionicons name="location-outline" size={12.5} color="#647E72" />
                    <Text style={styles.identityMetaText} numberOfLines={1}>{data.area}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.overviewHeader}>
            <Text style={styles.overviewTitle}>{isServiceContext ? "Service overview" : "Hiring overview"}</Text>
            <View style={styles.overviewStatus}>
              <View style={styles.overviewStatusDot} />
              <Text style={styles.overviewStatusText}>{isVerified ? "Verified provider" : "Provider profile"}</Text>
            </View>
          </View>
          <View style={styles.overviewGrid}>
            {(isServiceContext ? [
              { label: "Services", value: services.length, icon: "storefront-outline" as const, tone: "#0C9B6A" },
              { label: "Requests completed", value: completedServiceRequests, icon: "checkmark-done-outline" as const, tone: "#568271" },
            ] : [
              { label: "Posted", value: jobsPosted, icon: "document-text-outline" as const, tone: "#5B8C75" },
              { label: "Active", value: activeJobsPosted, icon: "pulse-outline" as const, tone: "#0C9B6A" },
              { label: "Accepted", value: acceptedJobs, icon: "people-outline" as const, tone: "#C58B18" },
              { label: "Completed", value: completedJobs, icon: "checkmark-done-outline" as const, tone: "#568271" },
            ]).map((metric) => (
              <View key={metric.label} style={styles.overviewMetric}>
                <Ionicons name={metric.icon} size={19} color={metric.tone} />
                <Text style={styles.overviewMetricValue}>{metric.value}</Text>
                <Text style={styles.overviewMetricLabel}>{metric.label}</Text>
              </View>
            ))}
          </View>

          {/* ── Provider reputation ── */}
          <View style={styles.section}>
            <View style={styles.reputationHeader}>
              <Text style={styles.reputationTitle}>{reputationTitle}</Text>
              {isVerified ? (
                <View style={styles.verifiedProviderPill}>
                  <Ionicons name="shield-checkmark" size={12} color="#087653" />
                  <Text style={styles.verifiedProviderText}>{verifiedRoleLabel}</Text>
                </View>
              ) : null}
            </View>

            <View
              style={styles.reputationTabs}
              onLayout={(event) => {
                setReputationTabsWidth(event.nativeEvent.layout.width);
              }}
            >
              {reputationTabsWidth > 0 ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.reputationTabSlider,
                    {
                      width: (reputationTabsWidth - 13) / 2,
                      transform: [
                        {
                          translateX: repSlideAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, (reputationTabsWidth - 13) / 2 + 5],
                          }),
                        },
                      ],
                    },
                  ]}
                />
              ) : null}
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: reputationTab === "rating" }}
                onPress={() => selectReputationTab("rating")}
                style={[styles.reputationTab, reputationTabsWidth === 0 && reputationTab === "rating" && styles.reputationTabActive]}
              >
                <Ionicons name="star" size={16} color={reputationTab === "rating" ? "#FFFFFF" : "#557467"} />
                <Text style={[styles.reputationTabText, reputationTab === "rating" && styles.reputationTabTextActive]}>Rating ({ratingValue})</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: reputationTab === "feedback" }}
                onPress={() => selectReputationTab("feedback")}
                style={[styles.reputationTab, reputationTabsWidth === 0 && reputationTab === "feedback" && styles.reputationTabActive]}
              >
                <Ionicons name="chatbubble-ellipses" size={15} color={reputationTab === "feedback" ? "#FFFFFF" : "#557467"} />
                <Text style={[styles.reputationTabText, reputationTab === "feedback" && styles.reputationTabTextActive]}>Feedback ({feedbackCountLabel})</Text>
              </Pressable>
            </View>

            <View
              style={styles.reputationPagerWindow}
              onLayout={(event) => {
                setReputationWindowWidth(event.nativeEvent.layout.width);
              }}
            >
              <Animated.View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  width: reputationWindowWidth ? reputationWindowWidth * 2 : "200%",
                  transform: [
                    {
                      translateX: repSlideAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -(reputationWindowWidth || 0)],
                      }),
                    },
                  ],
                }}
              >
                <View style={{ width: reputationWindowWidth || "50%" }}>
                  <View style={styles.reputationPanel}>
                    <Text style={styles.reputationPanelTitle}>Rating overview</Text>
                    <Text style={styles.reputationPanelCaption}>{ratingOverviewCaption}</Text>
                    <View style={styles.ratingBreakdownCard}>
                      <View style={styles.ratingBreakdownScore}>
                        <Text style={styles.ratingBreakdownValue}>{ratingValue}</Text>
                        <View style={styles.reviewStarsRow}>
                          {[1, 2, 3, 4, 5].map((star) => {
                            const filled = Boolean(reviewCount && activeReputation?.rating && star <= Math.round(Number(activeReputation.rating)));
                            return (
                              <Ionicons key={star} name={filled ? "star" : "star-outline"} size={15} color={filled ? "#F59E0B" : "#C8D1CB"} />
                            );
                          })}
                        </View>
                        <Text style={styles.ratingBreakdownCaption}>{reviewCount ? `${reviewCount} ratings` : emptyRatingCaption}</Text>
                      </View>
                      <View style={styles.ratingBreakdownRows}>
                        {ratingBreakdown.map(({ stars, count }) => (
                          <View key={stars} style={styles.ratingBreakdownRow}>
                            <Text style={styles.ratingBreakdownStarLabel}>{stars}</Text>
                            <Ionicons name="star" size={10} color="#D99A22" />
                            <View style={styles.ratingTrack}>
                              <View style={[styles.ratingTrackFill, { width: `${reviewCount ? Math.min(100, (count / reviewCount) * 100) : 0}%` }]} />
                            </View>
                            <Text style={styles.ratingBreakdownPercent}>{reviewCount ? `${Math.round((count / reviewCount) * 100)}%` : "0%"}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                    {hasTrustHighlights ? (
                      <>
                        <Text style={styles.trustHighlightsLabel}>TRUST HIGHLIGHTS</Text>
                        <View style={styles.trustHighlights}>
                          {completedJobs > 0 && completionRate != null ? <View style={styles.trustHighlight}><Ionicons name="checkmark-circle" size={14} color="#0A9B71" /><Text style={styles.trustHighlightText}>{completionRate}% completion</Text></View> : null}
                          {primaryService?.experienceYears != null ? <View style={styles.trustHighlight}><Ionicons name="flash" size={14} color="#D69A19" /><Text style={styles.trustHighlightText}>{primaryService.experienceYears}+ years experience</Text></View> : null}
                          {completedJobs > 0 ? <View style={styles.trustHighlight}><Ionicons name="briefcase" size={14} color="#5B8C75" /><Text style={styles.trustHighlightText}>{completedJobs} jobs completed</Text></View> : null}
                        </View>
                      </>
                    ) : null}
                  </View>
                </View>

                <View style={{ width: reputationWindowWidth || "50%" }}>
                  <View style={styles.reputationPanel}>
                    <Text style={styles.reputationPanelTitle}>{feedbackPanelTitle}</Text>
                    <Text style={styles.reputationPanelCaption}>
                      {activeReputation?.totalFeedback == null && feedbackReviews.length >= 20
                        ? `Showing latest ${feedbackReviews.length} comments`
                        : feedbackCount > feedbackReviews.length
                          ? `Showing latest ${feedbackReviews.length} of ${feedbackCount} comments`
                          : feedbackPanelCaption}
                    </Text>
                    {feedbackReviews.length > 0 ? (
                      <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={styles.feedbackReviewScroll}>
                        <View style={styles.feedbackReviewList}>
                          {feedbackReviews.map((rev) => (
                            <View key={rev.id} style={styles.reviewCard}>
                              <Pressable
                                disabled={!rev.authorId}
                                onPress={() => {
                                  if (!rev.authorId) return;
                                  const params: Record<string, string> = { id: rev.authorId };
                                  if (rev.authorOrgId) {
                                    params.orgId = rev.authorOrgId;
                                  } else {
                                    params.identity = "personal";
                                  }
                                  router.push({ pathname: "/profile/[id]", params } as never);
                                }}
                                style={styles.reviewTopRow}
                              >
                                <View style={styles.reviewerAvatar}>
                                  {rev.authorPhotoUrl ? (
                                    <AppImage
                                      source={{ uri: rev.authorPhotoUrl }}
                                      style={{ width: "100%", height: "100%", borderRadius: 999 }}
                                      accessibilityLabel={rev.author || defaultReviewerName}
                                    />
                                  ) : (
                                    <Text style={styles.reviewerAvatarText}>{getInitials(rev.author)}</Text>
                                  )}
                                </View>
                                <View style={styles.reviewerInfo}>
                                  <View style={styles.reviewerNameRow}>
                                    <Text style={styles.reviewerName} numberOfLines={1}>
                                      {rev.author || defaultReviewerName}
                                    </Text>
                                    {rev.authorId ? <Ionicons name="chevron-forward" size={12} color="#8CA095" /> : null}
                                  </View>
                                  <Text style={styles.reviewDate}>{formatReviewDate(rev.createdAt)}</Text>
                                </View>
                                <View style={styles.reviewStarPill}>
                                  <Ionicons name="star" size={11} color="#F59E0B" />
                                  <Text style={styles.reviewStarPillText}>{Number(rev.stars || 0).toFixed(1)}</Text>
                                </View>
                              </Pressable>

                              <Text
                                style={[
                                  styles.reviewBody,
                                  !rev.body?.trim() && styles.reviewBodyMuted,
                                ]}
                                numberOfLines={5}
                              >
                                {rev.body?.trim() ? rev.body.trim() : "Rated without written comment."}
                              </Text>

                              {rev.jobTitle ? (
                                <View style={styles.feedbackJobChip}>
                                  <Ionicons name="briefcase-outline" size={11} color="#075B43" />
                                  <Text style={styles.feedbackJobText} numberOfLines={1}>
                                    {rev.jobTitle}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          ))}
                        </View>
                      </ScrollView>
                    ) : (
                      <View style={[styles.feedbackEmpty, styles.feedbackEmptyFull]}>
                        <View style={styles.feedbackEmptyIconCircle}>
                          <Ionicons name="chatbubble-ellipses-outline" size={20} color="#075B43" />
                        </View>
                        <Text style={styles.feedbackEmptyTitle}>{emptyFeedbackTitle}</Text>
                        <Text style={styles.feedbackEmptyText}>{emptyFeedbackText}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </Animated.View>
            </View>
          </View>

          {/* ── Active service listings ── */}
          {activeServices.length > 0 ? (
            <View style={styles.servicesJobsDivider} />
          ) : null}
          {activeServices.length > 0 ? (
            <MyServiceCollection services={activeServices} publicView />
          ) : null}
          {activeServices.length > 0 && !isSeekerContext ? (
            <View style={styles.servicesJobsDivider} />
          ) : null}

          {/* ── Active Job Openings (Placed below employer reputation) ── */}
          {!isSeekerContext && (
            <View style={styles.section}>
              <View style={styles.activeJobsHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.activeJobsHeading}>Active openings</Text>
                  <Text style={styles.activeJobsSubtitle}>
                    {activeJobs.length > 0
                      ? `${activeJobs.length} open ${activeJobs.length === 1 ? "position" : "positions"} available`
                      : `Open roles posted by ${providerName}`}
                  </Text>
                </View>
                {activeJobs.length > 0 ? (
                  <View style={styles.activeJobsBadge}>
                    <View style={styles.activeDot} />
                    <Text style={styles.activeJobsBadgeText}>
                      {activeJobs.length} Live
                    </Text>
                  </View>
                ) : null}
              </View>

              {activeJobs.length > 0 ? (
                <View style={styles.activeJobsList}>
                  {(showAllActiveJobs ? activeJobs : activeJobs.slice(0, 3)).map((item) => {
                    const isCurrentJob = jobId === item.id;
                    const jobItem: Job = {
                      id: item.id,
                      ownerId: item.ownerId || data?.id || id,
                      ownerName: data?.name || "Local provider",
                      ownerPhotoUrl: data?.photoUrl || undefined,
                      ownerRating: data?.rating,
                      ownerReviewsCount: data?.totalReviews,
                      ownerVerified: Boolean(data?.phoneVerified),
                      title: item.title,
                      area: item.area,
                      latitude: item.latitude,
                      longitude: item.longitude,
                      startsAt: item.startsAt,
                      endsAt: item.endsAt,
                      duration: item.duration,
                      hours: item.hours,
                      startTime: item.startTime,
                      endTime: item.endTime,
                      workers: item.workers,
                      acceptedCount: item.acceptedCount,
                      remainingWorkers: item.remainingWorkers,
                      payPaise: item.payPaise,
                      payUnit: item.payUnit,
                      details: item.details || "",
                      status: item.status,
                      createdAt: item.createdAt,
                      applicantCount: item.applicantCount,
                      roleId: item.roleId,
                      roleName: item.roleName,
                      roleIcon: item.roleIcon,
                      categoryId: item.categoryId,
                      categoryName: item.categoryName,
                      categoryIcon: item.categoryIcon,
                      v2: item.v2,
                      myApplication: item.myApplicationStatus
                        ? {
                            id: item.myApplicationId || item.id,
                            status: item.myApplicationStatus,
                            assignmentKey: item.myApplicationAssignmentKey ?? null,
                          }
                        : null,
                    };

                    return (
                      <View
                        key={item.id}
                        style={isCurrentJob ? styles.currentJobCardHighlight : undefined}
                      >
                        {isCurrentJob && (
                          <View style={styles.currentJobBanner}>
                            <Ionicons name="eye" size={12} color="#FFFFFF" />
                            <Text style={styles.currentJobBannerText}>
                              Currently Viewing This Job
                            </Text>
                          </View>
                        )}
                        <JobCard
                          job={jobItem}
                          onViewDetails={(j) => router.push(`/jobs/${j.id}`)}
                          onApply={handleApplyJob}
                        />
                      </View>
                    );
                  })}
                  {activeJobs.length > 3 ? (
                    <Pressable
                      onPress={() => setShowAllActiveJobs((prev) => !prev)}
                      style={styles.showMoreJobsBtn}
                    >
                      <Text style={styles.showMoreJobsText}>
                        {showAllActiveJobs
                          ? "Show fewer openings"
                          : `View all ${activeJobs.length} openings`}
                      </Text>
                      <Ionicons
                        name={showAllActiveJobs ? "chevron-up" : "chevron-down"}
                        size={14}
                        color="#075B43"
                      />
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <View style={styles.activeJobsEmpty}>
                  <View style={styles.activeJobsEmptyIconWrap}>
                    <Ionicons name="briefcase-outline" size={20} color="#075B43" />
                  </View>
                  <Text style={styles.activeJobsEmptyTitle}>No active openings right now</Text>
                  <Text style={styles.activeJobsEmptySubtitle}>
                    {data?.isBusiness && data?.organization && !isOwnProfile && !data.organization.isFollowing
                      ? `Follow ${providerName} to get notified when new jobs are posted.`
                      : `Check back soon for new openings from ${providerName}.`}
                  </Text>
                  {data?.isBusiness && data?.organization && !isOwnProfile && !data.organization.isFollowing ? (
                    <Pressable
                      onPress={() => followOrgMutation.mutate()}
                      disabled={followOrgMutation.isPending}
                      style={styles.activeJobsFollowBtn}
                    >
                      <Ionicons name="notifications-outline" size={14} color="#075B43" />
                      <Text style={styles.activeJobsFollowBtnText}>Follow for Alerts</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          )}

          {/* ── Section: Photos from past work ── */}
          {workPhotos.length > 0 && (
            <View style={styles.section}>
              <View style={styles.sectionHeaderBetween}>
                <View style={styles.sectionHeader}>
                  <Ionicons
                    name="images-outline"
                    size={18}
                    color={colors.marketplaceGreen}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={styles.sectionTitle}>Photos from past work</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedPhoto(workPhotos[0] ?? null)}
                >
                  <Text style={styles.seeAllText}>See all ›</Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.photosScroll}
              >
                {workPhotos.map((photoUrl, idx) => (
                  <Pressable
                    key={idx}
                    onPress={() => setSelectedPhoto(photoUrl)}
                    style={styles.workPhotoThumb}
                  >
                    <AppImage
                      source={{ uri: photoUrl }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Report / Safety Link */}
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/safety",
                params: { targetId: id },
              })
            }
            style={styles.safetyLink}
          >
            <Ionicons name="flag-outline" size={14} color="#94A3B8" />
            <Text style={styles.safetyLinkText}>Report profile or issue</Text>
          </Pressable>
        </View>
      </Animated.ScrollView>
      <Modal
        visible={Boolean(selectedPhoto)}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setSelectedPhoto(null)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#10132DF2" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            onPress={() => setSelectedPhoto(null)}
            style={{ padding: 20, alignSelf: "flex-end" }}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {selectedPhoto && (
            <AppImage
              source={{ uri: selectedPhoto }}
              style={{ flex: 1 }}
              resizeMode="contain"
            />
          )}
          {selectedPhoto && workPhotos.includes(selectedPhoto) && workPhotos.length > 1 && (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                padding: 20,
              }}
            >
              <Pressable
                accessibilityLabel="Previous work photo"
                onPress={() =>
                  setSelectedPhoto(
                    workPhotos[
                      (workPhotos.indexOf(selectedPhoto) -
                        1 +
                        workPhotos.length) %
                        workPhotos.length
                    ] ?? null,
                  )
                }
              >
                <Ionicons name="chevron-back" size={32} color="#FFFFFF" />
              </Pressable>
              <Text style={{ color: "#FFFFFF" }}>
                {workPhotos.indexOf(selectedPhoto) + 1} / {workPhotos.length}
              </Text>
              <Pressable
                accessibilityLabel="Next work photo"
                onPress={() =>
                  setSelectedPhoto(
                    workPhotos[
                      (workPhotos.indexOf(selectedPhoto) + 1) %
                        workPhotos.length
                    ] ?? null,
                  )
                }
              >
                <Ionicons name="chevron-forward" size={32} color="#FFFFFF" />
              </Pressable>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.marketplacePaper,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  coverContainer: {
    height: 205,
    backgroundColor: "#E2E8F0",
    position: "relative",
  },
  coverPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F3EC",
  },
  coverIconBadge: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: "rgba(255, 255, 255, 0.72)",
    borderWidth: 1,
    borderColor: "#CBE4D5",
    alignItems: "center",
    justifyContent: "center",
  },
  stickyNavRoot: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  stickyNavBg: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
  },
  navBarOverlay: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  stickyNavTitleWrap: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 12,
  },
  stickyNavTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.marketplaceInk,
    letterSpacing: -0.2,
  },
  navCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
    }),
  },
  navRightGroup: {
    flexDirection: "row",
    gap: 10,
  },
  profileCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: -30,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  profileCardOrgBody: {
    marginTop: 10,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    paddingTop: 12,
  },
  bizHeroCard: {
    backgroundColor: "#075B43",
    borderRadius: 24,
    marginHorizontal: 14,
    marginTop: -30,
    padding: 16,
    gap: 14,
  },
  bizHeroDecorClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 24,
    overflow: "hidden",
  },
  bizHeroWatermarkIcon: {
    position: "absolute",
    right: 12,
    bottom: -4,
    transform: [{ rotate: "-10deg" }],
  },
  bizHeroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  bizLeftCol: {
    alignItems: "center",
    gap: 7,
    marginTop: -34,
  },
  bizAvatarContainer: {
    position: "relative",
  },
  bizAvatar: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    backgroundColor: "#F1F5F9",
  },
  bizAvatarFallback: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },
  bizHeroInfo: {
    flex: 1,
    minWidth: 0,
    gap: 8,
    paddingTop: 2,
  },
  bizBioWrap: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.14)",
    paddingTop: 10,
    gap: 4,
  },
  bizBioText: {
    fontSize: 13,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.9)",
    lineHeight: 19,
  },
  bizBioToggle: {
    alignSelf: "flex-start",
    paddingTop: 2,
  },
  bizBioToggleText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6EE7B7",
  },
  bizNameRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  bizProviderName: {
    flexShrink: 1,
    fontSize: 20,
    lineHeight: 25,
    color: "#FFFFFF",
  },
  bizProviderNameCompact: {
    fontSize: 16.5,
    lineHeight: 21,
  },
  bizMetaLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  bizMetaText: {
    fontSize: 12.5,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.85)",
    flexShrink: 1,
  },
  bizCategoryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: 102,
  },
  bizCategoryPillText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
    flexShrink: 1,
  },
  bizVerifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  bizVerifiedPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  bizOwnerRatingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  bizOwnerRatingText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#92400E",
  },
  avatarRow: {
    flexDirection: "row",
    gap: 14,
    alignItems: "flex-start",
    marginTop: -2,
    marginBottom: 14,
  },
  identityText: {
    flex: 1,
    minWidth: 0,
    paddingTop: 2,
  },
  personalAvatarCol: {
    alignItems: "center",
    gap: 6,
  },
  personalRolePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3.5,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: "#E8F5EE",
    borderWidth: 1,
    borderColor: "#CBEAD9",
  },
  personalRolePillText: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#075B43",
  },
  personalIdentityText: {
    paddingTop: 6,
  },
  personalLocationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 5,
  },
  avatarContainer: {
    position: "relative",
    marginTop: -56,
  },
  orgAboutBox: {
    backgroundColor: "#F4FAF6",
    borderRadius: 16,
    marginHorizontal: 14,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#DCEAE2",
    gap: 6,
  },
  orgAboutHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  orgAboutIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },
  orgAboutLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#075B43",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  orgAboutText: {
    fontSize: 13.5,
    fontWeight: "500",
    color: "#1E3A2F",
    lineHeight: 20,
  },
  orgAboutToggle: {
    alignSelf: "flex-start",
    paddingTop: 2,
  },
  orgAboutToggleText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#075B43",
  },
  orgFollowWrap: {
    marginHorizontal: 14,
    marginTop: 12,
  },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    backgroundColor: "#F1F5F9",
  },
  avatarFallback: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    fontSize: 26,
    fontWeight: "800",
    color: colors.marketplaceGreen,
  },
  verifiedBadge: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#10B981",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  providerName: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.marketplaceInk,
    letterSpacing: -0.4,
  },
  providerTitle: {
    fontSize: 14.5,
    fontWeight: "500",
    color: colors.marketplaceMuted,
    marginTop: 2,
    marginBottom: 0,
  },
  identityMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 12,
    rowGap: 4,
    marginTop: 6,
  },
  identityMetaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  identityMetaDot: {
    fontSize: 10,
    color: "#A0AEC0",
  },
  identityMetaText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#647E72",
  },
  overviewHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  overviewTitle: { color: colors.marketplaceInk, fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
  overviewStatus: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, backgroundColor: "#EAF7F0" },
  overviewStatusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#0A9B71" },
  overviewStatusText: { color: "#176A4F", fontSize: 9, fontWeight: "700" },
  overviewGrid: { flexDirection: "row", gap: 7, marginBottom: 16 },
  overviewMetric: { flex: 1, minWidth: 0, minHeight: 92, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, paddingVertical: 8, borderRadius: 15, backgroundColor: "#F9FAF9", borderWidth: 1, borderColor: "#EDF1EE" },
  overviewMetricValue: { marginTop: 5, color: colors.marketplaceInk, fontSize: 17, lineHeight: 19, fontWeight: "800" },
  overviewMetricLabel: { marginTop: 3, color: colors.marketplaceMuted, fontSize: 8.5, lineHeight: 11, fontWeight: "600", textAlign: "center" },
  onlineBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: "#10B981",
  },
  onlineText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#10B981",
  },
  actionsContainer: {
    gap: 10,
    marginBottom: 4,
  },
  primaryBtn: {
    backgroundColor: colors.marketplaceGreen,
    height: 48,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  contactLockedNotice: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "#F1F5F3", borderWidth: 1, borderColor: "#E2E8E4" },
  contactLockedText: { color: colors.marketplaceMuted, fontSize: 12.5, fontWeight: "600", textAlign: "center" },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  secondaryBtn: {
    backgroundColor: "#FFFFFF",
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.marketplaceGreen,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.marketplaceGreen,
  },
  section: {
    marginTop: 20,
    paddingTop: 0,
    borderTopWidth: 0,
    borderTopColor: "#F1F5F3",
  },
  servicesJobsDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#DCE6DF",
    marginTop: 16,
    marginBottom: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  sectionHeaderBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.marketplaceInk,
    letterSpacing: -0.2,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.marketplaceGreen,
  },
  bioText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.marketplaceMuted,
    marginBottom: 16,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  statGridCard: {
    flexBasis: "46%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#EDF2EE",
  },
  statGridLabel: {
    fontSize: 11,
    color: colors.marketplaceMuted,
    fontWeight: "500",
  },
  statGridValue: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.marketplaceInk,
    marginTop: 2,
  },
  chipsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    backgroundColor: "#F3F5F4",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5EBE7",
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "500",
    color: colors.marketplaceInk,
  },
  availabilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  availabilityDays: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.marketplaceInk,
  },
  availableBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  availableBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#10B981",
  },
  availabilityHours: {
    fontSize: 13,
    color: colors.marketplaceMuted,
  },
  photosScroll: {
    gap: 10,
  },
  workPhotoThumb: {
    width: 86,
    height: 86,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#E2E8F0",
  },
  reputationHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 },
  reputationTitle: { color: colors.marketplaceInk, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  verifiedProviderPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 15, backgroundColor: "#EAF7F0" },
  verifiedProviderText: { color: "#176A4F", fontSize: 9, fontWeight: "700" },
  reputationTabs: { position: "relative", flexDirection: "row", gap: 5, padding: 4, marginBottom: 12, borderRadius: 15, backgroundColor: "#EEF4F0" },
  reputationTabSlider: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    backgroundColor: "#086345",
    shadowColor: "#064E38",
    shadowOpacity: 0.16,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  reputationTab: { flex: 1, minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 12, zIndex: 1 },
  reputationTabActive: { backgroundColor: "#086345", shadowColor: "#064E38", shadowOpacity: 0.16, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  reputationTabText: { color: "#557467", fontSize: 12, fontWeight: "700" },
  reputationTabTextActive: { color: "#FFFFFF" },
  reputationPagerWindow: { width: "100%", overflow: "hidden" },
  reputationPager: { width: "100%", flexGrow: 0 },
  reputationPagerContent: { alignItems: "flex-start" },
  reputationPage: { flexShrink: 0 },
  reputationPanel: { padding: 14, borderRadius: 18, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E9EFEB", shadowColor: "#123D2D", shadowOpacity: 0.04, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  reputationPanelTitle: { color: colors.marketplaceInk, fontSize: 14, fontWeight: "800" },
  reputationPanelCaption: { marginTop: 3, marginBottom: 12, color: colors.marketplaceMuted, fontSize: 10, lineHeight: 14 },
  ratingBreakdownCard: {
    width: "100%",
    minHeight: 118,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 13,
    borderRadius: 16,
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#F0EFEE",
  },
  ratingBreakdownScore: { width: 105, alignItems: "center", justifyContent: "center", paddingRight: 12, borderRightWidth: 1, borderRightColor: "#E8EEE9" },
  ratingBreakdownValue: { color: colors.marketplaceInk, fontSize: 31, lineHeight: 35, fontWeight: "800" },
  ratingBreakdownCaption: { marginTop: 4, color: colors.marketplaceMuted, fontSize: 9, fontWeight: "600", textAlign: "center" },
  ratingBreakdownRows: { flex: 1, gap: 7 },
  ratingBreakdownRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  ratingBreakdownStarLabel: { width: 9, color: colors.marketplaceMuted, fontSize: 10, textAlign: "right" },
  ratingTrack: { flex: 1, height: 6, overflow: "hidden", borderRadius: 4, backgroundColor: "#ECEDEE" },
  ratingTrackFill: { height: "100%", borderRadius: 4, backgroundColor: "#E6AA32" },
  ratingBreakdownPercent: { width: 28, color: colors.marketplaceMuted, fontSize: 9, textAlign: "right" },
  trustHighlightsLabel: { marginTop: 16, marginBottom: 8, color: "#789085", fontSize: 9, fontWeight: "800", letterSpacing: 0.7 },
  trustHighlights: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  trustHighlight: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 18, backgroundColor: "#F4F8F5", borderWidth: 1, borderColor: "#E6EEE8" },
  trustHighlightText: { color: "#39564A", fontSize: 9, fontWeight: "700" },
  credentialCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EDF1EE" },
  credentialIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#EFF8F3" },
  credentialCopy: { flex: 1 },
  credentialTitle: { color: colors.marketplaceInk, fontSize: 11, fontWeight: "700" },
  credentialCaption: { marginTop: 3, color: colors.marketplaceMuted, fontSize: 9, lineHeight: 13 },
  feedbackReviewList: { gap: 10 },
  feedbackReviewScroll: { maxHeight: 340 },
  feedbackEmpty: {
    flex: 1,
    minHeight: 166,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  feedbackEmptyFull: { minHeight: 160, borderRadius: 14, backgroundColor: "#F6FAF7", borderWidth: 1, borderColor: "#E5EFE9" },
  feedbackEmptyIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  feedbackEmptyTitle: { color: colors.marketplaceInk, fontSize: 13, fontWeight: "700", textAlign: "center" },
  feedbackEmptyText: { marginTop: 4, color: colors.marketplaceMuted, fontSize: 11.5, lineHeight: 16, textAlign: "center" },
  reviewCard: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: "#E6EFEA",
  },
  reviewTopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 9,
  },
  reviewerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    overflow: "hidden",
  },
  reviewerAvatarText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#075B43",
  },
  reviewerInfo: {
    flex: 1,
    minWidth: 0,
  },
  reviewerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  reviewerName: {
    fontSize: 13.5,
    fontWeight: "700",
    color: colors.marketplaceInk,
    flexShrink: 1,
  },
  reviewDate: {
    fontSize: 11,
    color: "#7C9186",
    marginTop: 1,
  },
  reviewStarsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 2,
  },
  reviewStarPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    marginLeft: 8,
  },
  reviewStarPillText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#92400E",
  },
  reviewBody: {
    fontSize: 13,
    lineHeight: 19,
    color: "#1E293B",
  },
  reviewBodyMuted: {
    color: "#7C9186",
    fontStyle: "italic",
  },
  feedbackJobChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    marginTop: 9,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#EFF6F2",
  },
  feedbackJobText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#075B43",
    maxWidth: 220,
  },
  emptyReviewsCard: {
    backgroundColor: "#F9FAF8",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  emptyReviewsText: {
    fontSize: 12.5,
    color: colors.marketplaceMuted,
    textAlign: "center",
  },
  safetyLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginTop: 28,
  },
  safetyLinkText: {
    fontSize: 12,
    color: "#94A3B8",
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.marketplacePaper,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: colors.marketplaceMuted,
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.marketplacePaper,
    paddingHorizontal: 24,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.marketplaceInk,
    marginTop: 12,
    marginBottom: 6,
  },
  errorSubtitle: {
    fontSize: 13,
    color: colors.marketplaceMuted,
    textAlign: "center",
    marginBottom: 20,
  },
  backButtonDefault: {
    backgroundColor: colors.marketplaceGreen,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  backButtonDefaultText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },
  activeJobsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  activeJobsHeading: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.marketplaceInk,
    letterSpacing: -0.3,
  },
  activeJobsSubtitle: {
    fontSize: 12,
    color: colors.marketplaceMuted,
    marginTop: 2,
  },
  activeJobsBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#059669",
  },
  activeJobsBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#065F46",
  },
  activeJobsList: {
    gap: 12,
    marginHorizontal: -6,
  },
  showMoreJobsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#F2F8F4",
    borderWidth: 1,
    borderColor: "#D6EAE0",
  },
  showMoreJobsText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#075B43",
  },
  currentJobCardHighlight: {
    borderWidth: 2,
    borderColor: "#075B43",
    borderRadius: 22,
    padding: 6,
    backgroundColor: "#E6F6EE",
    gap: 6,
  },
  currentJobBanner: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    backgroundColor: "#075B43",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginLeft: 4,
  },
  currentJobBannerText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  activeJobsEmpty: {
    paddingVertical: 22,
    paddingHorizontal: 18,
    borderRadius: 18,
    backgroundColor: "#F8FAF9",
    borderWidth: 1,
    borderColor: "#E2EBE6",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  activeJobsEmptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  activeJobsEmptyTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.marketplaceInk,
    textAlign: "center",
  },
  activeJobsEmptySubtitle: {
    fontSize: 12,
    color: colors.marketplaceMuted,
    textAlign: "center",
    lineHeight: 17,
    maxWidth: 260,
  },
  activeJobsFollowBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 8,
    backgroundColor: "#E8F5EE",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#BFE3D0",
  },
  activeJobsFollowBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#075B43",
  },
});
