import { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors } from "../../../components/ui";
import { Skeleton, ProviderProfileViewSkeleton } from "../../../components/SkeletonLoader";
import { ServiceGrowthSheet } from "./ServiceGrowthSheet";
import { RoleReputationSection } from "./RoleReputationSection";
import type { ProviderRoleData } from "../types";

export function ProviderProfileView({
  data,
  isOwner = true,
  overviewLoading = false,
  contentLoading = false,
}: {
  data: ProviderRoleData;
  isOwner?: boolean;
  overviewLoading?: boolean;
  contentLoading?: boolean;
}) {
  const [growthOpen, setGrowthOpen] = useState(false);
  const totalRev = data.totalReviews ?? data.reviews.length;

  if (overviewLoading && contentLoading) {
    return <ProviderProfileViewSkeleton />;
  }

  return (
    <View style={styles.container}>
      {/* ── 1. Hiring Overview ───────────────── */}
      <View style={styles.overviewCard}>
        <View style={styles.overviewHeader}>
          <View style={styles.overviewTitleRow}>
            <View style={styles.headerIconCircle}>
              <Ionicons name="briefcase-outline" size={13} color="#075B43" />
            </View>
            <Text style={styles.overviewTitle}>Hiring Overview</Text>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <View style={styles.statBox}>
            <View style={styles.statIconCircle}>
              <Ionicons name="document-text" size={13} color="#087653" />
            </View>
            {overviewLoading ? <Skeleton width={28} height={20} borderRadius={6} /> : <Text style={styles.statNumber}>{data.jobsPosted ?? 0}</Text>}
            <Text style={styles.statLabel} numberOfLines={1}>Posted</Text>
          </View>

          <View style={styles.statBox}>
            <View style={styles.statIconCircle}>
              <Ionicons name="pulse" size={13} color="#087653" />
            </View>
            {overviewLoading ? <Skeleton width={28} height={20} borderRadius={6} /> : <Text style={styles.statNumber}>{data.active ?? 0}</Text>}
            <Text style={styles.statLabel} numberOfLines={1}>Active</Text>
          </View>

          <View style={styles.statBox}>
            <View style={styles.statIconCircle}>
              <Ionicons name="person" size={13} color="#087653" />
            </View>
            {overviewLoading ? <Skeleton width={28} height={20} borderRadius={6} /> : <Text style={styles.statNumber}>{data.hired ?? 0}</Text>}
            <Text style={styles.statLabel} numberOfLines={1}>Hired</Text>
          </View>

          <View style={styles.statBox}>
            <View style={styles.statIconCircle}>
              <Ionicons name="checkmark-done" size={13} color="#087653" />
            </View>
            {overviewLoading ? <Skeleton width={28} height={20} borderRadius={6} /> : <Text style={styles.statNumber}>{data.completed ?? 0}</Text>}
            <Text style={styles.statLabel} numberOfLines={1}>Done</Text>
          </View>
        </View>
      </View>

      {/* ── Profile Growth Sheet ── */}
      {isOwner && growthOpen && (
        <ServiceGrowthSheet
          services={[]}
          onClose={() => setGrowthOpen(false)}
        />
      )}

      {/* ── 2. Unified Rating & Feedback (Matching Service Profile Design) ── */}
      <RoleReputationSection
        role="provider"
        rating={data.rating}
        totalReviews={totalRev}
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
        reputationTitle="Hiring Reputation"
        verifiedBadgeText="Verified Employer"
        feedbackTitle="Worker Feedback"
        feedbackSubtitle="Direct feedback from hired workers"
        accentColor="#075B43"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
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
    flexShrink: 1,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 6,
  },
  statBox: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E6ECE8",
    gap: 2,
  },
  statIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#E7F3EC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 1,
  },
  statNumber: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "900",
    color: colors.ink,
    letterSpacing: -0.3,
  },
  statLabel: {
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: "700",
    color: "#475569",
    textAlign: "center",
  },
});
