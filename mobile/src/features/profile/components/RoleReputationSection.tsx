import { useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  ScrollView,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { AppImage } from "../../../components/AppImage";
import { colors } from "../../../components/ui";

export type RoleReputationReview = {
  id?: string;
  stars: number;
  body: string;
  authorName: string;
  authorId?: string;
  authorPhotoUrl?: string | null;
  authorOrgId?: string | null;
  authorIdentity?: "business" | "personal";
  jobTitle?: string;
  createdAt?: number;
};

export type RoleReputationSectionProps = {
  role: "provider" | "seeker" | "service";
  rating: number | null;
  totalReviews: number;
  starDistribution?: {
    stars5?: number;
    stars4?: number;
    stars3?: number;
    stars2?: number;
    stars1?: number;
  };
  reviews: RoleReputationReview[];
  reputationTitle?: string;
  verifiedBadgeText?: string;
  feedbackTitle?: string;
  feedbackSubtitle?: string;
  accentColor?: string;
  onPressAuthor?: (review: RoleReputationReview) => void;
};

function formatReviewDate(timestamp?: number): string {
  if (!timestamp) return "";
  const time = timestamp * (timestamp < 1e11 ? 1000 : 1);
  if (isNaN(time)) return "";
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

export function RoleReputationSection({
  role,
  rating,
  totalReviews,
  starDistribution,
  reviews,
  reputationTitle = "Reputation",
  verifiedBadgeText = "Verified Member",
  feedbackTitle = "Feedback",
  feedbackSubtitle = "Direct feedback from completed work",
  accentColor = "#075B43",
  onPressAuthor,
}: RoleReputationSectionProps) {
  const [activeTab, setActiveTab] = useState<"rating" | "feedback">("rating");
  const [filterRating, setFilterRating] = useState<"all" | "5">("all");
  const [visibleCount, setVisibleCount] = useState(5);
  const [isExpanded, setIsExpanded] = useState(false);
  const router = useRouter();
  const [segmentWidth, setSegmentWidth] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);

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

  const hasRating = totalReviews > 0 && rating != null;

  const s5 = starDistribution?.stars5 ?? (hasRating ? totalReviews : 0);
  const s4 = starDistribution?.stars4 ?? 0;
  const s3 = starDistribution?.stars3 ?? 0;
  const s2 = starDistribution?.stars2 ?? 0;
  const s1 = starDistribution?.stars1 ?? 0;
  const distributionRows = [
    { star: 5, pct: totalReviews > 0 ? Math.round((s5 / totalReviews) * 100) : 0 },
    { star: 4, pct: totalReviews > 0 ? Math.round((s4 / totalReviews) * 100) : 0 },
    { star: 3, pct: totalReviews > 0 ? Math.round((s3 / totalReviews) * 100) : 0 },
    { star: 2, pct: totalReviews > 0 ? Math.round((s2 / totalReviews) * 100) : 0 },
    { star: 1, pct: totalReviews > 0 ? Math.round((s1 / totalReviews) * 100) : 0 },
  ];

  const validReviews = useMemo(
    () => reviews.filter((r) => r.body && r.body.trim().length > 0),
    [reviews]
  );
  const reviewsToDisplay = useMemo(
    () => (filterRating === "5" ? validReviews.filter((r) => r.stars === 5) : validReviews),
    [filterRating, validReviews]
  );

  return (
    <View style={styles.container}>
      {/* ── 1. Sliding Segmented Control ── */}
      <View
        style={styles.segmentContainer}
        onLayout={(e) => setSegmentWidth(e.nativeEvent.layout.width)}
      >
        {segmentWidth > 0 && (
          <Animated.View
            style={[
              styles.slidingPill,
              {
                width: (segmentWidth - 8) / 2,
                backgroundColor: accentColor,
                transform: [
                  {
                    translateX: slideAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, (segmentWidth - 8) / 2],
                    }),
                  },
                ],
              },
            ]}
          />
        )}

        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "rating" }}
          accessibilityLabel="Show ratings and reputation"
          onPress={() => handleTabChange("rating")}
          style={styles.segmentBtn}
        >
          <Ionicons
            name="star"
            size={13}
            color={activeTab === "rating" ? "#FFFFFF" : accentColor}
          />
          <Text
            style={[
              styles.segmentText,
              { color: activeTab === "rating" ? "#FFFFFF" : accentColor },
              activeTab === "rating" && styles.segmentTextActive,
            ]}
          >
            Rating ({hasRating ? rating.toFixed(1) : "New"})
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "feedback" }}
          accessibilityLabel="Show customer feedback"
          onPress={() => handleTabChange("feedback")}
          style={styles.segmentBtn}
        >
          <Ionicons
            name="chatbubbles"
            size={13}
            color={activeTab === "feedback" ? "#FFFFFF" : accentColor}
          />
          <Text
            style={[
              styles.segmentText,
              { color: activeTab === "feedback" ? "#FFFFFF" : accentColor },
              activeTab === "feedback" && styles.segmentTextActive,
            ]}
          >
            Feedback ({totalReviews})
          </Text>
        </Pressable>
      </View>

      {/* ── 2. Sliding Window Viewport ── */}
      <View
        style={styles.sliderViewport}
        onLayout={(e) => setViewportWidth(e.nativeEvent.layout.width)}
      >
        <Animated.View
          style={[
            styles.sliderTrack,
            viewportWidth > 0 && {
              width: viewportWidth * 2,
              transform: [
                {
                  translateX: slideAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -viewportWidth],
                  }),
                },
              ],
            },
          ]}
        >
          {/* ── Pane 1: Reputation Showcase ── */}
          <View style={[styles.slidePane, viewportWidth > 0 && { width: viewportWidth }]}>
            <View style={styles.card}>
              <View style={styles.reputationTopBlock}>
                <View style={styles.reputationHeaderRow}>
                  <Text style={styles.cardTitle}>{reputationTitle}</Text>
                  <View style={[styles.trustShield, { backgroundColor: `${accentColor}15` }]}>
                    <Ionicons name="shield-checkmark" size={11} color={accentColor} />
                    <Text style={[styles.trustShieldText, { color: accentColor }]}>
                      {verifiedBadgeText}
                    </Text>
                  </View>
                </View>
                <Text style={styles.cardSubtitle}>
                  {totalReviews > 0
                    ? `${totalReviews} verified review${totalReviews === 1 ? "" : "s"}`
                    : "Verified ratings on completion"}
                </Text>
              </View>

              {/* Rating Hero Block */}
              <View style={styles.ratingHero}>
                {/* Left: Score & Stars */}
                <View style={styles.scoreBlock}>
                  <View style={styles.scoreNumberRow}>
                    <Text style={styles.ratingBigNumber}>
                      {hasRating ? rating.toFixed(1) : "New"}
                    </Text>
                  </View>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Ionicons
                        key={star}
                        name={hasRating && star <= Math.round(rating) ? "star" : "star-outline"}
                        size={12}
                        color={hasRating && star <= Math.round(rating) ? "#F59E0B" : "#CAD5CF"}
                      />
                    ))}
                  </View>
                  <Text style={styles.reviewCountText}>
                    {totalReviews > 0
                      ? `${totalReviews} rating${totalReviews === 1 ? "" : "s"}`
                      : "No ratings yet"}
                  </Text>
                </View>

                {/* Vertical Divider */}
                <View style={styles.heroDivider} />

                {/* Right: Distribution Bars */}
                <View style={styles.distributionBlock}>
                  {distributionRows.map(({ star, pct }) => (
                    <View key={star} style={styles.distRow}>
                      <Text style={styles.distStarLabel}>{star}★</Text>
                      <View style={styles.distBarBg}>
                        <View
                          style={[
                            styles.distBarFill,
                            { width: `${pct}%`, backgroundColor: accentColor },
                          ]}
                        />
                      </View>
                      <Text style={styles.distPctText} numberOfLines={1}>{pct}%</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>

          {/* ── Pane 2: Feedback & Reviews ── */}
          <View style={[styles.slidePane, viewportWidth > 0 && { width: viewportWidth }]}>
            <View style={styles.card}>
              <View style={styles.cardTopRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle}>{feedbackTitle}</Text>
                  <Text style={styles.cardSubtitle}>{feedbackSubtitle}</Text>
                </View>
                <View style={styles.feedbackHeaderActions}>
                  {validReviews.length > 0 && (
                    <View style={styles.filterPillsRow}>
                      <Pressable
                        onPress={() => setFilterRating("all")}
                        style={[
                          styles.filterPill,
                          filterRating === "all" && [styles.filterPillActive, { backgroundColor: accentColor }],
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterPillText,
                            filterRating === "all" && styles.filterPillTextActive,
                          ]}
                        >
                          All ({validReviews.length})
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setFilterRating("5")}
                        style={[
                          styles.filterPill,
                          filterRating === "5" && [styles.filterPillActive, { backgroundColor: accentColor }],
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterPillText,
                            filterRating === "5" && styles.filterPillTextActive,
                          ]}
                        >
                          ★ 5.0 ({s5})
                        </Text>
                      </Pressable>
                    </View>
                  )}
                  {reviewsToDisplay.length > 2 && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isExpanded ? "Collapse feedback list" : "Expand feedback list"}
                      onPress={() => {
                        setIsExpanded((prev) => {
                          const next = !prev;
                          if (next) setVisibleCount(reviewsToDisplay.length);
                          return next;
                        });
                      }}
                      style={styles.expandIconBtn}
                    >
                      <Ionicons
                        name={isExpanded ? "contract-outline" : "expand-outline"}
                        size={15}
                        color={accentColor}
                      />
                    </Pressable>
                  )}
                </View>
              </View>

              {reviewsToDisplay.length === 0 ? (
                <View style={styles.emptyReviewsBlock}>
                  <View style={[styles.emptyReviewsIconCircle, { backgroundColor: `${accentColor}15` }]}>
                    <Ionicons name="chatbubbles-outline" size={26} color={accentColor} />
                  </View>
                  <Text style={styles.emptyReviewsTitle}>
                    {filterRating === "5" ? "No 5-Star Reviews Yet" : "No Reviews Yet"}
                  </Text>
                  <Text style={styles.emptyReviewsSub}>
                    {filterRating === "5"
                      ? "Switch to All to see other verified ratings and feedback."
                      : "Verified ratings and reviews will appear here once jobs are completed."}
                  </Text>
                </View>
              ) : (
                <ScrollView
                  nestedScrollEnabled={!isExpanded}
                  scrollEnabled={!isExpanded}
                  showsVerticalScrollIndicator={!isExpanded}
                  scrollEventThrottle={100}
                  onScroll={(e) => {
                    if (isExpanded || visibleCount >= reviewsToDisplay.length) return;
                    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
                    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 40) {
                      setVisibleCount((prev) => Math.min(prev + 5, reviewsToDisplay.length));
                    }
                  }}
                  style={!isExpanded ? styles.reviewsScroll : undefined}
                >
                  <View style={styles.reviewsList}>
                    {reviewsToDisplay.slice(0, isExpanded ? reviewsToDisplay.length : visibleCount).map((rev, index, arr) => {
                    const canOpenAuthor = Boolean(onPressAuthor || rev.authorId);
                    const handleAuthorPress = () => {
                      if (onPressAuthor) {
                        onPressAuthor(rev);
                      } else if (rev.authorId) {
                        const params: Record<string, string> = { id: rev.authorId };
                        if (rev.authorOrgId) {
                          params.orgId = rev.authorOrgId;
                        } else {
                          params.identity = "personal";
                        }
                        router.push({ pathname: "/profile/[id]", params } as never);
                      }
                    };
                    return (
                      <View
                        key={rev.id || index}
                        style={[
                          styles.reviewItem,
                          index < arr.length - 1 && styles.reviewDivider,
                        ]}
                      >
                        <View style={styles.reviewHeader}>
                          <Pressable
                            disabled={!canOpenAuthor}
                            onPress={handleAuthorPress}
                            style={styles.authorPressable}
                          >
                            <View style={[styles.customerAvatar, { backgroundColor: `${accentColor}16`, overflow: "hidden" }]}>
                              {rev.authorPhotoUrl ? (
                                <AppImage
                                  source={{ uri: rev.authorPhotoUrl }}
                                  style={styles.customerAvatarImg}
                                  accessibilityLabel={rev.authorName || "Reviewer"}
                                />
                              ) : (
                                <Text style={[styles.customerInitial, { color: accentColor }]}>
                                  {(rev.authorName || "U").charAt(0).toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <View style={styles.authorNameRow}>
                                <Text style={styles.customerName} numberOfLines={1}>
                                  {rev.authorName || "Verified Member"}
                                </Text>
                                {canOpenAuthor && (
                                  <Ionicons name="chevron-forward" size={12} color={colors.mutedLight} />
                                )}
                              </View>
                              {formatReviewDate(rev.createdAt) ? (
                                <Text style={styles.reviewDateText}>{formatReviewDate(rev.createdAt)}</Text>
                              ) : null}
                            </View>
                          </Pressable>
                          <View style={styles.starsPill}>
                            <Ionicons name="star" size={12} color="#F5B928" />
                            <Text style={styles.starsPillText}>{rev.stars?.toFixed(1) || "5.0"}</Text>
                          </View>
                        </View>

                        {rev.body?.trim() ? (
                          <View style={[styles.feedbackHighlightBox, { borderLeftColor: accentColor }]}>
                            <Text style={styles.feedbackHighlightText}>{rev.body.trim()}</Text>
                          </View>
                        ) : null}

                        <View style={styles.reviewWorkPill}>
                          <Ionicons
                            name={role === "service" ? "construct-outline" : "briefcase-outline"}
                            size={10}
                            color={colors.muted}
                          />
                          <Text style={styles.reviewWorkText} numberOfLines={1}>
                            {rev.jobTitle || (role === "service" ? "Service" : "Completed Job")}
                          </Text>
                        </View>
                      </View>
                    );
                  })}

                  {!isExpanded && reviewsToDisplay.length > visibleCount ? (
                    <Text style={styles.scrollHintText}>Scroll for more reviews</Text>
                  ) : null}
                  </View>
                </ScrollView>
              )}
            </View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  segmentContainer: {
    flexDirection: "row",
    backgroundColor: "#F3F6F4",
    borderRadius: 13,
    padding: 3,
    borderWidth: 1,
    borderColor: "#E2EAE5",
    position: "relative",
  },
  slidingPill: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "transparent",
    zIndex: 2,
  },
  segmentText: {
    fontSize: 11.5,
    fontWeight: "700",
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
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E6ECE8",
    shadowColor: "#0D2318",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  reputationTopBlock: {
    marginBottom: 10,
    gap: 3,
  },
  reputationHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.ink,
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    fontSize: 11,
    color: colors.mutedLight,
    fontWeight: "500",
  },
  trustShield: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  trustShieldText: {
    fontSize: 10,
    fontWeight: "800",
  },
  ratingHero: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAFBF9",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EEF3EF",
    gap: 12,
  },
  scoreBlock: {
    alignItems: "center",
    justifyContent: "center",
    minWidth: 84,
    paddingRight: 4,
  },
  scoreNumberRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 2,
  },
  ratingBigNumber: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -0.5,
  },
  heroDivider: {
    width: 1,
    alignSelf: "stretch",
    marginVertical: 4,
    backgroundColor: "#E2EAE5",
  },
  starsRow: {
    flexDirection: "row",
    gap: 2,
    marginVertical: 3,
  },
  reviewCountText: {
    fontSize: 10,
    color: colors.muted,
    fontWeight: "600",
  },
  distributionBlock: {
    flex: 1,
    gap: 4,
  },
  distRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  distStarLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.ink,
    width: 22,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  distBarBg: {
    flex: 1,
    height: 5,
    backgroundColor: "#E8ECE9",
    borderRadius: 3,
    overflow: "hidden",
  },
  distBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  distPctText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.muted,
    width: 34,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  filterPillsRow: {
    flexDirection: "row",
    gap: 5,
  },
  filterPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: "#F1F5F2",
  },
  filterPillActive: {
    backgroundColor: "#075B43",
  },
  filterPillText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.muted,
  },
  filterPillTextActive: {
    color: "#FFFFFF",
  },
  reviewsList: {
    gap: 6,
  },
  reviewsScroll: { maxHeight: 220 },
  reviewItem: {
    paddingVertical: 4,
  },
  reviewDivider: {
    borderBottomWidth: 1,
    borderBottomColor: "#F0F4F1",
    paddingBottom: 8,
  },
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 3,
  },
  customerAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  customerInitial: {
    fontSize: 11,
    fontWeight: "800",
  },
  customerName: {
    fontSize: 11.5,
    fontWeight: "800",
    color: colors.ink,
  },
  starsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "#FEF7E7",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
  },
  starsPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#B45309",
  },
  reviewDateText: {
    fontSize: 9.5,
    color: colors.mutedLight,
  },
  emptyReviewsBlock: {
    alignItems: "center",
    paddingVertical: 18,
    paddingHorizontal: 12,
    gap: 6,
  },
  emptyReviewsIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  emptyReviewsTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.ink,
  },
  emptyReviewsSub: {
    fontSize: 11,
    color: colors.mutedLight,
    textAlign: "center",
    lineHeight: 15,
    maxWidth: 240,
  },
  authorPressable: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  feedbackHighlightBox: {
    backgroundColor: "#F8FBF9",
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 8,
  },
  feedbackHighlightText: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "500",
    color: colors.ink,
  },
  reviewWorkPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F3F6F4",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 6,
  },
  reviewWorkText: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.muted,
    flexShrink: 1,
  },
  feedbackHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  customerAvatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 999,
  },
  expandIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#F1F5F2",
    alignItems: "center",
    justifyContent: "center",
  },
  scrollHintText: {
    fontSize: 11,
    color: colors.mutedLight,
    textAlign: "center",
    paddingVertical: 6,
    fontWeight: "600",
  },
});
