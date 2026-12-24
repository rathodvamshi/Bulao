import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Modal, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { SUBCATEGORY_BY_ID, type SubcategoryId } from "@bulao/domain";
import { useAuth } from "../../src/auth";
import { organizationApi } from "../../src/api/organizationApi";
import { CACHE_TIERS, queryKeys, queryScopeId } from "../../src/api/queryConfig";
import { usePostJobStrings } from "../../src/i18n";
import { AnimatedPressable } from "../../src/features/post-job/components/AnimatedPressable";
import { PostingHeader } from "../../src/features/post-job/components/PostingHeader";
import { useJobDraftStore, type PostJobStage } from "../../src/features/post-job/store/useJobDraftStore";
import { CategoryScreen } from "../../src/features/post-job/screens/CategoryScreen";
import { RequirementsScreen } from "../../src/features/post-job/screens/RequirementsScreen";
import { SchoolRequirementsScreen } from "../../src/features/post-job/screens/SchoolRequirementsScreen";
import { SchoolTutorPreferencesScreen } from "../../src/features/post-job/screens/SchoolTutorPreferencesScreen";
import { SchoolTeachingModeScreen } from "../../src/features/post-job/screens/SchoolTeachingModeScreen";
import { SchoolScheduleScreen } from "../../src/features/post-job/screens/SchoolScheduleScreen";
import { SchoolBudgetScreen } from "../../src/features/post-job/screens/SchoolBudgetScreen";
import { SchoolDemoScreen } from "../../src/features/post-job/screens/SchoolDemoScreen";
import { SchoolReviewScreen } from "../../src/features/post-job/screens/SchoolReviewScreen";
import { ArrangementsScreen } from "../../src/features/post-job/screens/ArrangementsScreen";
import { POST_JOB_COLORS } from "../../src/features/post-job/tokens";

export default function PostJobWizardScreen() {
  const router = useRouter();
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);
  const myOrgQuery = useQuery({
    queryKey: queryKeys.myOrganization(scopeId),
    enabled: Boolean(token),
    queryFn: ({ signal }) => organizationApi.getMine(token!, signal),
    staleTime: CACHE_TIERS.user.staleTime,
  });
  const activeOrg = myOrgQuery.data?.active ?? null;
  const orgItems = myOrgQuery.data?.items ?? [];
  const activeJobOrg = activeOrg && activeOrg.usesJobs ? activeOrg : null;
  // Pass explicit organizationId (null -> Personal Account, string -> active job org) so delayed/background mode switches never cross-attribute a post.
  const postingOrganizationId: string | null | undefined = activeJobOrg
    ? activeJobOrg.id
    : myOrgQuery.data !== undefined
      ? null
      : undefined;
  const params = useLocalSearchParams<{
    stage?: string;
    title?: string;
    subcategory?: string;
    fresh?: string;
  }>();

  const stage = useJobDraftStore((s) => s.stage);
  const selectedSubcategoryId = useJobDraftStore((s) => s.selectedSubcategoryId);
  const mode = useJobDraftStore((s) => s.mode);
  const setStage = useJobDraftStore((s) => s.setStage);
  const initClean = useJobDraftStore((s) => s.initClean);
  const setSubcategory = useJobDraftStore((s) => s.setSubcategory);
  const setCustomText = useJobDraftStore((s) => s.setCustomText);
  const saveDraftNow = useJobDraftStore((s) => s.saveDraftNow);
  const validateStage = useJobDraftStore((s) => s.validateStage);
  const { strings } = usePostJobStrings();

  const [isSuccessView, setIsSuccessView] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [editingFromReview, setEditingFromReview] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const prevStageRef = useRef<PostJobStage>(stage);
  const stageOpacity = useRef(new Animated.Value(1)).current;
  const stageTranslateX = useRef(new Animated.Value(0)).current;
  const stageScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (params.fresh === "1") {
      initClean();
    }
    if (params.subcategory && SUBCATEGORY_BY_ID.has(params.subcategory as SubcategoryId)) {
      setSubcategory(params.subcategory as SubcategoryId);
    }
    if (params.title && typeof params.title === "string" && params.title.trim()) {
      setCustomText({ customTitle: params.title.trim().slice(0, 100) });
    }
    if (params.stage === "1") {
      setStage(1);
    } else if (
      (params.stage === "2" || params.stage === "3") &&
      useJobDraftStore.getState().selectedSubcategoryId
    ) {
      setStage(Number(params.stage) as 2 | 3);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.fresh, params.stage, params.subcategory, params.title]);

  useEffect(() => {
    const prev = prevStageRef.current;
    if (prev === stage) return;
    prevStageRef.current = stage;

    stageTranslateX.stopAnimation();
    stageOpacity.stopAnimation();
    stageScale.stopAnimation();

    if (reduceMotion) {
      stageTranslateX.setValue(0);
      stageOpacity.setValue(1);
      stageScale.setValue(1);
      return;
    }

    const direction = stage > prev ? 1 : -1;
    const easeSilky = Easing.bezier(0.22, 1, 0.36, 1);

    stageTranslateX.setValue(direction * 32);
    stageOpacity.setValue(0.15);
    stageScale.setValue(0.985);

    Animated.parallel([
      Animated.timing(stageTranslateX, {
        toValue: 0,
        duration: 260,
        easing: easeSilky,
        useNativeDriver: true,
      }),
      Animated.timing(stageOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(stageScale, {
        toValue: 1,
        duration: 260,
        easing: easeSilky,
        useNativeDriver: true,
      }),
    ]).start();
  }, [stage, reduceMotion, stageOpacity, stageTranslateX, stageScale]);

  const handleBack = () => {
    if (isSuccessView) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/(tabs)/activity");
      }
      return true;
    }
    if (stage >= 4) {
      setStage((stage - 1) as PostJobStage);
      return true;
    }
    if (stage === 3) {
      setStage(2);
      return true;
    }
    if (stage === 2) {
      setStage(1);
      return true;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
    return true;
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", handleBack);
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, isSuccessView]);

  const handleExit = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const handleSaveAndExit = async () => {
    setExitConfirmOpen(false);
    await saveDraftNow();
    handleExit();
  };

  const handleJumpToStage = (target: 1 | 2 | 3) => {
    if (target === stage) return;
    if (target < stage) {
      setStage(target);
      return;
    }
    if (target === 2) {
      if (validateStage(1).length === 0) setStage(2);
      return;
    }
    if (target === 3) {
      if (validateStage(1).length === 0 && validateStage(2).length === 0) {
        setStage(3);
      }
    }
  };

  const isSchoolTuition = selectedSubcategoryId === "school-tuition";

  return (
    <View style={styles.root}>
      {!isSuccessView ? (
        <PostingHeader
          stage={stage}
          totalSteps={isSchoolTuition && stage >= 2 ? 8 : 3}
          mode={mode}
          onBack={handleBack}
          onJumpToStage={handleJumpToStage}
          onSaveAndExit={() => setExitConfirmOpen(true)}
        />
      ) : null}

      {!isSuccessView && (activeOrg || orgItems.length > 0) ? (
        <AnimatedPressable
          onPress={() => router.push("/provider-profile")}
          style={styles.postingAsBanner}
        >
          <View style={styles.postingAsIconBadge}>
            <Ionicons name={activeJobOrg ? "storefront" : "person"} size={13} color="#FFFFFF" />
          </View>
          <Text style={styles.postingAsText} numberOfLines={1}>
            {activeJobOrg ? (
              <>
                Posting as <Text style={styles.postingAsBold}>{activeJobOrg.name}</Text> · {activeJobOrg.area}
              </>
            ) : (
              <>
                Posting as <Text style={styles.postingAsBold}>Personal Account</Text>
              </>
            )}
          </Text>
          <View style={styles.postingAsSwitchRow}>
            <Text style={styles.postingAsSwitch}>Switch</Text>
            <Ionicons name="chevron-forward" size={13} color="#075B43" />
          </View>
        </AnimatedPressable>
      ) : null}

      <Animated.View
        style={[
          styles.stageContainer,
          {
            opacity: stageOpacity,
            transform: [{ translateX: stageTranslateX }, { scale: stageScale }],
          },
        ]}
      >
        {stage === 1 ? (
          <CategoryScreen onBack={handleBack} onNext={() => setStage(2)} />
        ) : stage === 2 && isSchoolTuition ? (
          <SchoolRequirementsScreen
            onBack={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(1);
              }
            }}
            onNext={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(3);
              }
            }}
          />
        ) : stage === 3 && isSchoolTuition ? (
          <SchoolTutorPreferencesScreen
            onBack={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(2);
              }
            }}
            onNext={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(4);
              }
            }}
          />
        ) : stage === 4 && isSchoolTuition ? (
          <SchoolTeachingModeScreen
            onBack={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(3);
              }
            }}
            onNext={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(5);
              }
            }}
          />
        ) : stage === 5 && isSchoolTuition ? (
          <SchoolScheduleScreen
            onBack={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(4);
              }
            }}
            onNext={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(6);
              }
            }}
          />
        ) : stage === 6 && isSchoolTuition ? (
          <SchoolBudgetScreen
            onBack={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(5);
              }
            }}
            onNext={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(7);
              }
            }}
          />
        ) : stage === 7 && isSchoolTuition ? (
          <SchoolDemoScreen
            onBack={() => {
              if (editingFromReview) {
                setEditingFromReview(false);
                setStage(8);
              } else {
                setStage(6);
              }
            }}
            onNext={() => {
              setEditingFromReview(false);
              setStage(8);
            }}
            onJumpToStage={(target) => setStage(target)}
          />
        ) : stage === 8 && isSchoolTuition ? (
          <SchoolReviewScreen
            organizationId={postingOrganizationId}
            onBack={() => setStage(7)}
            onEditStage={(targetStage) => {
              setEditingFromReview(true);
              setStage(targetStage);
            }}
            onViewJob={(jobId) => router.replace(`/jobs/${jobId}`)}
            onGoDashboard={() => router.replace("/(tabs)/activity")}
            onRestartNew={() => {
              setIsSuccessView(false);
              setEditingFromReview(false);
              initClean();
              setStage(1);
            }}
            onSuccessStateChange={setIsSuccessView}
          />
        ) : stage === 2 ? (
          <RequirementsScreen
            onBack={() => setStage(1)}
            onNext={() => setStage(3)}
          />
        ) : (
          <ArrangementsScreen
            organizationId={postingOrganizationId}
            onBack={() => setStage(isSchoolTuition ? 7 : 2)}
            onViewJob={(jobId) => router.replace(`/jobs/${jobId}`)}
            onGoDashboard={() => router.replace("/(tabs)/activity")}
            onRestartNew={() => {
              setIsSuccessView(false);
              initClean();
              setStage(1);
            }}
            onSuccessStateChange={setIsSuccessView}
          />
        )}
      </Animated.View>

      <Modal
        visible={exitConfirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExitConfirmOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Ionicons name="close" size={22} color={POST_JOB_COLORS.error} />
            </View>
            <Text style={styles.modalTitle}>{strings.header.exitTitle}</Text>
            <Text style={styles.modalBody}>{strings.header.exitBody}</Text>
            <View style={styles.modalActions}>
              <AnimatedPressable
                onPress={() => setExitConfirmOpen(false)}
                accessibilityRole="button"
                accessibilityLabel={strings.header.exitKeepBtn}
                scaleTo={0.97}
                style={styles.modalKeepBtn}
              >
                <Text style={styles.modalKeepText} numberOfLines={1}>
                  {strings.header.exitKeepBtn}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                onPress={() => {
                  void handleSaveAndExit();
                }}
                accessibilityRole="button"
                accessibilityLabel={strings.header.exitConfirmBtn}
                scaleTo={0.97}
                style={styles.modalExitBtn}
              >
                <Text style={styles.modalExitText} numberOfLines={1}>
                  {strings.header.exitConfirmBtn}
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: POST_JOB_COLORS.background,
  },
  postingAsBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: "#E8F5EE",
    borderWidth: 1,
    borderColor: "#C8D8CE",
  },
  postingAsIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: "#075B43",
    alignItems: "center",
    justifyContent: "center",
  },
  postingAsText: {
    flex: 1,
    fontSize: 12,
    color: "#0D2318",
  },
  postingAsBold: {
    fontWeight: "700",
    color: "#075B43",
  },
  postingAsSwitchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  postingAsSwitch: {
    fontSize: 11,
    fontWeight: "700",
    color: "#075B43",
  },
  stageContainer: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 336,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 20,
    alignItems: "center",
    gap: 8,
  },
  modalIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  modalTitle: {
    fontSize: 17.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    textAlign: "center",
  },
  modalBody: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
    textAlign: "center",
    lineHeight: 19,
  },
  modalActions: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
    width: "100%",
    marginTop: 10,
  },
  modalKeepBtn: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  modalKeepText: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  modalExitBtn: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.error,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  modalExitText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.white,
  },
});
