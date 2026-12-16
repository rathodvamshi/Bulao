import { View, ScrollView, StyleSheet, Animated, Easing } from "react-native";
import { useEffect, useRef } from "react";
import { colors } from "./ui";

// ─── Base Skeleton Component ──────────────────────────────────────────────────
export function Skeleton({
  width = "100%",
  height = 20,
  borderRadius = 8,
  style,
}: {
  width?: string | number;
  height?: number;
  borderRadius?: number;
  style?: any;
}) {
  const shimmerAnimation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnimation, {
          toValue: 1,
          duration: 1200,
          easing: Easing.ease,
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnimation, {
          toValue: 0,
          duration: 1200,
          easing: Easing.ease,
          useNativeDriver: true,
        }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [shimmerAnimation]);

  const opacity = shimmerAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 0.7],
  });

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.line,
          opacity,
        },
        style,
      ]}
    />
  );
}

// ─── Skeleton Circle (for avatars, icons) ─────────────────────────────────────
export function SkeletonCircle({ size = 40 }: { size?: number }) {
  return <Skeleton width={size} height={size} borderRadius={size / 2} />;
}

// ─── Provider Stats Skeleton ──────────────────────────────────────────────────
export function YourHiringsSkeleton() {
  return (
    <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
      {/* Section Header */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 16,
        }}
      >
        <Skeleton width={130} height={24} borderRadius={6} />
        <Skeleton width={80} height={20} borderRadius={6} />
      </View>

      {/* Stats Cards */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        {[1, 2, 3, 4, 5].map((index) => (
          <View
            key={index}
            style={{
              backgroundColor: colors.white,
              borderRadius: 14,
              paddingTop: 12,
              paddingHorizontal: 12,
              paddingBottom: 8,
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              minHeight: 85,
              gap: 8,
            }}
          >
            <Skeleton width={32} height={28} borderRadius={6} />
            <Skeleton width="70%" height={12} borderRadius={4} />
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Recent Jobs Skeleton ─────────────────────────────────────────────────────
export function RecentJobsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={{ paddingHorizontal: 16, marginTop: 32 }}>
      {/* Section Header */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 16,
        }}
      >
        <Skeleton width={130} height={24} borderRadius={6} />
        <Skeleton width={80} height={20} borderRadius={6} />
      </View>

      {/* Job Cards */}
      <View style={{ gap: 12 }}>
        {Array.from({ length: count }).map((_, index) => (
          <View
            key={index}
            style={{
              backgroundColor: colors.white,
              borderRadius: 18,
              padding: 14,
              flexDirection: "row",
              gap: 14,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.05,
              shadowRadius: 8,
              elevation: 2,
            }}
          >
            {/* Icon Placeholder */}
            <SkeletonCircle size={70} />

            {/* Content */}
            <View style={{ flex: 1, justifyContent: "space-between", gap: 8 }}>
              {/* Title */}
              <Skeleton width="80%" height={18} borderRadius={4} />

              {/* Location */}
              <Skeleton width="60%" height={14} borderRadius={4} />

              {/* Tags Row */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Skeleton width={80} height={24} borderRadius={12} />
                <Skeleton width={60} height={24} borderRadius={12} />
              </View>
            </View>

            {/* Arrow Placeholder */}
            <View style={{ justifyContent: "center" }}>
              <SkeletonCircle size={20} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Job List Item Skeleton (reusable) ────────────────────────────────────────
export function JobCardSkeleton() {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderRadius: 18,
        padding: 14,
        flexDirection: "row",
        gap: 14,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
      }}
    >
      <SkeletonCircle size={70} />
      <View style={{ flex: 1, justifyContent: "space-between", gap: 8 }}>
        <Skeleton width="80%" height={18} borderRadius={4} />
        <Skeleton width="60%" height={14} borderRadius={4} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Skeleton width={80} height={24} borderRadius={12} />
          <Skeleton width={60} height={24} borderRadius={12} />
        </View>
      </View>
      <SkeletonCircle size={20} />
    </View>
  );
}

// ─── Profile Header Skeleton ──────────────────────────────────────────────────
export function ProfileHeaderSkeleton() {
  return (
    <View style={{ alignItems: "center", gap: 16, paddingVertical: 24 }}>
      <SkeletonCircle size={100} />
      <View style={{ alignItems: "center", gap: 8 }}>
        <Skeleton width={150} height={24} borderRadius={6} />
        <Skeleton width={200} height={16} borderRadius={4} />
      </View>
    </View>
  );
}

// ─── List Item Skeleton (generic) ─────────────────────────────────────────────
export function ListItemSkeleton() {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 16,
        backgroundColor: colors.white,
        borderRadius: 12,
      }}
    >
      <SkeletonCircle size={48} />
      <View style={{ flex: 1, gap: 8 }}>
        <Skeleton width="70%" height={18} borderRadius={4} />
        <Skeleton width="50%" height={14} borderRadius={4} />
      </View>
      <SkeletonCircle size={20} />
    </View>
  );
}

// ─── Form Field Skeleton ──────────────────────────────────────────────────────
export function FormFieldSkeleton() {
  return (
    <View style={{ gap: 8 }}>
      <Skeleton width={100} height={16} borderRadius={4} />
      <Skeleton width="100%" height={54} borderRadius={14} />
    </View>
  );
}

// ─── Card Content Skeleton ────────────────────────────────────────────────────
export function CardSkeleton({
  lines = 3,
  showHeader = false,
}: {
  lines?: number;
  showHeader?: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.line,
        borderRadius: 22,
        padding: 22,
        gap: 12,
      }}
    >
      {showHeader && <Skeleton width="60%" height={20} borderRadius={6} />}
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          width={i === lines - 1 ? "80%" : "100%"}
          height={16}
          borderRadius={4}
        />
      ))}
    </View>
  );
}

// ─── Search Bar Skeleton ──────────────────────────────────────────────────────
export function SearchBarSkeleton() {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 16,
      }}
    >
      <Skeleton width="100%" height={54} borderRadius={27} />
    </View>
  );
}

// ─── Grid Item Skeleton (for categories, services) ────────────────────────────
export function GridItemSkeleton() {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderRadius: 16,
        padding: 16,
        gap: 12,
        alignItems: "center",
        flex: 1,
        minWidth: 100,
      }}
    >
      <SkeletonCircle size={56} />
      <Skeleton width="80%" height={16} borderRadius={4} />
      <Skeleton width="60%" height={12} borderRadius={4} />
    </View>
  );
}

// ─── Hero Section Skeleton ────────────────────────────────────────────────────
export function HeroSkeleton() {
  return (
    <View style={{ width: "100%", marginTop: 0 }}>
      <Skeleton
        width="100%"
        height={200}
        borderRadius={16}
        style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
      />
    </View>
  );
}

// ─── Full Screen Skeleton (for entire loading states) ────────────────────────
export function FullScreenSkeleton() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, padding: 16 }}>
      <View style={{ gap: 24 }}>
        <Skeleton width="60%" height={32} borderRadius={8} />
        <CardSkeleton lines={4} />
        <CardSkeleton lines={3} />
        <View style={{ gap: 12 }}>
          <ListItemSkeleton />
          <ListItemSkeleton />
          <ListItemSkeleton />
        </View>
      </View>
    </View>
  );
}

// ─── Activity / Provider Jobs Listing Skeleton ──────────────────────────────
export function ActivityJobSkeleton() {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderRadius: 20,
        padding: 16,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: "#E5E7EB",
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
        gap: 14,
      }}
    >
      {/* Top Header Row */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
          <Skeleton width={44} height={44} borderRadius={12} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Skeleton width="55%" height={16} borderRadius={6} />
              <Skeleton width={64} height={20} borderRadius={10} />
            </View>
            <Skeleton width="40%" height={12} borderRadius={4} />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Skeleton width={56} height={26} borderRadius={13} />
          <Skeleton width={26} height={26} borderRadius={13} />
        </View>
      </View>

      {/* Grid Specs Row */}
      <View
        style={{
          flexDirection: "row",
          backgroundColor: "#F9FAFB",
          borderRadius: 12,
          padding: 12,
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 6 }}>
          <Skeleton width={50} height={10} borderRadius={3} />
          <Skeleton width={80} height={16} borderRadius={4} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Skeleton width={70} height={10} borderRadius={3} />
          <Skeleton width={90} height={16} borderRadius={4} />
        </View>
      </View>

      {/* Footer Action Bar */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
        <Skeleton width={110} height={28} borderRadius={14} />
        <Skeleton width={90} height={32} borderRadius={8} />
      </View>
    </View>
  );
}

// ─── Job Detail Screen Skeleton ─────────────────────────────────────────────
export function JobDetailSkeleton({ bottomInset = 0 }: { bottomInset?: number }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#F8FAFC" }}>
      <View style={{ minHeight: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#03402D" }}>
        <Skeleton width={34} height={34} borderRadius={17} style={{ backgroundColor: "rgba(255,255,255,0.18)" }} />
        <Skeleton width={88} height={15} borderRadius={6} style={{ backgroundColor: "rgba(255,255,255,0.28)" }} />
        <Skeleton width={34} height={34} borderRadius={17} style={{ backgroundColor: "rgba(255,255,255,0.18)" }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 28, gap: 12 }}>
        {/* 1. Hero Card Skeleton (with integrated dark forest green Pay Strip) */}
        <View style={{ backgroundColor: colors.white, borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: "#E2E8F0" }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Skeleton width={104} height={12} borderRadius={4} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Skeleton width={40} height={11} borderRadius={4} />
              <Skeleton width={56} height={22} borderRadius={11} />
            </View>
          </View>
          <View style={{ gap: 6, marginTop: 2 }}>
            <Skeleton width="86%" height={20} borderRadius={6} />
            <Skeleton width="58%" height={20} borderRadius={6} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Skeleton width={126} height={26} borderRadius={8} />
            <Skeleton width={92} height={26} borderRadius={8} />
            <Skeleton width={78} height={26} borderRadius={8} />
          </View>
          <View style={{ backgroundColor: "#084B36", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 2 }}>
            <View style={{ gap: 5 }}>
              <Skeleton width={34} height={9} borderRadius={3} style={{ backgroundColor: "rgba(255,255,255,0.25)" }} />
              <Skeleton width={132} height={22} borderRadius={6} style={{ backgroundColor: "rgba(255,255,255,0.32)" }} />
            </View>
            <Skeleton width={118} height={28} borderRadius={10} style={{ backgroundColor: "rgba(255,255,255,0.18)" }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#F1F5F9" }}>
            <Skeleton width={42} height={42} borderRadius={21} />
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton width="46%" height={13} borderRadius={5} />
              <Skeleton width="34%" height={11} borderRadius={4} />
            </View>
          </View>
        </View>

        {/* 2. Requirements & Scope Card Skeleton */}
        <View style={{ backgroundColor: colors.white, borderRadius: 20, padding: 16, gap: 12, borderWidth: 1, borderColor: "#E2E8F0" }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Skeleton width={144} height={11} borderRadius={4} />
            <Skeleton width={68} height={22} borderRadius={10} />
          </View>
          <View style={{ backgroundColor: "#F8FBF9", borderRadius: 13, borderWidth: 1, borderColor: "#E1ECE4", overflow: "hidden" }}>
            <View style={{ paddingHorizontal: 11, paddingVertical: 9, backgroundColor: "#EFF7F1", borderBottomWidth: 1, borderBottomColor: "#DCECE2" }}>
              <Skeleton width={92} height={13} borderRadius={4} />
            </View>
            <View style={{ flexDirection: "row" }}>
              <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 6 }}>
                <Skeleton width={42} height={9} borderRadius={3} />
                <Skeleton width={74} height={22} borderRadius={7} />
              </View>
              <View style={{ width: 1, backgroundColor: "#E4EFE7" }} />
              <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 6 }}>
                <Skeleton width={82} height={9} borderRadius={3} />
                <Skeleton width={64} height={22} borderRadius={7} />
              </View>
            </View>
            <View style={{ height: 1, backgroundColor: "#E4EFE7" }} />
            <View style={{ paddingHorizontal: 11, paddingVertical: 9, gap: 6 }}>
              <Skeleton width={104} height={9} borderRadius={3} />
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Skeleton width={82} height={24} borderRadius={8} />
                <Skeleton width={74} height={24} borderRadius={8} />
              </View>
            </View>
          </View>
        </View>

        {/* 3. Job Overview Card Skeleton */}
        <View style={{ backgroundColor: colors.white, borderRadius: 20, padding: 16, gap: 12, borderWidth: 1, borderColor: "#E2E8F0" }}>
          <Skeleton width={92} height={11} borderRadius={4} />
          <View style={{ gap: 6 }}>
            <Skeleton width={74} height={13} borderRadius={4} />
            <View style={{ backgroundColor: "#F8FBF9", borderRadius: 13, borderWidth: 1, borderColor: "#E1ECE4", overflow: "hidden" }}>
              <View style={{ flexDirection: "row" }}>
                <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
                  <Skeleton width={40} height={9} borderRadius={3} />
                  <Skeleton width="72%" height={14} borderRadius={4} />
                </View>
                <View style={{ width: 1, backgroundColor: "#E4EFE7" }} />
                <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
                  <Skeleton width={44} height={9} borderRadius={3} />
                  <Skeleton width="78%" height={14} borderRadius={4} />
                </View>
              </View>
              <View style={{ height: 1, backgroundColor: "#E4EFE7" }} />
              <View style={{ paddingHorizontal: 11, paddingVertical: 9, gap: 6 }}>
                <Skeleton width={78} height={9} borderRadius={3} />
                <View style={{ flexDirection: "row", gap: 4 }}>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <View key={d} style={{ flex: 1 }}>
                      <Skeleton width="100%" height={26} borderRadius={7} />
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>
          <View style={{ backgroundColor: "#F8FBF9", borderRadius: 13, borderWidth: 1, borderColor: "#E1ECE4", paddingHorizontal: 12, paddingVertical: 10, gap: 7 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Skeleton width={72} height={13} borderRadius={4} />
              <Skeleton width={92} height={13} borderRadius={4} />
            </View>
            <Skeleton width="100%" height={5} borderRadius={3} />
            <Skeleton width={98} height={11} borderRadius={4} />
          </View>
          <View style={{ backgroundColor: "#F8FBF9", borderRadius: 13, borderWidth: 1, borderColor: "#E1ECE4", flexDirection: "row" }}>
            <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
              <Skeleton width={68} height={9} borderRadius={3} />
              <Skeleton width="70%" height={14} borderRadius={4} />
            </View>
            <View style={{ width: 1, backgroundColor: "#E4EFE7" }} />
            <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
              <Skeleton width={68} height={9} borderRadius={3} />
              <Skeleton width="72%" height={14} borderRadius={4} />
            </View>
          </View>
        </View>

        {/* 4. Location Card Skeleton */}
        <View style={{ backgroundColor: colors.white, borderRadius: 20, padding: 16, gap: 12, borderWidth: 1, borderColor: "#E2E8F0" }}>
          <Skeleton width={64} height={11} borderRadius={4} />
          <Skeleton width="100%" height={164} borderRadius={15} />
          <View style={{ backgroundColor: "#F8FBF9", borderRadius: 13, borderWidth: 1, borderColor: "#E1ECE4", overflow: "hidden" }}>
            <View style={{ flexDirection: "row" }}>
              <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
                <Skeleton width={36} height={9} borderRadius={3} />
                <Skeleton width="75%" height={14} borderRadius={4} />
              </View>
              <View style={{ width: 1, backgroundColor: "#E4EFE7" }} />
              <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
                <Skeleton width={54} height={9} borderRadius={3} />
                <Skeleton width="68%" height={14} borderRadius={4} />
              </View>
            </View>
            <View style={{ height: 1, backgroundColor: "#E4EFE7" }} />
            <View style={{ paddingHorizontal: 11, paddingVertical: 10 }}>
              <Skeleton width="88%" height={12} borderRadius={4} />
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: Math.max(bottomInset, 16), backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E2E8F0" }}>
        <Skeleton width="100%" height={48} borderRadius={12} />
      </View>
    </View>
  );
}

// ─── Provider Profile Screen Skeleton ───────────────────────────────────────
export function ProfileScreenSkeleton() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, paddingHorizontal: 16 }}>
      {/* Identity Card Placeholder */}
      <View
        style={{
          backgroundColor: colors.white,
          borderRadius: 20,
          padding: 20,
          marginTop: 16,
          alignItems: "center",
          gap: 12,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
          elevation: 2,
        }}
      >
        <SkeletonCircle size={84} />
        <Skeleton width={160} height={22} borderRadius={6} />
        <Skeleton width={120} height={14} borderRadius={4} />
        <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
          <Skeleton width={100} height={24} borderRadius={12} />
          <Skeleton width={90} height={24} borderRadius={12} />
        </View>
      </View>

      {/* Stats Quad Placeholder */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          marginTop: 16,
          gap: 8,
        }}
      >
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              backgroundColor: colors.white,
              borderRadius: 14,
              padding: 12,
              alignItems: "center",
              gap: 6,
              borderWidth: 1,
              borderColor: "#E5E7EB",
            }}
          >
            <Skeleton width={28} height={22} borderRadius={6} />
            <Skeleton width="80%" height={10} borderRadius={3} />
          </View>
        ))}
      </View>

      {/* Trust & Badges Card Placeholder */}
      <View
        style={{
          backgroundColor: colors.white,
          borderRadius: 18,
          padding: 16,
          marginTop: 16,
          gap: 12,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
          elevation: 2,
        }}
      >
        <Skeleton width={140} height={18} borderRadius={4} />
        <Skeleton width="100%" height={56} borderRadius={12} />
        <Skeleton width="100%" height={56} borderRadius={12} />
      </View>
    </View>
  );
}

// ─── Service Identity Card Skeleton ─────────────────────────────────────────
export function ServiceIdentityCardSkeleton() {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderRadius: 20,
        padding: 16,
        borderWidth: 1,
        borderColor: "#E6ECE8",
        shadowColor: "#0D2318",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 6,
        elevation: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
      }}
    >
      <SkeletonCircle size={64} />
      <View style={{ flex: 1, gap: 8 }}>
        <Skeleton width="60%" height={18} borderRadius={6} />
        <Skeleton width="40%" height={14} borderRadius={4} />
        <View style={{ flexDirection: "row", gap: 6, marginTop: 2 }}>
          <Skeleton width={80} height={20} borderRadius={10} />
          <Skeleton width={95} height={20} borderRadius={10} />
        </View>
      </View>
    </View>
  );
}

// ─── Service Collection Skeleton ─────────────────────────────────────────────
export function ServiceCollectionSkeleton() {
  return (
    <View style={{ gap: 16 }}>
      {/* Header Row */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Skeleton width={130} height={22} borderRadius={6} />
            <Skeleton width={26} height={20} borderRadius={10} />
          </View>
          <Skeleton width={180} height={13} borderRadius={4} />
        </View>
        <Skeleton width={105} height={34} borderRadius={17} />
      </View>

      {/* Filter Pills */}
      <View
        style={{
          flexDirection: "row",
          backgroundColor: "#FAFBF9",
          padding: 4,
          borderRadius: 14,
          gap: 6,
          borderWidth: 1,
          borderColor: "#EEF3EF",
        }}
      >
        <Skeleton width="31%" height={32} borderRadius={10} />
        <Skeleton width="31%" height={32} borderRadius={10} />
        <Skeleton width="31%" height={32} borderRadius={10} />
      </View>

      {/* Service Cards (2 cards) */}
      {[1, 2].map((i) => (
        <View
          key={i}
          style={{
            backgroundColor: colors.white,
            borderRadius: 18,
            padding: 14,
            borderWidth: 1,
            borderColor: "#E6ECE8",
            gap: 12,
            shadowColor: "#0D2318",
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.04,
            shadowRadius: 6,
            elevation: 1,
          }}
        >
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Skeleton width={74} height={74} borderRadius={14} />
            <View style={{ flex: 1, gap: 6, justifyContent: "center" }}>
              <Skeleton width="80%" height={18} borderRadius={5} />
              <Skeleton width="50%" height={13} borderRadius={4} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Skeleton width={48} height={14} borderRadius={4} />
                <Skeleton width={80} height={12} borderRadius={4} />
              </View>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 2 }}>
                <Skeleton width={70} height={18} borderRadius={9} />
                <Skeleton width={60} height={18} borderRadius={9} />
              </View>
            </View>
          </View>

          {/* Meta Row */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              paddingTop: 8,
              borderTopWidth: 1,
              borderTopColor: "#F3F4F6",
            }}
          >
            <Skeleton width="45%" height={14} borderRadius={4} />
            <Skeleton width="45%" height={14} borderRadius={4} />
          </View>

          {/* Action Buttons Row */}
          <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
            <Skeleton width="31%" height={36} borderRadius={10} />
            <Skeleton width="31%" height={36} borderRadius={10} />
            <Skeleton width="31%" height={36} borderRadius={10} />
          </View>
        </View>
      ))}

      {/* Growth Card Banner Skeleton */}
      <View
        style={{
          backgroundColor: "#034E3B",
          borderRadius: 18,
          padding: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          opacity: 0.85,
        }}
      >
        <SkeletonCircle size={44} />
        <View style={{ flex: 1, gap: 6 }}>
          <Skeleton width="60%" height={16} borderRadius={4} />
          <Skeleton width="90%" height={12} borderRadius={4} />
        </View>
      </View>
    </View>
  );
}

// ─── Shared Compact Role Reputation Skeleton ──────────────────────────────
export function RoleReputationSkeleton({ role = "provider" }: { role?: "provider" | "seeker" | "service" }) {
  return (
    <View style={{ gap: 8 }}>
      {/* 1. Segmented Control Skeleton (Rating / Feedback) */}
      <View
        style={{
          flexDirection: "row",
          backgroundColor: "#F3F6F4",
          borderRadius: 13,
          padding: 3,
          borderWidth: 1,
          borderColor: "#E2EAE5",
          gap: 4,
        }}
      >
        <Skeleton width="48%" height={30} borderRadius={10} />
        <Skeleton width="48%" height={30} borderRadius={10} />
      </View>

      {/* 2. Compact Reputation Card Skeleton */}
      <View
        style={{
          backgroundColor: colors.white,
          borderRadius: 14,
          padding: 10,
          borderWidth: 1,
          borderColor: "#E6ECE8",
          gap: 8,
        }}
      >
        {/* Top header row */}
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Skeleton width={110} height={15} borderRadius={4} />
            <Skeleton width={68} height={16} borderRadius={6} />
          </View>
          <Skeleton width={90} height={12} borderRadius={4} />
        </View>

        {/* Rating Hero Block */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: "#FAFBF9",
            paddingVertical: 8,
            paddingHorizontal: 10,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: "#EEF3EF",
            gap: 8,
          }}
        >
          {/* Left score block */}
          <View style={{ alignItems: "center", minWidth: 64, gap: 4 }}>
            <Skeleton width={42} height={24} borderRadius={5} />
            <Skeleton width={55} height={11} borderRadius={3} />
            <Skeleton width={60} height={9} borderRadius={3} />
          </View>

          {/* Vertical Divider */}
          <View style={{ width: 1, height: 38, backgroundColor: "#E2EAE5", marginHorizontal: 2 }} />

          {/* Right distribution bars */}
          <View style={{ flex: 1, gap: 5 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Skeleton width={16} height={9} borderRadius={2} />
              <Skeleton width="75%" height={4} borderRadius={2} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Skeleton width={16} height={9} borderRadius={2} />
              <Skeleton width="50%" height={4} borderRadius={2} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Skeleton width={16} height={9} borderRadius={2} />
              <Skeleton width="30%" height={4} borderRadius={2} />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

// ─── Seeker (Worker) Profile View Skeleton ──────────────────────────────────
export function SeekerProfileViewSkeleton() {
  return (
    <View style={{ gap: 10 }}>
      {/* 1. Compact Work Overview Card Skeleton */}
      <View
        style={{
          backgroundColor: "#FBFDFB",
          borderRadius: 14,
          padding: 10,
          borderWidth: 1,
          borderColor: "#E7EFEA",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Skeleton width={20} height={20} borderRadius={10} />
            <Skeleton width={95} height={14} borderRadius={4} />
          </View>
          <Skeleton width={54} height={16} borderRadius={6} />
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: colors.white,
              borderRadius: 10,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderWidth: 1,
              borderColor: "#E6ECE8",
              gap: 8,
            }}
          >
            <Skeleton width={26} height={26} borderRadius={13} />
            <View style={{ flex: 1, gap: 4 }}>
              <Skeleton width={32} height={15} borderRadius={4} />
              <Skeleton width={70} height={10} borderRadius={3} />
            </View>
          </View>

          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: colors.white,
              borderRadius: 10,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderWidth: 1,
              borderColor: "#E6ECE8",
              gap: 8,
            }}
          >
            <Skeleton width={26} height={26} borderRadius={13} />
            <View style={{ flex: 1, gap: 4 }}>
              <Skeleton width={32} height={15} borderRadius={4} />
              <Skeleton width={55} height={10} borderRadius={3} />
            </View>
          </View>
        </View>
      </View>

      {/* 2. Role Reputation Skeleton */}
      <RoleReputationSkeleton role="seeker" />
    </View>
  );
}

// ─── Provider (Hirer) Profile View Skeleton ─────────────────────────────────
export function ProviderProfileViewSkeleton() {
  return (
    <View style={{ gap: 10 }}>
      {/* 1. Hiring Overview Skeleton */}
      <View
        style={{
          backgroundColor: "#FBFDFB",
          borderRadius: 14,
          padding: 10,
          borderWidth: 1,
          borderColor: "#E7EFEA",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Skeleton width={20} height={20} borderRadius={10} />
          <Skeleton width={100} height={14} borderRadius={4} />
        </View>

        <View style={{ flexDirection: "row", gap: 6 }}>
          {[1, 2, 3, 4].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                backgroundColor: colors.white,
                borderRadius: 10,
                paddingVertical: 8,
                paddingHorizontal: 4,
                alignItems: "center",
                borderWidth: 1,
                borderColor: "#E6ECE8",
                gap: 4,
              }}
            >
              <Skeleton width={24} height={24} borderRadius={12} />
              <Skeleton width={24} height={14} borderRadius={3} />
              <Skeleton width={32} height={9} borderRadius={2} />
            </View>
          ))}
        </View>
      </View>

      {/* 2. Role Reputation Skeleton */}
      <RoleReputationSkeleton role="provider" />
    </View>
  );
}

// ─── Service Profile View Skeleton ─────────────────────────────────────────
export function ServiceProfileViewSkeleton() {
  return (
    <View style={{ gap: 10 }}>
      {/* 1. Live Performance Dashboard Skeleton */}
      <View
        style={{
          backgroundColor: colors.white,
          borderRadius: 18,
          paddingHorizontal: 14,
          paddingTop: 12,
          paddingBottom: 12,
          borderWidth: 1,
          borderColor: "#EAEFEA",
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Skeleton width={14} height={14} borderRadius={4} />
            <Skeleton width={90} height={14} borderRadius={4} />
          </View>
          <Skeleton width={110} height={20} borderRadius={9} />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "#F8FAF8",
              paddingVertical: 9,
              paddingHorizontal: 10,
              borderRadius: 13,
              borderWidth: 1,
              borderColor: "#EAEFEA",
              gap: 8,
            }}
          >
            <Skeleton width={30} height={30} borderRadius={8} />
            <View style={{ flex: 1, gap: 4 }}>
              <Skeleton width={26} height={15} borderRadius={3} />
              <Skeleton width={68} height={10} borderRadius={3} />
            </View>
          </View>

          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "#F8FAF8",
              paddingVertical: 9,
              paddingHorizontal: 10,
              borderRadius: 13,
              borderWidth: 1,
              borderColor: "#EAEFEA",
              gap: 8,
            }}
          >
            <Skeleton width={30} height={30} borderRadius={8} />
            <View style={{ flex: 1, gap: 4 }}>
              <Skeleton width={26} height={15} borderRadius={3} />
              <Skeleton width={60} height={10} borderRadius={3} />
            </View>
          </View>
        </View>
      </View>

      {/* 2. Unified Reputation Skeleton */}
      <RoleReputationSkeleton role="service" />
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: {
    overflow: "hidden",
  },
});

