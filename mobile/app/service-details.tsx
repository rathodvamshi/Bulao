import { serviceApi } from "../src/api/serviceApi";
import { View, Pressable } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../src/auth";
import { api } from "../src/api/client";
import {
  CACHE_TIERS,
  queryKeys,
  queryScopeId,
  shouldShowSkeleton,
} from "../src/api/queryConfig";
import type { ServiceItem } from "../src/features/profile/types";
import { Skeleton } from "../src/components/SkeletonLoader";
import { ServiceListingDetail } from "../src/features/profile/components/ServiceListingDetail";
import {
  ServiceText as Text,
  serviceTheme,
} from "../src/features/profile/components/serviceProfileTheme";
export default function ServiceDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, user } = useAuth();
  const scopeId = queryScopeId(user?.id || session?.userId, session?.token);
  const query = useQuery({
    queryKey: queryKeys.serviceDetail(id, scopeId),
    enabled: !!id,
    queryFn: () => serviceApi.detail(id),
    staleTime: CACHE_TIERS.detail.staleTime,
    gcTime: CACHE_TIERS.detail.gcTime,
  });
  const service = query.isError ? undefined : query.data;
  const safeBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/find-service");
  };
  if (service)
    return (
      <ServiceListingDetail key={service.id} service={service} isClientView={service.provider?.id !== user?.id} onClose={safeBack} />
    );
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: serviceTheme.background,
        alignItems: "center",
        justifyContent: "center",
        gap: 18,
        padding: 24,
      }}
    >
      {shouldShowSkeleton(query.isPending, query.data) ? (
        <View style={{ width: "100%", maxWidth: 520, gap: 14 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Skeleton width="100%" height={250} borderRadius={24} />
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 22, padding: 18, gap: 13 }}>
            <Skeleton width="72%" height={22} borderRadius={6} />
            <Skeleton width="44%" height={15} borderRadius={5} />
            <Skeleton width="100%" height={58} borderRadius={14} />
            <Skeleton width="88%" height={14} borderRadius={5} />
            <Skeleton width="65%" height={14} borderRadius={5} />
          </View>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 22, padding: 18, gap: 12 }}>
            <Skeleton width="48%" height={18} borderRadius={5} />
            <Skeleton width="100%" height={84} borderRadius={15} />
          </View>
        </View>
      ) : (
        <>
          <Text>
            {query.isError
              ? "Couldn't load this service."
              : "This service is unavailable."}
          </Text>
          {query.isError && (
            <Pressable onPress={() => void query.refetch()}>
              <Text>Try again</Text>
            </Pressable>
          )}
        </>
      )}
      <Pressable accessibilityRole="button" onPress={safeBack}>
        <Text style={{ color: serviceTheme.green, fontWeight: "700" }}>
          Go back
        </Text>
      </Pressable>
    </View>
  );
}
