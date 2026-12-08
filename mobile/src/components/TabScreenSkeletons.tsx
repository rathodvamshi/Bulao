import { StyleSheet, View } from "react-native";
import { Skeleton, SkeletonCircle } from "./SkeletonLoader";

export function ProfileIdentityCardSkeleton() {
  return (
    <View style={styles.identitySkeleton} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.identityTopSkeleton}>
        <SkeletonCircle size={72} />
        <View style={styles.identityCopySkeleton}>
          <Skeleton width="62%" height={18} borderRadius={5} />
          <Skeleton width="78%" height={13} borderRadius={4} />
          <Skeleton width="56%" height={26} borderRadius={10} />
        </View>
        <Skeleton width={54} height={30} borderRadius={12} />
      </View>
      <View style={styles.identityTrustSkeleton}>
        <Skeleton width={146} height={27} borderRadius={9} />
        <Skeleton width={96} height={12} borderRadius={4} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  identitySkeleton: { gap: 12, padding: 16, backgroundColor: "#0D382F", borderRadius: 22, borderWidth: 1, borderColor: "#245548" },
  identityTopSkeleton: { flexDirection: "row", alignItems: "center", gap: 12 },
  identityCopySkeleton: { flex: 1, gap: 8, alignItems: "flex-start" },
  identityTrustSkeleton: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10, borderTopWidth: 1, borderTopColor: "#2A5548" },
});
