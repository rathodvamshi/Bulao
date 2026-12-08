import { useCallback, useState } from "react";
import { View, Text } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../src/api/client";
import {
  CACHE_TIERS,
  queryKeys,
  queryScopeId,
  shouldShowSkeleton,
} from "../../src/api/queryConfig";
import type { Connection } from "../../src/api/types";
import { useAuth } from "../../src/auth";
import {
  Screen,
  Copy,
  Card,
  Button,
  Failure,
  s,
  colors,
} from "../../src/components/ui";
import { t } from "../../src/i18n/en";
import { formatJobTitle } from "../../src/utils/jobTitle";
import { Skeleton, SkeletonCircle } from "../../src/components/SkeletonLoader";
const statusKeys = {
  PENDING: "pending",
  ACCEPTED: "accepted",
  IN_PROGRESS: "inProgress",
  COMPLETED: "completed",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn",
  CANCELLED: "cancelled",
} as const;
type Action = "accept" | "reject" | "withdraw" | "start" | "confirm" | "cancel";
function ConnectionCard({ row, userId }: { row: Connection; userId: string }) {
  const client = useQueryClient();
  const [confirmation, setConfirmation] = useState<Action | null>(null);
  const mine = row.ownerId === userId;
  const confirmed = mine ? row.ownerConfirmedAt : row.workerConfirmedAt;
  const actions: Action[] =
    row.status === "PENDING"
      ? mine
        ? ["accept", "reject"]
        : ["withdraw"]
      : row.status === "ACCEPTED"
        ? mine
          ? ["start", "cancel"]
          : ["cancel"]
        : row.status === "IN_PROGRESS"
          ? confirmed
            ? []
            : ["confirm"]
          : [];
  const update = useMutation({
    mutationFn: (action: Action) =>
      api(
        `/${row.kind === "job" ? "applications" : "service-requests"}/${row.id}/action`,
        { action },
      ),
    onSuccess: () => {
      setConfirmation(null);
      void client.invalidateQueries({ queryKey: ["activity"] });
    },
  });
  return (
    <Card>
      <Text style={s.label}>{row.title}</Text>
      <Copy small>{row.otherName || t("new")}</Copy>
      <Button
        label={t("view")}
        secondary
        onPress={() =>
          router.push({
            pathname: "/requests/[id]",
            params: { id: row.id, kind: row.kind },
          })
        }
      />
      <View
        style={{
          backgroundColor: "#EDF2E0",
          alignSelf: "flex-start",
          padding: 10,
          borderRadius: 12,
        }}
      >
        <Text style={{ color: colors.green, fontWeight: "600" }}>
          {t(statusKeys[row.status as keyof typeof statusKeys] ?? "pending")}
        </Text>
      </View>
      {row.status === "IN_PROGRESS" && !!confirmed && (
        <Copy>{t("awaiting")}</Copy>
      )}
      {confirmation ? (
        <>
          <Copy>{t("confirmTitle")}</Copy>
          <Button
            label={t(confirmation)}
            disabled={update.isPending}
            onPress={() => update.mutate(confirmation)}
          />
          <Button
            label={t("back")}
            secondary
            disabled={update.isPending}
            onPress={() => setConfirmation(null)}
          />
        </>
      ) : (
        actions.map((action) => (
          <Button
            key={action}
            label={t(action)}
            secondary={
              action === "reject" ||
              action === "cancel" ||
              action === "withdraw"
            }
            onPress={() => setConfirmation(action)}
          />
        ))
      )}
      {update.error && <Failure error={update.error} />}{" "}
      {row.status === "COMPLETED" && !row.reviewed && (
        <Button
          label={t("review")}
          onPress={() =>
            router.push({ pathname: "/review", params: { id: row.id } })
          }
        />
      )}
      <Button
        label={t("report")}
        secondary
        onPress={() =>
          router.push({
            pathname: "/safety",
            params: { targetId: mine ? row.workerId : row.ownerId },
          })
        }
      />
    </Card>
  );
}
export default function Activity() {
  const auth = useAuth();
  const client = useQueryClient();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);
  const me = useQuery({
    queryKey: queryKeys.me(scopeId),
    enabled: !!token,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    queryFn: () => api<{ id: string }>("/users/me"),
  });
  const activity = useQuery({
    queryKey: queryKeys.activity(scopeId),
    enabled: !!token && !!userId,
    staleTime: CACHE_TIERS.feed.staleTime,
    gcTime: CACHE_TIERS.feed.gcTime,
    queryFn: async () => {
      try {
        const res = await api<{
          interactions: Connection[];
          jobs: { id: string; title: string; status: string }[];
        }>("/activity");
        if (res && Array.isArray(res.interactions)) return res;
      } catch (err) {
        console.warn("[activity] /activity failed, using fallback:", err);
      }
      return { interactions: [], jobs: [] };
    },
  });
  useFocusEffect(
    useCallback(() => {
      if (!token || !userId) return;
      void client.refetchQueries({ queryKey: queryKeys.activity(scopeId), stale: true });
    }, [client, scopeId, token, userId]),
  );
  return (
    <Screen title={t("activity")}>
      {!token ? (
        <>
          <Copy>{t("signedOut")}</Copy>
          <Button label={t("signIn")} onPress={() => router.push("/auth")} />
        </>
      ) : shouldShowSkeleton(activity.isPending, activity.data) || !activity.data || (!me.data && me.isPending) ? (
        <>
          <Copy>{t("yourConnections")}</Copy>
          <View style={{ gap: 10 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[0, 1, 2].map((item) => (
              <Card key={item}>
                <View style={{ gap: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <SkeletonCircle size={38} />
                    <View style={{ flex: 1, gap: 7 }}>
                      <Skeleton width="62%" height={14} borderRadius={5} />
                      <Skeleton width="42%" height={11} borderRadius={4} />
                    </View>
                    <Skeleton width={72} height={22} borderRadius={11} />
                  </View>
                  <Skeleton width="90%" height={12} borderRadius={4} />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Skeleton width={82} height={34} borderRadius={10} />
                    <Skeleton width={82} height={34} borderRadius={10} />
                  </View>
                </View>
              </Card>
            ))}
          </View>
        </>
      ) : activity.isError || me.isError ? (
        <Failure
          error={activity.error ?? me.error}
          retry={() => {
            void activity.refetch();
            void me.refetch();
          }}
        />
      ) : (
        <>
          {!activity.data.interactions.length && !activity.data.jobs.length ? (
            <Card>
              <Text style={s.label}>{t("noActivity")}</Text>
              <Copy>{t("noActivityHint")}</Copy>
              <Button
                label={t("findWork")}
                onPress={() => router.push("/explore?kind=job")}
              />
            </Card>
          ) : (
            <>
              <Copy>{t("yourConnections")}</Copy>
              {activity.data.interactions.map((row) => (
                <ConnectionCard key={row.id} row={row} userId={me.data?.id || userId || ""} />
              ))}
              {!!activity.data.jobs.length && <Copy>{t("yourJobs")}</Copy>}
              {activity.data.jobs.map((job) => (
                <Card key={job.id}>
                  <Text style={s.label}>{formatJobTitle(job.title)}</Text>
                  <Button
                    label={t("view")}
                    secondary
                    onPress={() => router.push(`/jobs/${job.id}`)}
                  />
                </Card>
              ))}
            </>
          )}
          <Button
            label={t("retry")}
            secondary
            onPress={() => void activity.refetch()}
          />
        </>
      )}
    </Screen>
  );
}
