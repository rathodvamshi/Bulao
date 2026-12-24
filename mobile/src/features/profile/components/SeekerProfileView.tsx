import { View, Text, StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors } from "../../../components/ui";
import { SeekerProfileViewSkeleton } from "../../../components/SkeletonLoader";
import { RoleReputationSection } from "./RoleReputationSection";
import type { CommonProfileData, SeekerRoleData } from "../types";

export function SeekerProfileView({
  data,
  profile,
  isOwner = true,
  loading = false,
}: {
  data: SeekerRoleData;
  profile?: CommonProfileData;
  isOwner?: boolean;
  loading?: boolean;
}) {
  if (loading) {
    return <SeekerProfileViewSkeleton />;
  }

  return (
    <View style={styles.container}>
      {/* ── 1. Compact Work Overview (Clean Minimal Layout) ── */}
      <View style={styles.overviewCard}>
        <View style={styles.overviewHeader}>
          <View style={styles.overviewTitleRow}>
            <View style={styles.headerIconCircle}>
              <Ionicons name="briefcase-outline" size={13} color="#075B43" />
            </View>
            <Text style={styles.overviewTitle} numberOfLines={1}>Work Overview</Text>
          </View>
          {profile?.phoneVerified ? (
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark-circle" size={11} color="#075B43" />
              <Text style={styles.verifiedBadgeText}>Verified</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.statsGrid}>
          {/* Tile 1: Completed Jobs */}
          <View style={styles.statBox}>
            <View style={[styles.statIconCircle, { backgroundColor: "#E8F5EE" }]}>
              <Ionicons name="checkmark-done" size={14} color="#075B43" />
            </View>
            <View style={styles.statContent}>
              <Text style={styles.statNumber}>{data.completed}</Text>
              <Text style={styles.statLabel} numberOfLines={1}>Completed Jobs</Text>
            </View>
          </View>

          {/* Tile 2: Employer Reviews */}
          <View style={styles.statBox}>
            <View style={[styles.statIconCircle, { backgroundColor: "#FEF7E7" }]}>
              <Ionicons name="star" size={13} color="#D97706" />
            </View>
            <View style={styles.statContent}>
              <Text style={styles.statNumber}>{data.totalReviews}</Text>
              <Text style={styles.statLabel} numberOfLines={1}>Reviews</Text>
            </View>
          </View>
        </View>
      </View>

      {/* ── 2. Unified Rating & Feedback (Matching Service Profile Design) ── */}
      <RoleReputationSection
        role="seeker"
        rating={data.rating}
        totalReviews={data.totalReviews}
        starDistribution={data.starDistribution}
        reviews={data.reviews.map((r) => ({
          id: r.id,
          stars: r.stars,
          body: r.body,
          authorName: r.author,
          authorId: r.authorId,
          authorPhotoUrl: r.authorPhotoUrl,
          authorOrgId: r.authorOrgId,
          authorIdentity: r.authorIdentity,
          createdAt: typeof r.createdAt === "number" ? r.createdAt : undefined,
          jobTitle: r.jobTitle,
        }))}
        reputationTitle="Worker Reputation"
        verifiedBadgeText={profile?.phoneVerified ? "Verified Worker" : "Worker"}
        feedbackTitle="Employer Feedback"
        feedbackSubtitle="Direct feedback from your completed jobs"
        accentColor="#075B43"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  overviewCard: {
    width: "100%",
    backgroundColor: "#FBFDFB",
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E7EFEA",
  },
  overviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  overviewTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerIconCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#E8F5EE",
    alignItems: "center",
    justifyContent: "center",
  },
  overviewTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
    color: "#0B3524",
    letterSpacing: -0.2,
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#E9F8EF",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  verifiedBadgeText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#075B43",
  },
  statsGrid: {
    flexDirection: "row",
    gap: 8,
  },
  statBox: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#E6ECE8",
    gap: 8,
  },
  statIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  statContent: {
    flex: 1,
    minWidth: 0,
  },
  statNumber: {
    fontSize: 16,
    lineHeight: 19,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -0.3,
  },
  statLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
    color: "#475569",
    marginTop: 1,
  },
  skeletonSection: { gap: 8 },
});
