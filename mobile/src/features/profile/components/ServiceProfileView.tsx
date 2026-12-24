import { useState, useMemo, useRef } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  ScrollView,
  LayoutAnimation,
  Platform,
  UIManager,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { colors } from "../../../components/ui";
import { ServiceProfileViewSkeleton } from "../../../components/SkeletonLoader";
import { MyServiceCollection } from "./MyServiceCollection";
import { ServiceGrowthSheet } from "./ServiceGrowthSheet";
import { RoleReputationSection } from "./RoleReputationSection";
import type { ServiceRoleData, ServiceFeedbackReview } from "../types";

// Enable LayoutAnimation on Android for the Legacy Architecture only.
// The New Architecture (Fabric) makes this call a no-op and emits a console
// warning, so guard against it using the presence of nativeFabricUIManager
// (set by Fabric) or the __fbBatchedBridgeConfig sentinel (not set by Fabric).
if (
  Platform.OS === "android" &&
  typeof UIManager.setLayoutAnimationEnabledExperimental === "function" &&
  !(global as any).nativeFabricUIManager
) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    // Legacy API unavailable in this architecture — safe to ignore.
  }
}

function formatReviewDate(timestamp?: number): string {
  if (!timestamp) return "Recently";
  const time = timestamp * (timestamp < 1e11 ? 1000 : 1);
  if (isNaN(time)) return "Recently";
  const diffSec = Math.floor((Date.now() - time) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return new Date(time).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" });
}

function getInitials(name?: string): string {
  if (!name) return "C";
  const trimmed = name.trim();
  if (!trimmed) return "C";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    const first = parts[0].charAt(0);
    const second = parts[1].charAt(0);
    return `${first}${second}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function ServiceProfileView({
  data,
  isOwner = true,
  loading = false,
  error,
  onRetry,
  initialServiceId,
}: {
  data?: ServiceRoleData;
  isOwner?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  initialServiceId?: string;
}) {
  const [activeTab, setActiveTab] = useState<"rating" | "feedback">("rating");
  const [filterRating, setFilterRating] = useState<"all" | "5">("all");
  const [viewportWidth, setViewportWidth] = useState(0);
  const [segmentWidth, setSegmentWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(0)).current;

  const handleTabChange = (tab: "rating" | "feedback") => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    Animated.spring(slideAnim, {
      toValue: tab === "rating" ? 0 : 1,
      tension: 65,
      friction: 10,
      useNativeDriver: true,
    }).start();
  };

  const [growthSheetOpen, setGrowthSheetOpen] = useState(false);
  const [growExpanded, setGrowExpanded] = useState(false);
  const growAnimation = useRef(new Animated.Value(0)).current;

  const toggleGrowExpanded = () => {
    LayoutAnimation.configureNext({
      duration: 250,
      create: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
      update: {
        type: LayoutAnimation.Types.easeInEaseOut,
      },
      delete: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
    });
    const toValue = growExpanded ? 0 : 1;
    setGrowExpanded((prev) => !prev);
    Animated.timing(growAnimation, {
      toValue,
      duration: 240,
      useNativeDriver: true,
    }).start();
  };

  const chevronRotate = growAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });

  const services = data?.services || [];
  const activeServices = services.filter((s) => s.available).length;
  const pausedServices = services.length - activeServices;
  const completedServices =
    data?.completed ||
    services.reduce((total, s) => total + (s.completedBookings || 0), 0);
  const hasReviews = (data?.totalReviews || 0) > 0 && data?.rating !== null;
  const activeRequests = data?.activeRequests || 0;
  const pendingRequests = data?.pendingRequests || 0;
  const totalPipelineRequests = activeRequests + pendingRequests;

  // Star distribution breakdown
  const dist = data?.starDistribution || {
    stars5: 0,
    stars4: 0,
    stars3: 0,
    stars2: 0,
    stars1: 0,
  };

  // All reviews across all service offerings
  const allReviews: (ServiceFeedbackReview & { serviceTitle: string })[] =
    data?.recentFeedback || [];

  const totalRev = data?.totalReviews ?? allReviews.length;
  const hasRating = totalRev > 0 && data?.rating != null;
  const s5 = dist.stars5 ?? (hasRating ? totalRev : 0);
  const s4 = dist.stars4 ?? 0;
  const s3 = dist.stars3 ?? 0;
  const p5 = totalRev > 0 ? Math.round((s5 / totalRev) * 100) : 0;
  const p4 = totalRev > 0 ? Math.round((s4 / totalRev) * 100) : 0;
  const p3 = totalRev > 0 ? Math.round((s3 / totalRev) * 100) : 0;

  const reviewsToDisplay = useMemo(() => {
    return filterRating === "5"
      ? allReviews.filter((r) => Number(r.stars) === 5 || Math.round(Number(r.stars)) === 5)
      : allReviews;
  }, [allReviews, filterRating]);

  // Dynamic growth suggestions based on real metrics
  const suggestions = useMemo(() => {
    const list: {
      id: string;
      icon: keyof typeof Ionicons.glyphMap;
      title: string;
      desc: string;
      tag?: string;
      priority: number;
    }[] = [];

    if (services.length === 0) {
      list.push({
        id: "create_first_service",
        icon: "add-circle",
        title: "List your first service",
        desc: "Set price & area to start getting customer calls",
        tag: "Get Started",
        priority: 1,
      });
    }

    if (pausedServices > 0) {
      list.push({
        id: "paused_services",
        icon: "play-circle",
        title: `Resume ${pausedServices} paused listing${pausedServices > 1 ? "s" : ""}`,
        desc: "Make services active so clients can find you",
        tag: "Visibility",
        priority: 2,
      });
    }

    const missingPhotos = services.find(
      (s) => !s.portfolioUrls || s.portfolioUrls.length === 0,
    );
    if (missingPhotos) {
      list.push({
        id: "add_portfolio_photos",
        icon: "images",
        title: "Add real photos of work",
        desc: "Help customers see examples of your work before they send a request.",
        tag: "Trust",
        priority: 3,
      });
    }

    const missingOfferings = services.find(
      (s) => !s.offerings || s.offerings.length === 0,
    );
    if (missingOfferings) {
      list.push({
        id: "add_pricing_tiers",
        icon: "pricetag",
        title: "Add package pricing",
        desc: "Show what each package includes and how you price the work.",
        tag: "Pricing",
        priority: 4,
      });
    }

    const phoneHiddenService = services.find((s) => !s.phoneVisible);
    if (phoneHiddenService) {
      list.push({
        id: "enable_phone",
        icon: "call",
        title: "Show direct calling number",
        desc: "Urgent clients prefer calling immediately",
        tag: "More Calls",
        priority: 5,
      });
    }

    const missingHours = services.find(
      (s) => !s.operatingHours || s.operatingHours === "",
    );
    if (missingHours) {
      list.push({
        id: "set_operating_hours",
        icon: "time",
        title: "Set operating hours & days",
        desc: "Clear working hours prevent missed booking calls",
        tag: "Trust",
        priority: 6,
      });
    }

    if (completedServices > 0 && (data?.totalReviews || 0) < 5) {
      list.push({
        id: "collect_reviews",
        icon: "star",
        title: "Request 5★ client reviews",
        desc: "Past client ratings unlock your Top Rated badge",
        tag: "Top Rated",
        priority: 7,
      });
    }

    const smallRadiusService = services.find((s) => (s.radiusKm || 0) < 20);
    if (smallRadiusService) {
      list.push({
        id: "expand_radius",
        icon: "navigate-circle",
        title: "Expand coverage to 20+ km",
        desc: "A wider radius can make your service available in more nearby areas.",
        tag: "Coverage",
        priority: 8,
      });
    }

    // Always include response time best practice
    list.push({
      id: "fast_response",
      icon: "flash",
      title: "Reply within 15 minutes",
      desc: "A timely reply helps customers understand the next step.",
      tag: "Requests",
      priority: 9,
    });

    list.sort((a, b) => a.priority - b.priority);
    return list.slice(0, 4);
  }, [
    services,
    pausedServices,
    completedServices,
    data?.totalReviews,
    data?.radiusKm,
  ]);

  if (loading) {
    return <ServiceProfileViewSkeleton />;
  }

  if (error || !data) {
    return (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Service Profile</Text>
        <Text style={styles.cardSubtitle}>
          {error || "Service profile data is currently unavailable."}
        </Text>
        {!!onRetry && (
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={styles.retryButton}
          >
            <Ionicons name="refresh" size={16} color="#FFFFFF" />
            <Text style={styles.actionPrimaryText}>Try again</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {isOwner && (
        <View style={styles.ownerActions}>
          <View style={styles.ownerIntro}>
            <Text style={styles.ownerEyebrow}>PROVIDER MODE</Text>
            <Text style={styles.ownerTitle}>Manage your services</Text>
            <Text style={styles.ownerSubtitle}>Your customer account still works as usual. Switch back whenever you want to find a service.</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace({ pathname: "/(tabs)/profile", params: { role: "seeker" } })}
            style={styles.modeButton}
          >
            <Ionicons name="search-outline" size={17} color="#075B43" />
            <Text style={styles.modeButtonText}>Find a service</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/service-requests")}
            style={[styles.requestsButton, pendingRequests > 0 && styles.requestsButtonAttention]}
          >
            <View style={styles.requestsIcon}><Ionicons name="chatbubbles-outline" size={19} color="#075B43" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.requestsTitle}>{pendingRequests > 0 ? `${pendingRequests} request${pendingRequests === 1 ? "" : "s"} need${pendingRequests === 1 ? "s" : ""} a reply` : "Service requests"}</Text>
              <Text style={styles.requestsSubtitle}>{activeRequests > 0 ? `${activeRequests} accepted or in progress` : "Review customer requests and updates"}</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color="#075B43" />
          </Pressable>
        </View>
      )}
      {/* ── 1. Live Service Business Performance Dashboard ────────────────── */}
      <View style={styles.perfCard}>
        {/* Header: Title + Live Status */}
        <View style={styles.perfHeader}>
          <View style={styles.perfTitleRow}>
            <Ionicons name="stats-chart" size={14} color="#047857" />
            <Text style={styles.perfTitle}>Performance</Text>
          </View>
          {services.length > 0 && (
            <View style={[styles.perfStatusPill, activeServices > 0 ? styles.perfStatusPillActive : styles.perfStatusPillPaused]}>
              <View style={[styles.perfStatusDot, { backgroundColor: activeServices > 0 ? "#10B981" : "#F59E0B" }]} />
              <Text style={[styles.perfStatusText, { color: activeServices > 0 ? "#047857" : "#B45309" }]}>
                {activeServices > 0 ? "Accepting Bookings" : "Paused"}
              </Text>
            </View>
          )}
        </View>

        {/* 2 Micro-Tiles: Total Services & Services Completed */}
        <View style={styles.perfTilesRow}>
          {/* Tile 1: Total Services */}
          <View style={styles.perfTile}>
            <View style={[styles.perfTileIconBox, { backgroundColor: "#ECFDF5" }]}>
              <Ionicons name="storefront-outline" size={16} color="#047857" />
            </View>
            <View style={styles.perfTileTextCol}>
              <Text style={styles.perfTileVal}>{services.length}</Text>
              <Text style={styles.perfTileLabel} numberOfLines={1}>Total Services</Text>
            </View>
          </View>

          {/* Tile 2: Completed Bookings */}
          <View style={styles.perfTile}>
            <View style={[styles.perfTileIconBox, { backgroundColor: "#F0FDF4" }]}>
              <Ionicons name="checkmark-done-circle-outline" size={17} color="#059669" />
            </View>
            <View style={styles.perfTileTextCol}>
              <Text style={styles.perfTileVal}>{completedServices}</Text>
              <Text style={styles.perfTileLabel} numberOfLines={1}>Completed</Text>
            </View>
          </View>
        </View>
      </View>

      {/* ── 2. Unified Rating & Feedback (Matching Service Profile Design) ── */}
      <RoleReputationSection
        role="service"
        rating={data?.rating ?? null}
        totalReviews={totalRev}
        starDistribution={data?.starDistribution}
        reviews={allReviews.map((r) => ({
          id: r.id,
          stars: r.stars,
          body: r.body,
          authorName: r.authorName,
          authorId: r.authorId,
          authorPhotoUrl: r.authorPhoto,
          authorOrgId: r.authorOrgId,
          authorIdentity: r.authorIdentity,
          jobTitle: r.serviceTitle,
          createdAt: r.createdAt,
        }))}
        reputationTitle="Business Reputation"
        verifiedBadgeText="Verified Service"
        feedbackTitle="Customer Feedback"
        feedbackSubtitle="Direct reviews from completed service bookings"
        accentColor="#075B43"
      />

      {/* ── 3. My Services Collection & Listings Management ───────────────── */}
      <MyServiceCollection
        services={services}
        initialServiceId={initialServiceId}
      />

      {/* ── 4. Ways to Grow Your Business (Collapsible Accordion Dropdown) ── */}
      {isOwner && suggestions.length > 0 && (
        <View style={styles.growCard}>
          <Pressable
            onPress={toggleGrowExpanded}
            android_ripple={{ color: "rgba(4, 120, 87, 0.06)" }}
            accessibilityRole="button"
            accessibilityLabel="Ways to grow your business recommendations"
            accessibilityState={{ expanded: growExpanded }}
          >
            <View style={styles.growHeaderRow}>
              <View style={styles.growIconCircle}>
                <Ionicons name="sparkles" size={18} color="#D97706" />
              </View>

              <View style={styles.growTextCol}>
                <Text style={styles.growTitle}>Ways to Grow Your Business</Text>
                <Text style={styles.growSubtitle} numberOfLines={1}>
                  {growExpanded
                    ? "Tap recommendations below to optimize listings"
                    : `${suggestions.length} listing details you can improve`}
                </Text>
              </View>

              <View style={styles.growBadgePill}>
                <Text style={styles.growBadgeText}>{suggestions.length} Steps</Text>
                <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                  <Ionicons name="chevron-down" size={14} color="#047857" />
                </Animated.View>
              </View>
            </View>
          </Pressable>

          {growExpanded && (
            <Animated.View style={[styles.growContent, { opacity: growAnimation }]}>
              <View style={styles.growDivider} />
              <View style={styles.growList}>
                {suggestions.map((item) => (
                  <View key={item.id} style={styles.growSimpleRow}>
                    <View style={styles.growSimpleIcon}>
                      <Ionicons name={item.icon} size={16} color="#047857" />
                    </View>
                    <View style={styles.growSimpleTextCol}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <Text style={styles.growSimpleTitle}>{item.title}</Text>
                        {item.tag ? (
                          <View style={styles.growItemTagBadge}>
                            <Text style={styles.growItemTagText}>{item.tag}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.growSimpleDesc}>{item.desc}</Text>
                    </View>
                  </View>
                ))}
              </View>

            </Animated.View>
          )}
        </View>
      )}

      {growthSheetOpen && (
        <ServiceGrowthSheet
          services={services}
          onClose={() => setGrowthSheetOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ownerActions: {
    backgroundColor: "#F5FAF7",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#DCEBE2",
    padding: 16,
    gap: 12,
  },
  ownerIntro: { gap: 3 },
  ownerEyebrow: { color: "#047857", fontSize: 10, fontWeight: "800", letterSpacing: 1.1 },
  ownerTitle: { color: "#10271D", fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  ownerSubtitle: { color: "#617369", fontSize: 12, lineHeight: 18 },
  modeButton: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7,
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCEBE2",
  },
  modeButtonText: { color: "#075B43", fontSize: 12, fontWeight: "700" },
  requestsButton: {
    minHeight: 62, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 10,
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCEBE2",
  },
  requestsButtonAttention: { backgroundColor: "#F0FDF4", borderColor: "#A7D9BB" },
  requestsIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#E5F4EA", alignItems: "center", justifyContent: "center" },
  requestsTitle: { color: "#10271D", fontSize: 14, fontWeight: "800" },
  requestsSubtitle: { color: "#617369", fontSize: 11, marginTop: 2 },
  container: {
    gap: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E6ECE8",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.ink,
    letterSpacing: -0.3,
  },
  cardSubtitle: {
    fontSize: 12,
    color: colors.mutedLight,
    marginTop: 3,
    lineHeight: 16,
  },
  perfCard: {
    backgroundColor: "#FBFDFB",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    borderWidth: 1,
    borderColor: "#E7EFEA",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 3,
    elevation: 1,
    gap: 10,
  },
  perfHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  perfTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  perfTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.ink,
    letterSpacing: -0.2,
  },
  perfStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9,
    borderWidth: 1,
  },
  perfStatusPillActive: {
    backgroundColor: "#F0FDF4",
    borderColor: "#DCFCE7",
  },
  perfStatusPillPaused: {
    backgroundColor: "#FEF3C7",
    borderColor: "#FDE68A",
  },
  perfStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  perfStatusText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  perfTilesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  perfTile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E6ECE8",
    gap: 8,
  },
  perfTileIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  perfTileTextCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  perfTileVal: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  perfTileLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
    lineHeight: 14,
    marginTop: 1,
  },
  segmentContainer: {
    flexDirection: "row",
    backgroundColor: "#EBF3EE",
    borderRadius: 16,
    padding: 4,
    position: "relative",
  },
  slidingPill: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    backgroundColor: "#075B43",
    borderRadius: 12,
    zIndex: 1,
    shadowColor: "#075B43",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: "transparent",
    zIndex: 2,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#075B43",
  },
  segmentTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  sliderViewport: {
    width: "100%",
    overflow: "hidden",
  },
  sliderTrack: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  slidePane: {
    width: "100%",
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  reputationHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  trustShield: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#E9F8EF",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  trustShieldText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#075B43",
  },
  ratingHero: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAFBF9",
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#EEF3EF",
    gap: 14,
  },
  scoreBlock: {
    alignItems: "center",
    minWidth: 90,
  },
  ratingBigNumber: {
    fontSize: 38,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -1,
  },
  starsRow: {
    flexDirection: "row",
    gap: 2,
    marginVertical: 3,
  },
  reviewCountText: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: "600",
  },
  distributionBlock: {
    flex: 1,
    gap: 5,
  },
  distRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  distStarLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.ink,
    width: 22,
  },
  distBarBg: {
    flex: 1,
    height: 6,
    backgroundColor: "#E8ECE9",
    borderRadius: 3,
    overflow: "hidden",
  },
  distBarFill: {
    height: "100%",
    backgroundColor: "#075B43",
    borderRadius: 3,
  },
  distPctText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
    width: 28,
    textAlign: "right",
  },
  filterPillsRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "#F1F5F2",
  },
  filterPillActive: {
    backgroundColor: "#075B43",
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
  },
  filterPillTextActive: {
    color: "#FFFFFF",
  },
  reviewsList: {
    gap: 8,
  },
  reviewsScroll: { maxHeight: 280 },
  reviewItem: {
    paddingVertical: 6,
  },
  reviewDivider: {
    borderBottomWidth: 1,
    borderBottomColor: "#F0F4F1",
    paddingBottom: 10,
  },
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  customerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E9F8EF",
    alignItems: "center",
    justifyContent: "center",
  },
  customerInitial: {
    fontSize: 13,
    fontWeight: "800",
    color: "#075B43",
  },
  customerName: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.ink,
  },
  verifiedCustomerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  verifiedCustomerText: {
    fontSize: 11,
    color: colors.mutedLight,
  },
  starsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FEF7E7",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  starsPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#B45309",
  },
  reviewBody: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
  },
  emptyReviewsBlock: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyReviewsIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#E9F8EF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyReviewsTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.ink,
  },
  emptyReviewsSub: {
    fontSize: 12,
    color: colors.mutedLight,
    textAlign: "center",
    lineHeight: 17,
    maxWidth: 260,
  },
  reviewServiceTagBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: 160,
  },
  reviewServiceTagText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#047857",
  },
  reviewDateText: {
    fontSize: 10.5,
    color: colors.mutedLight,
    fontWeight: "500",
  },
  growCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    marginTop: 4,
  },
  growHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 10,
    width: "100%",
  },
  growIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#FDE68A",
    alignItems: "center",
    justifyContent: "center",
  },
  growTextCol: {
    flex: 1,
    minWidth: 0,
  },
  growTitle: {
    fontSize: 14.5,
    fontWeight: "800",
    color: colors.ink,
    letterSpacing: -0.2,
  },
  growSubtitle: {
    fontSize: 11.5,
    color: colors.mutedLight,
    marginTop: 2,
    lineHeight: 15,
  },
  growBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  growBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#047857",
  },
  growContent: {
    paddingHorizontal: 14,
    paddingBottom: 16,
  },
  growDivider: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginBottom: 12,
  },
  growList: {
    gap: 8,
  },
  growSimpleRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAFBF9",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EEF3EF",
    gap: 10,
  },
  growSimpleIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  growSimpleTextCol: {
    flex: 1,
    minWidth: 0,
  },
  growSimpleTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: colors.ink,
  },
  growItemTagBadge: {
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  growItemTagText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#B45309",
  },
  growSimpleDesc: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  growTipBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F0FDF4",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DCFCE7",
    marginTop: 12,
  },
  growTipText: {
    flex: 1,
    fontSize: 11,
    color: "#166534",
    lineHeight: 15,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#047857",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginTop: 14,
    alignSelf: "flex-start",
  },
  actionPrimaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
