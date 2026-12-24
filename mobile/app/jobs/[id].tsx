import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Modal,
  Alert,
  Share,
  Linking,
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { UniversalMap, UniversalMapHandle } from "../../src/components/map/UniversalMap";
import { api } from "../../src/api/client";
import { cancelJobApplication, isJobApplicationPending, submitJobApplication } from "../../src/api/jobApplications";
import { apiBaseUrl } from "../../src/api/config";
import { locationApi } from "../../src/api/locationApi";
import { useLocation } from "../../src/store/location";
import {
  CACHE_TIERS,
  queryKeys,
  queryScopeId,
  shouldShowSkeleton,
} from "../../src/api/queryConfig";
import type { Job } from "../../src/api/types";
import { formatDirectPhone } from "../../src/utils/phone";
import { formatJobTitle } from "../../src/utils/jobTitle";
import { formatClockTime12h, formatJobScheduleTime } from "../../src/utils/jobTime";
import { classifyJobLookupFailure } from "../../src/features/provider/activityNotification";
import { useAuth } from "../../src/auth";
import {
  formatCompensationLabel,
  formatTeachingModeLabel,
  getLocalizedText,
  getOptionLabel,
  getSubcategoryDefinition,
} from "@bulao/domain";
import {
  reportJobV2,
  useJobDraftStore,
} from "../../src/features/post-job";
import {
  getExperienceOptionsForRole,
} from "../../src/utils/nameVerification";
import { JobApplicationsModal } from "../../src/components/JobApplicationsModal";
import { CancellationModal } from "../../src/components/CancellationModal";
import { JobDetailSkeleton, Skeleton } from "../../src/components/SkeletonLoader";
import { PageTransition } from "../../src/components/PageTransition";
import { AppImage } from "../../src/components/AppImage";

// ── Design Tokens ──
const theme = {
  canvas: "#F8FAFC",
  surface: "#FFFFFF",
  emeraldDark: "#03402D",
  emeraldPrimary: "#047857",
  emeraldLight: "#10B981",
  emeraldSoft: "#ECFDF5",
  ink: "#0F172A",
  charcoal: "#1E293B",
  slate: "#475569",
  muted: "#64748B",
  faint: "#94A3B8",
  borderLight: "#E2E8F0",
  borderSubtle: "#F1F5F9",
  gold: "#D97706",
  goldSoft: "#FEF3C7",
  blueAccent: "#2563EB",
  blueSoft: "#EFF6FF",
};
const APPROXIMATE_RADIUS_KM = 2.8;

// ── Helpers ──
function formatRelativeTime(timestamp?: string | number): string {
  if (!timestamp) return "Recently";
  const time =
    typeof timestamp === "string"
      ? new Date(timestamp).getTime()
      : timestamp * (timestamp < 1e11 ? 1000 : 1);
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
  return new Date(time).toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
  });
}

function formatScheduleClock(timeStr?: string | null): string | null {
  return formatClockTime12h(timeStr);
}

function getDateDetails(d?: Date | string | number | null) {
  let dateObj: Date;
  if (!d) {
    dateObj = new Date();
  } else if (typeof d === "number") {
    dateObj = new Date(d < 1e11 ? d * 1000 : d);
  } else {
    dateObj = new Date(d);
  }
  if (isNaN(dateObj.getTime())) {
    return {
      month: "DATE",
      day: "1",
      weekday: "Wed",
      fullDate: "Scheduled Date",
    };
  }
  return {
    month: dateObj.toLocaleDateString("en-IN", { month: "short" }).toUpperCase(),
    day: dateObj.toLocaleDateString("en-IN", { day: "numeric" }),
    weekday: dateObj.toLocaleDateString("en-IN", { weekday: "short" }),
    fullDate: dateObj.toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
  };
}

function calculateShiftDuration(start?: string, end?: string): string {
  if (!start || !end) return "Flexible Shift";
  const [shStr, smStr] = start.split(":");
  const [ehStr, emStr] = end.split(":");
  const sh = parseInt(shStr || "9", 10);
  const sm = parseInt(smStr || "0", 10);
  const eh = parseInt(ehStr || "18", 10);
  const em = parseInt(emStr || "0", 10);
  let startMinutes = (isNaN(sh) ? 9 : sh) * 60 + (isNaN(sm) ? 0 : sm);
  let endMinutes = (isNaN(eh) ? 18 : eh) * 60 + (isNaN(em) ? 0 : em);
  if (endMinutes < startMinutes) endMinutes += 24 * 60;
  const diff = endMinutes - startMinutes;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs === 0 && mins === 0) return "Flexible";
  if (mins === 0) return `${hrs} hrs / shift`;
  return `${hrs}h ${mins}m / shift`;
}

function sanitizeTitleWithoutSubject(rawTitle?: string, fallback = "Job Request"): string {
  if (!rawTitle) return fallback;
  const cleaned = formatJobTitle(rawTitle.replace(/\s*\([^)]*\)\s*$/, ""));
  return cleaned || fallback;
}

const JOB_DETAIL_LABELS: Record<string, string> = {
  "gender preference": "Gender preference",
  "preferred tutor gender": "Tutor preference",
  "male tutors required": "Male tutors needed",
  "female tutors required": "Female tutors needed",
  level: "Level",
  class: "Class",
  "syllabus / board": "Board",
  subjects: "Subjects",
  "subject(s)": "Subjects",
  "subject / focus": "Subject focus",
  board: "Board",
  stream: "Stream",
  exam: "Exam",
  examination: "Exam",
  "course / qualification": "Course or qualification",
  "course / technology": "Course or technology",
  "branch / specialization": "Branch or specialization",
  "semester / year": "Semester or year",
  "target year": "Target year",
  "current level": "Current level",
  "skill level": "Skill level",
  "learning goal": "Learning goal",
  "learning objective": "Learning objective",
  "skill / course": "Skill or course",
  "language / skill": "Language or skill",
  "proficiency level": "Proficiency level",
  "experience level": "Experience level",
  students: "Students",
  "number of students": "Students",
  "teaching format": "Teaching format",
  "teaching mode": "Teaching mode",
  "demo class": "Demo class",
  "demo session": "Demo session",
  "demo preference": "Demo preference",
  specialty: "Specialty",
  materials: "Materials",
  delivery: "Delivery",
  vehicle: "Vehicle",
  languages: "Languages",
  timings: "Timings",
  schedule: "Schedule",
  "additional requirements": "Additional requirements",
  "male tutor quantity": "Male tutors needed",
  "female tutor quantity": "Female tutors needed",
};

function getJobOverviewDetails(rawDetails?: string) {
  const raw = (rawDetails || "").trim();
  const attributes: { label: string; value: string }[] = [];
  let remaining = raw;
  const skipKeys = new Set([
    "category",
    "location",
    "work mode",
    "teaching mode",
    "pay",
    "pay rate",
    "payout",
    "budget",
    "timing",
    "timings",
    "schedule",
    "experience",
    "experience level",
    "preferred experience",
    "workers",
    "members needed",
    "tutors required (any gender)",
  ]);
  const humanizeKey = (key: string) => key.replace(/\s+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
  const bracket = raw.match(/^\[([^\]]+)\]\s*/);
  if (bracket) {
    remaining = raw.slice(bracket[0].length).trim();
    for (const part of bracket[1]!.split(/\s*•\s*/)) {
      const separator = part.indexOf(":");
      if (separator < 0) continue;
      const key = part.slice(0, separator).trim().toLowerCase();
      const value = part.slice(separator + 1).trim();
      if (!skipKeys.has(key) && value) attributes.push({ label: JOB_DETAIL_LABELS[key] || humanizeKey(key), value });
    }
  }

  const descriptionLines: string[] = [];
  for (const originalLine of remaining.split(/\r?\n/)) {
    const line = originalLine.trim();
    if (!line || /^interested providers can connect through bulao\.?$/i.test(line)) continue;
    if (/^category\s*:/i.test(line)) continue;
    const detailLine = line.match(/^(?:[•·]\s*)?([^:\n]{2,48}):\s*(.+)$/);
    if (detailLine) {
      const key = detailLine[1]!.trim().toLowerCase();
      const value = detailLine[2]!.trim();
      if (skipKeys.has(key)) continue;
      const label = JOB_DETAIL_LABELS[key];
      if (label) {
        attributes.push({ label, value });
        continue;
      }
    }
    descriptionLines.push(originalLine);
  }

  const uniqueAttributes = attributes.filter((item, index, all) =>
    all.findIndex((candidate) => candidate.label === item.label && candidate.value === item.value) === index
  );
  return { attributes: uniqueAttributes, description: descriptionLines.join("\n").trim() };
}

function getRequirementIcon(label: string): keyof typeof Ionicons.glyphMap {
  const l = label.toLowerCase();
  if (l.includes("gender") || l.includes("male") || l.includes("female") || l.includes("tutor") || l.includes("worker") || l.includes("candidate")) {
    return "person-outline";
  }
  if (l.includes("class") || l.includes("grade") || l.includes("subject") || l.includes("education") || l.includes("board") || l.includes("syllabus")) {
    return "school-outline";
  }
  if (l.includes("experience") || l.includes("qualification") || l.includes("skill") || l.includes("certification")) {
    return "ribbon-outline";
  }
  if (l.includes("language") || l.includes("medium") || l.includes("communication")) {
    return "chatbubbles-outline";
  }
  if (l.includes("time") || l.includes("hour") || l.includes("shift") || l.includes("schedule") || l.includes("day") || l.includes("frequency")) {
    return "time-outline";
  }
  if (l.includes("vehicle") || l.includes("license") || l.includes("transport") || l.includes("bike") || l.includes("car")) {
    return "car-outline";
  }
  if (l.includes("tool") || l.includes("equipment") || l.includes("dress") || l.includes("uniform")) {
    return "construct-outline";
  }
  return "checkmark-circle-outline";
}

function formatApproximateDistance(distanceKm?: number) {
  if (distanceKm === undefined || !Number.isFinite(distanceKm)) return null;
  if (distanceKm < 1) return "Under 1 km away";
  const lower = Math.floor(distanceKm);
  return `About ${lower}–${lower + 1} km away`;
}

function getGridItemWidth(
  containerWidth: number,
  minItemWidth: number,
  gap: number,
  maxColumns: number,
  itemCount: number,
) {
  if (containerWidth <= 0 || itemCount <= 0) return undefined;
  const columns = Math.max(
    1,
    Math.min(maxColumns, itemCount, Math.floor((containerWidth + gap) / (minItemWidth + gap))),
  );
  return (containerWidth - gap * (columns - 1)) / columns;
}

export default function JobDetailScreen() {
  const rawParams = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(rawParams.id) ? rawParams.id[0] : rawParams.id;
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const mapPreviewHeight = Math.max(154, Math.min(210, windowWidth * 0.48));
  const mapPreviewCircleSize = Math.min(mapPreviewHeight * 0.72, Math.max(96, windowWidth - 72));
  const fullMapCircleSize = Math.min(windowWidth * 0.72, windowHeight * 0.5);
  const { user: authUser, session: authSession, status: authStatus } = useAuth();
  const token = authSession?.token || null;
  const currentUserId = authUser?.id || authSession?.userId || null;
  const client = useQueryClient();
  const appLanguage = "en" as const;
  const [selectedAssignmentKey, setSelectedAssignmentKey] = useState<string | null>(null);

  const [applicationsModalVisible, setApplicationsModalVisible] = useState(false);
  const [applyModalVisible, setApplyModalVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [cancellingJobModal, setCancellingJobModal] = useState(false);
  const [mapHasEnteredView, setMapHasEnteredView] = useState(false);
  const [mapFullScreenOpen, setMapFullScreenOpen] = useState(false);
  const [mapIsReady, setMapIsReady] = useState(false);
  const [mapLoadTimedOut, setMapLoadTimedOut] = useState(false);
  const [aboutGridWidth, setAboutGridWidth] = useState(0);
  const mapViewRef = useRef<UniversalMapHandle>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const mapFrameRef = useRef<View>(null);
  const mapTopInScroll = useRef<number | null>(null);
  const scrollViewportHeight = useRef(0);
  const mapZoomAnimated = useRef(false);

  const toastAnim = useRef(new Animated.Value(0)).current;
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mapZoomAnimated.current = false;
    setMapHasEnteredView(false);
  }, [id]);

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastMessage(msg);
    toastAnim.setValue(0);
    Animated.spring(toastAnim, {
      toValue: 1,
      friction: 7,
      tension: 60,
      useNativeDriver: true,
    }).start();

    toastTimeoutRef.current = setTimeout(() => {
      Animated.timing(toastAnim, {
        toValue: 0,
        duration: 300,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setToastMessage(null);
        }
      });
    }, 2800);
  };

  const scopeId = queryScopeId(currentUserId, token);
  const jobQueryKey = queryKeys.jobDetail(id || "", scopeId);
  const activeScopeIdRef = useRef(scopeId);
  activeScopeIdRef.current = scopeId;
  const isMountedRef = useRef(true);
  const applySubmitLockRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const skipMountAnimation = useRef(client.getQueryData(jobQueryKey) !== undefined).current;

  const me = useQuery({
    queryKey: queryKeys.me(scopeId),
    enabled: !!token,
    staleTime: CACHE_TIERS.user.staleTime,
    gcTime: CACHE_TIERS.user.gcTime,
    queryFn: () => api<{ id: string }>("/users/me"),
  });

  const jobQuery = useQuery({
    queryKey: jobQueryKey,
    queryFn: ({ signal }) => api<Job>(`/jobs/${id}`, undefined, "GET", undefined, { signal }),
    enabled: !!id,
    staleTime: CACHE_TIERS.detail.staleTime,
    gcTime: CACHE_TIERS.detail.gcTime,
  });

  const job = jobQuery.data;
  // Older jobs can have an address but no saved coordinates. Resolve only the
  // public area name (never the street address), and cache it for a day.
  const areaMapQuery = useQuery({
    queryKey: ["job-area-map", job?.area?.trim().toLowerCase()],
    enabled: !!job &&
      !job.area?.toLowerCase().includes("online") &&
      !/work mode\s*:\s*online/i.test(job.details || "") &&
      !(typeof job.mapLatitude === "number" && Number.isFinite(job.mapLatitude) &&
        typeof job.mapLongitude === "number" && Number.isFinite(job.mapLongitude)) &&
      !!job.area?.trim(),
    queryFn: async () => {
      const matches = await locationApi.searchLocation(`${job!.area}, India`);
      return matches[0] ?? null;
    },
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
  });
  const hasApproximateMapCenter =
    typeof job?.mapLatitude === "number" && Number.isFinite(job.mapLatitude) &&
    typeof job?.mapLongitude === "number" && Number.isFinite(job.mapLongitude);
  const mapLatitude = hasApproximateMapCenter ? job?.mapLatitude! : areaMapQuery.data?.latitude;
  const mapLongitude = hasApproximateMapCenter ? job?.mapLongitude! : areaMapQuery.data?.longitude;
  const hasMapCenter = typeof mapLatitude === "number" && Number.isFinite(mapLatitude) &&
    typeof mapLongitude === "number" && Number.isFinite(mapLongitude);
  const webMapUrl = hasMapCenter
    ? (() => {
        const paddingScale = 1.4;
        const latitudePadding = (APPROXIMATE_RADIUS_KM * paddingScale) / 111;
        const longitudePadding = (APPROXIMATE_RADIUS_KM * paddingScale) /
          (111 * Math.max(0.15, Math.cos((mapLatitude! * Math.PI) / 180)));
        return `https://www.openstreetmap.org/export/embed.html?bbox=${mapLongitude! - longitudePadding}%2C${mapLatitude! - latitudePadding}%2C${mapLongitude! + longitudePadding}%2C${mapLatitude! + latitudePadding}&layer=mapnik`;
      })()
    : null;
  const mapResourceKey = `${job?.id ?? ""}:${mapLatitude ?? ""}:${mapLongitude ?? ""}`;
  useEffect(() => {
    if (!hasMapCenter) return;
    setMapIsReady(false);
    setMapLoadTimedOut(false);
    const timeout = setTimeout(() => setMapLoadTimedOut(true), 8000);
    return () => clearTimeout(timeout);
  }, [mapResourceKey, hasMapCenter]);
  const showMapLoadingSkeleton =
    areaMapQuery.isFetching ||
    (Platform.OS === "web" && hasMapCenter && !mapIsReady && !mapLoadTimedOut);

  // Owner detection
  const effectiveUserId = currentUserId || me.data?.id || null;
  const isOwner = Boolean(
    effectiveUserId &&
    job?.ownerId &&
    String(effectiveUserId).trim().toLowerCase() === String(job.ownerId).trim().toLowerCase()
  );

  // Apply mutation for workers (unified pipeline + cross-screen lock)
  const applyMutation = useMutation({
    mutationFn: async () => {
      const expectedScope = scopeId;
      const expectedUserId = currentUserId;
      if (isOwner) {
        throw new Error("You are the owner of this job posting and cannot apply to it.");
      }
      const openAssignments = job?.assignments?.filter((a) => a.remainingTutors > 0) ?? [];
      const chosenKey =
        selectedAssignmentKey ??
        (openAssignments.length === 1
          ? openAssignments[0]!.assignmentKey
          : openAssignments[0]?.assignmentKey);
      const result = await submitJobApplication({
        queryClient: client,
        scopeId: expectedScope,
        expectedUserId,
        getCurrentScopeId: () => activeScopeIdRef.current,
        getCurrentUserId: () => useLocation.getState().activeUserId,
        jobId: String(id),
        ownerId: job?.ownerId,
        jobSnapshot: job,
        input: {
          assignmentIds: chosenKey ? [chosenKey] : undefined,
          acknowledgedDemoTerms: Boolean(job?.v2?.demo?.offered),
        },
      });
      return { ...result, expectedScope };
    },
    onSuccess: (result) => {
      applySubmitLockRef.current = false;
      if (!isMountedRef.current || activeScopeIdRef.current !== result.expectedScope) {
        return;
      }
      setApplyModalVisible(false);
      showToast(
        result.recoveredFromTimeout
          ? "Application confirmed on server!"
          : "Application submitted successfully!",
      );
    },
    onError: (err: any) => {
      applySubmitLockRef.current = false;
      if (!isMountedRef.current || activeScopeIdRef.current !== scopeId) {
        return;
      }
      setApplyModalVisible(false);
      Alert.alert(
        "Application Restricted",
        err?.message || "Could not apply for this position.",
      );
    },
  });

  const handleInitiateApply = () => {
    if (applyMutation.isPending || applySubmitLockRef.current || isJobApplicationPending(scopeId, String(id || ""))) {
      return;
    }
    if (isOwner) {
      Alert.alert(
        "Action Restricted",
        "You created this job posting. Employers cannot apply to their own job postings.",
        [{ text: "OK" }],
      );
      return;
    }
    setApplyModalVisible(true);
  };

  const handleCancelApplication = async (reason: string) => {
    if (!job?.myApplication?.id) return;
    const expectedScope = scopeId;
    const expectedUserId = currentUserId;
    try {
      await cancelJobApplication({
        queryClient: client,
        scopeId: expectedScope,
        expectedUserId,
        getCurrentScopeId: () => activeScopeIdRef.current,
        getCurrentUserId: () => useLocation.getState().activeUserId,
        interactionId: job.myApplication.id,
        jobId: job.id,
        ownerId: job.ownerId,
        previousStatus: job.myApplication.status,
        reason,
      });
      if (!isMountedRef.current || activeScopeIdRef.current !== expectedScope) return;
      showToast("Job application cancelled.");
    } catch (err: any) {
      if (!isMountedRef.current || activeScopeIdRef.current !== expectedScope) return;
      Alert.alert("Cancellation Failed", err?.message || "Could not cancel application.");
    }
  };

  const handleEditJob = () => {
    if (!job) return;
    useJobDraftStore.getState().initForEdit(job as unknown as Record<string, unknown>, appLanguage);
    router.push("/post-work");
  };

  const handleRepostJob = () => {
    if (!job || !isOwner) return;
    useJobDraftStore.getState().initForRepost(job as unknown as Record<string, unknown>, appLanguage);
    router.push("/post-work?stage=1");
  };

  const handleDeleteJob = () => {
    if (!job) return;
    Alert.alert(
      "Delete Job?",
      "This job and all applicant records will be permanently removed everywhere.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await api(`/jobs/${job.id}`, undefined, "DELETE");
              void client.invalidateQueries({ queryKey: ["provider-recent-jobs"] });
              void client.invalidateQueries({ queryKey: ["my-jobs"] });
              void client.invalidateQueries({ queryKey: ["provider-stats"] });
              void client.invalidateQueries({ queryKey: ["activity"] });
              void client.invalidateQueries({ queryKey: ["interactions"] });
              void client.invalidateQueries({ queryKey: ["jobs"] });
              showToast("Job permanently deleted.");
              router.replace("/activity");
            } catch (err: any) {
              Alert.alert("Delete Failed", err?.message || "Could not delete job.");
            }
          },
        },
      ]
    );
  };

  const handleShare = async () => {
    if (!job) return;
    const title = sanitizeTitleWithoutSubject(job.customTitle || job.title);
    const pay = `₹${Math.round(job.payPaise / 100).toLocaleString("en-IN")} / ${job.payUnit}`;
    const shareOrigin = new URL(apiBaseUrl()).origin;
    const shareUrl = `${shareOrigin}/share/jobs/${encodeURIComponent(job.id)}`;
    const text = `📢 BULAO WORK OPPORTUNITY\n💼 Role: ${job.roleName || title}\n💰 Wage: ${pay} (Direct Payout)\n👥 Workers: ${job.workers || 1}\n📍 Location: ${job.area}\n📅 Date: ${new Date(job.startsAt * 1000).toLocaleDateString("en-IN")}\n\nView details: ${shareUrl}`;
    try {
      await Share.share({
        title: `Work Opportunity: ${title}`,
        message: text,
      });
    } catch {
      // ignore
    }
  };

  // Coordinates
  const rawLat = job?.latitude !== undefined && job?.latitude !== null ? parseFloat(String(job.latitude)) : NaN;
  const rawLng = job?.longitude !== undefined && job?.longitude !== null ? parseFloat(String(job.longitude)) : NaN;
  const hasExactCoords = !isNaN(rawLat) && !isNaN(rawLng) && rawLat >= -90 && rawLat <= 90 && rawLng >= -180 && rawLng <= 180 && (rawLat !== 0 || rawLng !== 0);
  const handleOpenMaps = async () => {
    if (!job || !canNavigateToWorksite) return;
    let url = "";
    if (hasExactCoords) {
      url = `https://www.google.com/maps/dir/?api=1&destination=${rawLat},${rawLng}`;
    } else if (job.address?.trim()) {
      const query = job.address ? `${job.address}, ${job.area}` : job.area;
      url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
    } else {
      Alert.alert("Directions unavailable", "The provider has not added a precise address for this worksite.");
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Unable to open maps", "Your device could not open a maps app. You can still use the address shown here.");
    }
  };

  const handleCall = async (phoneNumber?: string | null) => {
    if (phoneNumber) {
      try {
        await Linking.openURL(`tel:${phoneNumber}`);
      } catch {
        Alert.alert("Unable to call", "Your device could not open the phone app. You can still use the number shown in the job details.");
      }
    } else {
      Alert.alert("Contact Unavailable", "Phone number is not available.");
    }
  };

  const dynamicExperienceOptions = useMemo(() => {
    if (!job) return [];
    return getExperienceOptionsForRole(
      job.roleId || "",
      job.roleName || job.title || "",
      job.categoryId || ""
    );
  }, [job?.roleId, job?.roleName, job?.title, job?.categoryId]);

  const waitingForIdentity = !!token && !authUser?.id && !authSession?.userId && me.isPending;
  if (authStatus === "bootstrapping" || waitingForIdentity || shouldShowSkeleton(jobQuery.isPending, job)) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.emeraldDark }} edges={["top"]}>
        <JobDetailSkeleton bottomInset={insets.bottom} />
      </SafeAreaView>
    );
  }

  if (jobQuery.isError || !job) {
    const failure = jobQuery.isError
      ? classifyJobLookupFailure(jobQuery.error)
      : { kind: "deleted" as const, message: "This job was deleted and is no longer available." };
    const isRetryable = failure?.kind === "network" || failure?.kind === "server";
    const heading =
      failure?.kind === "network"
        ? "Connection Error"
        : failure?.kind === "unauthorized"
          ? "Access Restricted"
          : failure?.kind === "server"
            ? "Could Not Load Job"
            : "Job Unavailable";
    return (
      <SafeAreaView style={styles.stateCenter}>
        <Ionicons
          name={failure?.kind === "network" ? "cloud-offline-outline" : "alert-circle-outline"}
          size={56}
          color="#DC2626"
        />
        <Text style={styles.errorHeading}>{heading}</Text>
        <Text style={styles.errorSubtext}>
          {failure?.message || "This job was deleted and is no longer available."}
        </Text>
        {isRetryable ? (
          <Pressable
            style={[styles.errorBackBtn, { marginBottom: 8 }]}
            onPress={() => void jobQuery.refetch()}
          >
            <Ionicons name="refresh" size={18} color="#FFFFFF" />
            <Text style={styles.errorBackBtnText}>Try Again</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={styles.errorBackBtn}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/find-work");
          }}
        >
          <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
          <Text style={styles.errorBackBtnText}>Go to Jobs</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (job.status === "DELETED") {
    const isOwner = Boolean(
      effectiveUserId &&
      job.ownerId &&
      String(effectiveUserId).trim().toLowerCase() === String(job.ownerId).trim().toLowerCase()
    );
    return (
      <SafeAreaView style={styles.stateCenter}>
        <Ionicons name="trash-outline" size={56} color="#DC2626" />
        <Text style={styles.errorHeading}>Job Unavailable</Text>
        <Text style={styles.errorSubtext}>
          {isOwner
            ? "You deleted this job listing. It is permanently removed from active listings and is unavailable."
            : "This job was deleted by the employer and is no longer available."}
        </Text>
        <Pressable
          style={styles.errorBackBtn}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace(isOwner ? "/activity" : "/find-work");
          }}
        >
          <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
          <Text style={styles.errorBackBtnText}>
            {isOwner ? "Back to My Jobs" : "Find Other Jobs"}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const isV2Job = Boolean(job.schemaVersion === 2 && job.v2);
  const v2 = isV2Job ? job.v2! : null;
  const v2SubDef = v2 ? getSubcategoryDefinition(v2.subcategoryId) : null;

  const rawV2Title = v2 ? v2.presentation.title : "";
  const cleanV2Title = rawV2Title
    ? rawV2Title
        .replace(/\s*\(\d+\s*(?:students?|విద్యార్థులు|छात्र)\)\s*$/i, "")
        .replace(/\s*\(\d+\)\s*$/, "")
        .trim()
    : "";
  const displayTitle = v2
    ? (job.customTitle?.trim() || cleanV2Title || job.roleName || "Work Opportunity")
    : sanitizeTitleWithoutSubject(
        job.customTitle || job.title,
        job.roleName || "Work Opportunity"
      );
  const categoryLabel = v2
    ? (v2SubDef ? getLocalizedText(v2SubDef.name, appLanguage) : job.categoryName || "General work")
    : (job.categoryName || "General work");
  const roleLabel = job.roleName || categoryLabel || "this job";

  // Date and duration calculations
  const startDateDetails = getDateDetails(job.startsAt);
  const endDateDetails = job.endsAt ? getDateDetails(job.endsAt) : null;
  const isMultiDay = Boolean(job.duration === "few" && job.endsAt);

  // Timing Formatting (uses authoritative stored times without fabricated fallbacks)
  const scheduleDisplay = formatJobScheduleTime({
    startTime: job.startTime,
    endTime: job.endTime,
    hours: job.hours,
    timingMode: v2?.schedule?.timingMode,
    timeSlots: v2?.schedule?.timeSlots,
  });
  // Experience level
  const matchedExp =
    dynamicExperienceOptions.find((o) => o.value === job.experience) ||
    (job.experience === "expert"
      ? { badge: "Expert", label: "3+ Years", icon: "👑" }
      : job.experience === "some"
      ? { badge: "Experienced", label: "1–2 Years", icon: "⚡" }
      : { badge: "Any Level", label: "Fresher / Any", icon: "🌱" });
  const experienceDisplay = v2
    ? v2.preferences.experienceLevel === "any"
      ? "Fresher / Any"
      : getOptionLabel("tutorExperienceLevels", v2.preferences.experienceLevel, appLanguage)
    : matchedExp.label;

  // Wage & Compensation
  const wagePerUnit = Math.round(job.payPaise / 100).toLocaleString("en-IN");
  const payDisplay = v2
    ? formatCompensationLabel(v2.compensation, appLanguage)
    : job.payPaise <= 100
      ? "Negotiable"
      : `₹${wagePerUnit} / ${job.payUnit}`;
  const payWhenMap: Record<string, string> = {
    after: "Paid upon completion",
    daily: "Paid same day / daily",
    weekly: "Paid weekly",
    monthly: "Paid monthly at month end",
  };
  const payScheduleText = payWhenMap[job.paidWhen || "after"] || "Paid upon completion";

  const totalWorkers = Math.max(1, job.workers || 1);
  const acceptedWorkers = Math.min(
    totalWorkers,
    Math.max(0, job.acceptedCount ?? (totalWorkers - (job.remainingWorkers ?? totalWorkers))),
  );
  const remainingWorkers = Math.max(0, totalWorkers - acceptedWorkers);
  const memberProgressPercent = Math.min(100, Math.max(0, (acceptedWorkers / totalWorkers) * 100));
  const extrasList = Array.isArray(job.extras) ? job.extras : [];
  const applicantsList = Array.isArray(job.applicants) ? job.applicants : [];
  const applicantsCount = job.applicantCount || applicantsList.length || 0;
  const hasActiveApplication = ["PENDING", "ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(job.myApplication?.status || "");
  const isStopped = job.status === "PAUSED";
  const isFilled = job.status === "FILLED" || remainingWorkers === 0;
  const isCompletedJob = job.status?.toUpperCase() === "COMPLETED" ||
    (totalWorkers > 0 && Number(job.completedCount || 0) >= totalWorkers);
  const isClosed = ["CANCELLED", "COMPLETED", "DELETED", "EXPIRED"].includes(job.status);
  const isUnavailable = isStopped || isFilled || isClosed;
  const isOnline = Boolean(
    job.isOnlineOnly ||
    job.v2?.isOnlineOnly ||
    job.area?.toLowerCase().includes("online") || /work mode\s*:\s*online/i.test(job.details || "")
  );
  const rawWorkMode = job.details.match(/work mode\s*:\s*(online|home|center|site|flexible)/i)?.[1]?.toLowerCase();
  const workModeLabel = v2
    ? v2.teachingMode === "online"
      ? "Online Classes"
      : v2.teachingMode === "home_visit"
        ? "Offline (Home Visit)"
        : v2.teachingMode === "tutor_location"
          ? "Offline (Tutor's Place)"
          : v2.teachingMode === "hybrid"
            ? "Hybrid (Online & Offline)"
            : v2.teachingMode === "flexible"
              ? "Online or Offline"
              : formatTeachingModeLabel(v2.teachingMode, appLanguage)
    : isOnline
      ? "Online"
      : rawWorkMode === "center"
        ? "Offline (At Center)"
        : rawWorkMode === "home"
          ? "Offline (Employer's Location)"
          : rawWorkMode === "flexible"
            ? "Online or Offline"
            : "Offline (On Site)";
  const isAcceptedSeeker = ["ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(job.myApplication?.status || "");
  const canViewExactLocation = !isOnline && (isOwner || isAcceptedSeeker);
  const hasDestination = hasExactCoords || Boolean(job.address?.trim());
  const canNavigateToWorksite = !isOwner && !isOnline &&
    ["ACCEPTED", "IN_PROGRESS"].includes(job.myApplication?.status || "") && hasDestination;

  const overviewDetails = isV2Job ? { attributes: [], description: "" } : getJobOverviewDetails(job.details);
  const v2ScheduleGrid = (() => {
    if (!v2) return null;
    const s = v2.schedule;
    const startMap: Record<string, string> = {
      immediately: "Immediately",
      this_week: "This week",
      specific_date: startDateDetails.fullDate,
      after_demo: "After demo",
      flexible: "Flexible start",
    };
    const startText = startMap[s.startPolicy] || startDateDetails.fullDate;

    const scheduleText = formatJobScheduleTime({
      startTime: s.startTime ?? job.startTime,
      endTime: s.endTime ?? job.endTime,
      hours: job.hours,
      timingMode: s.timingMode,
      timeSlots: s.timeSlots,
    });
    const timeText = scheduleText.label;

    const isOneTime = s.durationType === "one_time" || s.daysMode === "single_session";
    const frequencyText = isOneTime
      ? "One-time session"
      : `${s.sessionsPerWeek} ${s.sessionsPerWeek === 1 ? "day" : "days"} / week`;

    const durationText =
      s.durationType === "ongoing"
        ? "Ongoing"
        : s.durationType === "short_term" && s.periodMonths
          ? `${s.periodMonths} ${s.periodMonths === 1 ? "month" : "months"}`
          : s.durationType === "monthly"
            ? "Monthly"
            : null;

    const isFlexibleDays = !isOneTime && s.daysMode === "flexible";
    const activeDays = new Set(s.daysOfWeek || []);

    return {
      startText,
      timeText,
      frequencyText,
      durationText,
      isOneTime,
      isFlexibleDays,
      activeDays,
    };
  })();

  const v2DemoItems = (() => {
    if (!v2) return [];
    const d = v2.demo;
    if (!d.offered) return [{ icon: "play-circle-outline" as const, text: "Direct start (no demo)" }];
    const items: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [];
    if (d.feeMode === "free") {
      items.push({ icon: "checkmark-circle-outline", text: "Free demo" });
    } else if (d.feeMode === "discuss") {
      items.push({ icon: "chatbubble-ellipses-outline", text: "Demo fee discussed" });
    } else if (d.feeMode === "adjustable_if_hired") {
      items.push({ icon: "cash-outline", text: `₹${Math.round(d.feePaise / 100).toLocaleString("en-IN")} demo (adjusted in fee)` });
    } else {
      items.push({ icon: "cash-outline", text: `Paid demo (₹${Math.round(d.feePaise / 100).toLocaleString("en-IN")})` });
    }
    items.push({
      icon: "time-outline",
      text: d.durationFlexible ? "Flexible duration" : `${d.durationMinutes} min`,
    });
    return items;
  })();
  const totalStudentsV2 = v2
    ? v2.requirementGroups.reduce((acc, g) => acc + Math.max(1, g.studentCount), 0)
    : 0;
  const hasV2Preferences = Boolean(
    v2 &&
      (v2.preferences.preferredLanguages.length > 0 ||
        v2.preferences.tutorGenderPreference !== "any" ||
        v2.extras.length > 0)
  );
  const aboutTileWidth = getGridItemWidth(
    aboutGridWidth,
    160,
    9,
    3,
    overviewDetails.attributes.length,
  );
  const approximateDistance = formatApproximateDistance(job.distanceKm);
  const hasProviderRating = typeof job.ownerRating === "number" && job.ownerRating > 0;
  const handleOverviewScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (mapZoomAnimated.current || mapTopInScroll.current === null || scrollViewportHeight.current === 0) return;
    const scrollY = event.nativeEvent.contentOffset.y;
    const mapTop = mapTopInScroll.current;
    const mapBottom = mapTop + mapPreviewHeight;
    const viewportBottom = scrollY + scrollViewportHeight.current;
    if (viewportBottom <= mapTop || scrollY >= mapBottom) return;

    mapZoomAnimated.current = true;
    setMapHasEnteredView(true);
    if (Platform.OS !== "web" && hasMapCenter) {
      mapViewRef.current?.animateToRegion({
        latitude: mapLatitude!,
        longitude: mapLongitude!,
        latitudeDelta: 0.16,
        longitudeDelta: 0.16,
      }, 900);
    }
  };

  return (
    <View style={styles.screen}>
      <LinearGradient
        pointerEvents="none"
        colors={[theme.emeraldDark, "#0B6046", theme.canvas]}
        locations={[0, 0.42, 1]}
        style={[styles.topPageGradient, { height: Math.round(windowHeight * 0.3) }]}
      />
      <View style={{ height: insets.top, backgroundColor: "transparent" }} />
      <PageTransition skipAnimation={skipMountAnimation} style={{ flex: 1 }}>
        {/* ── 1. CLEAN APP HEADER ── */}
        <View style={styles.topNav}>
          <Pressable
            style={styles.navRoundBtn}
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace("/find-work");
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </Pressable>

          <View style={styles.navCenter}>
            <Text style={styles.navTitle}>Job details</Text>
          </View>

          <View style={{ width: 36, alignItems: "flex-end" }}>
            <Pressable
              style={styles.navRoundBtn}
              onPress={handleShare}
              accessibilityRole="button"
              accessibilityLabel="Share"
              hitSlop={8}
            >
              <Ionicons name="share-social-outline" size={19} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        {/* ── Floating Toast ── */}
        {toastMessage && (
          <Animated.View
            style={[
              styles.toastBox,
              {
                opacity: toastAnim,
                transform: [
                  {
                    translateY: toastAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-12, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Ionicons name="checkmark-circle" size={18} color="#10B981" />
            <Text style={styles.toastText}>{toastMessage}</Text>
          </Animated.View>
        )}

        {/* ── JOB OVERVIEW ── */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.scrollContainer}
          contentContainerStyle={[styles.overviewContent, { paddingBottom: Math.max(insets.bottom, 16) + 70 }]}
          showsVerticalScrollIndicator={false}
          onLayout={(event) => { scrollViewportHeight.current = event.nativeEvent.layout.height; }}
          onScroll={handleOverviewScroll}
          scrollEventThrottle={16}
        >
          {job.status === "PENDING_REVIEW" ? (
            <View style={styles.pendingReviewBanner}>
              <Ionicons name="shield-half-outline" size={16} color="#B45309" />
              <Text style={styles.pendingReviewText}>
                Under safety review — visible only to you until verified.
              </Text>
            </View>
          ) : null}

          {/* ── 1. REAL-LIFE JOB CARD (HERO + PAY + HIGHLIGHTS + POSTED BY) ── */}
          <View style={styles.jobHeroCard}>
            <View style={styles.heroTopMeta}>
              <View style={styles.heroCategoryPill}>
                <Text style={styles.heroCategoryPillText} numberOfLines={1}>{categoryLabel}</Text>
              </View>
              <View style={styles.heroMetaRight}>
                {job.createdAt ? (
                  <Text style={styles.heroPostedTime}>{formatRelativeTime(job.createdAt)}</Text>
                ) : null}
                <View style={[styles.statusPill, isCompletedJob ? styles.statusPillCompleted : isStopped ? styles.statusPillPaused : isFilled || isClosed ? styles.statusPillClosed : styles.statusPillOpen]}>
                  <View style={[styles.statusDot, isCompletedJob ? styles.statusDotCompleted : isStopped ? styles.statusDotPaused : isFilled || isClosed ? styles.statusDotClosed : styles.statusDotOpen]} />
                  <Text style={[styles.statusText, isCompletedJob ? styles.statusTextCompleted : isStopped ? styles.statusTextPaused : isFilled || isClosed ? styles.statusTextClosed : styles.statusTextOpen]}>
                    {isCompletedJob ? "Completed" : isStopped ? "Paused" : isFilled ? "Filled" : isClosed ? "Closed" : "Open"}
                  </Text>
                </View>
              </View>
            </View>

            <Text style={styles.heroTitle}>{displayTitle}</Text>

            <View style={styles.heroTagsRow}>
              <View style={[styles.heroTag, isOnline ? styles.heroTagOnline : styles.heroTagOffline]}>
                <Ionicons
                  name={isOnline ? "videocam-outline" : v2?.teachingMode === "hybrid" ? "layers-outline" : "home-outline"}
                  size={12}
                  color={isOnline ? theme.blueAccent : theme.emeraldDark}
                />
                <Text style={[styles.heroTagText, isOnline ? styles.heroTagTextOnline : styles.heroTagTextOffline]}>
                  {workModeLabel}
                </Text>
              </View>
              {!isOnline && job.area ? (
                <View style={styles.heroTag}>
                  <Ionicons name="location-outline" size={12} color={theme.slate} />
                  <Text style={styles.heroTagText} numberOfLines={1}>
                    {job.area}
                  </Text>
                </View>
              ) : null}
              {!isOnline && approximateDistance ? (
                <View style={styles.heroTag}>
                  <Ionicons name="navigate-outline" size={12} color={theme.slate} />
                  <Text style={styles.heroTagText}>
                    {approximateDistance.replace("About ", "")}
                  </Text>
                </View>
              ) : null}
            </View>

            <LinearGradient
              colors={["#0C5B42", "#06402E"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroPayStrip}
            >
              <View style={styles.heroPayLeft}>
                <Text style={styles.heroPayLabel}>PAY</Text>
                <Text style={styles.heroPayValue}>{payDisplay}</Text>
              </View>
              <View style={styles.heroPaySchedulePill}>
                <Ionicons name="wallet-outline" size={13} color="#FFFFFF" />
                <Text style={styles.heroPayScheduleText}>{payScheduleText}</Text>
              </View>
            </LinearGradient>

            <View style={styles.providerRow}>
              <Pressable
                style={styles.providerProfileButton}
                onPress={() => router.push({ pathname: "/profile/[id]", params: { id: job.ownerId, jobId: job.id } })}
                accessibilityRole="button"
                accessibilityLabel={`View ${job.ownerName || "provider"}'s profile`}
                hitSlop={4}
              >
                <View style={styles.providerAvatarWrap}>
                  <View style={styles.providerAvatar}>
                    {job.ownerPhotoUrl ? (
                      <AppImage source={{ uri: job.ownerPhotoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    ) : (
                      <Text style={styles.providerInitial}>{(job.ownerName || "P").trim().charAt(0).toUpperCase()}</Text>
                    )}
                  </View>
                  {job.ownerVerified ? (
                    <View style={styles.phoneVerifiedBadge} accessible accessibilityLabel="Phone verified">
                      <Ionicons name="call" size={9} color="#FFFFFF" />
                      <View style={styles.phoneVerifiedTick}>
                        <Ionicons name="checkmark" size={7} color="#FFFFFF" />
                      </View>
                    </View>
                  ) : null}
                </View>
                <View style={styles.providerIdentity}>
                  <Text style={styles.providerName} numberOfLines={1}>{job.ownerName || "Provider"}</Text>
                  <View style={styles.providerRatingLine}>
                    <Ionicons name={hasProviderRating ? "star" : "star-outline"} size={12} color={hasProviderRating ? theme.gold : theme.faint} />
                    <Text style={styles.providerRatingText}>{hasProviderRating ? job.ownerRating!.toFixed(1) : "New provider"}</Text>
                    {hasProviderRating && job.ownerReviewsCount ? <Text style={styles.providerReviewText}>({job.ownerReviewsCount} reviews)</Text> : null}
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={14} color={theme.faint} />
              </Pressable>
              {!isOwner && job.ownerPhone ? (
                <Pressable style={styles.providerCallButton} onPress={() => handleCall(job.ownerPhone)} accessibilityRole="button" accessibilityLabel="Call provider">
                  <Ionicons name="call-outline" size={16} color={theme.emeraldDark} />
                  <Text style={styles.providerCallText}>Call</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* ── 2. REQUIREMENTS & SCOPE (SINGLE SOURCE OF TRUTH: V2 OR V1) ── */}
          {v2 ? (
            <View style={styles.cardShell}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardSectionEyebrow}>REQUIREMENTS & SCOPE</Text>
                {totalStudentsV2 > 0 ? (
                  <View style={styles.cardHeaderBadge}>
                    <Text style={styles.cardHeaderBadgeText}>
                      {totalStudentsV2} {totalStudentsV2 === 1 ? "student" : "students"}
                    </Text>
                  </View>
                ) : null}
              </View>

              {v2.requirementGroups.map((g, idx) => {
                const levelChips: string[] = [];
                const cIds = g.classIds?.length ? g.classIds : g.classId ? [g.classId] : [];
                if (cIds.length > 0) {
                  cIds.forEach((cid) => levelChips.push(getOptionLabel("schoolClasses", cid, appLanguage, true)));
                }
                if (g.courseId) levelChips.push(getOptionLabel("collegeCourses", g.courseId, appLanguage));
                if (g.branchId) levelChips.push(getOptionLabel("collegeBranches", g.branchId, appLanguage));
                if (g.yearSemesterId) levelChips.push(getOptionLabel("collegeYears", g.yearSemesterId, appLanguage));
                if (g.examId) levelChips.push(getOptionLabel("competitiveExams", g.examId, appLanguage));

                const boardChips: string[] = [];
                if (g.boardId) {
                  const b = getOptionLabel("schoolBoards", g.boardId, appLanguage, true);
                  boardChips.push(g.boardState ? `${b} (${g.boardState})` : b);
                }
                if (g.streamId) boardChips.push(getOptionLabel("schoolStreams", g.streamId, appLanguage, true));

                const subjList = g.allSubjects
                  ? ["All subjects"]
                  : g.subjectIds.map((sid) =>
                      getOptionLabel(
                        v2.subcategoryId === "school-tuition"
                          ? "schoolSubjects"
                          : v2.subcategoryId === "college-tuition"
                            ? "collegeSubjects"
                            : "competitiveExamSubjects",
                        sid,
                        appLanguage,
                        true,
                      ),
                    );
                const topicList = g.topicIds.map((tid) =>
                  getOptionLabel(
                    v2.subcategoryId === "computer-it-courses"
                      ? "computerTopics"
                      : v2.subcategoryId === "vocational-skills"
                        ? "vocationalSkills"
                        : "languagesCreativeTopics",
                    tid,
                    appLanguage,
                  ),
                );
                const focusItems = [...subjList, ...topicList];

                return (
                  <View
                    key={g.id || idx}
                    style={styles.scheduleGridCard}
                  >
                    <View style={styles.reqGroupBanner}>
                      <Ionicons name="school-outline" size={14} color={theme.emeraldDark} />
                      <Text style={styles.reqGroupTitle}>
                        {v2.requirementGroups.length > 1 ? `Group ${idx + 1} · ` : ""}
                        {g.studentCount} {g.studentCount === 1 ? "Student" : "Students"}
                      </Text>
                    </View>

                    {levelChips.length > 0 || boardChips.length > 0 ? (
                      <View style={styles.scheduleGridRow}>
                        {levelChips.length > 0 ? (
                          <View style={styles.scheduleGridCell}>
                            <Text style={styles.scheduleCellLabel}>LEVEL</Text>
                            <View style={styles.reqTagsWrap}>
                              {levelChips.map((c, cIdx) => (
                                <View key={`lvl-${cIdx}`} style={styles.reqTagPill}>
                                  <Text style={styles.reqTagPillText}>{c}</Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        ) : null}
                        {levelChips.length > 0 && boardChips.length > 0 ? (
                          <View style={styles.scheduleGridVDivider} />
                        ) : null}
                        {boardChips.length > 0 ? (
                          <View style={styles.scheduleGridCell}>
                            <Text style={styles.scheduleCellLabel}>BOARD / STREAM</Text>
                            <View style={styles.reqTagsWrap}>
                              {boardChips.map((b, bIdx) => (
                                <View key={`brd-${bIdx}`} style={styles.reqTagPill}>
                                  <Text style={styles.reqTagPillText}>{b}</Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {focusItems.length > 0 ? (
                      <>
                        {levelChips.length > 0 || boardChips.length > 0 ? (
                          <View style={styles.scheduleGridHDivider} />
                        ) : null}
                        <View style={styles.scheduleDaysSection}>
                          <Text style={styles.scheduleCellLabel}>
                            {subjList.length > 0 ? "SUBJECTS TO TEACH" : "TOPICS / SKILLS"}
                          </Text>
                          <View style={styles.reqTagsWrap}>
                            {focusItems.map((subj, sIdx) => (
                              <View key={`subj-${sIdx}`} style={styles.reqSubjectPill}>
                                <Text style={styles.reqSubjectPillText}>{subj}</Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      </>
                    ) : null}

                    {g.notes ? (
                      <>
                        <View style={styles.scheduleGridHDivider} />
                        <View style={styles.scheduleDaysSection}>
                          <Text style={styles.scheduleCellLabel}>GROUP NOTES</Text>
                          <Text style={styles.reqGroupNoteText}>{g.notes}</Text>
                        </View>
                      </>
                    ) : null}
                  </View>
                );
              })}

              {v2.tutorArrangement.totalTutorsNeeded > 1 && v2.tutorArrangement.assignments.length > 0 ? (
                <View style={styles.aboutDividerTop}>
                  <Text style={styles.cardSubEyebrow}>ROLE BREAKDOWN</Text>
                  <View style={styles.reqAssignmentsList}>
                    {v2.tutorArrangement.assignments.map((a) => (
                      <View key={a.id} style={styles.reqAssignmentRow}>
                        <Text style={styles.reqAssignmentTitle}>{a.title}</Text>
                        <View style={styles.reqAssignmentCountPill}>
                          <Text style={styles.reqAssignmentCountText}>
                            {a.requiredTutors} {a.requiredTutors === 1 ? "tutor" : "tutors"}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {hasV2Preferences ? (
                <View style={styles.scheduleGridCard}>
                  {v2.preferences.tutorGenderPreference !== "any" || v2.preferences.preferredLanguages.length > 0 ? (
                    <View style={styles.scheduleGridRow}>
                      {v2.preferences.tutorGenderPreference !== "any" ? (
                        <View style={styles.scheduleGridCell}>
                          <Text style={styles.scheduleCellLabel}>GENDER</Text>
                          <Text style={styles.scheduleCellValue}>
                            {getOptionLabel("tutorGenders", v2.preferences.tutorGenderPreference, appLanguage)}
                          </Text>
                        </View>
                      ) : null}
                      {v2.preferences.tutorGenderPreference !== "any" && v2.preferences.preferredLanguages.length > 0 ? (
                        <View style={styles.scheduleGridVDivider} />
                      ) : null}
                      {v2.preferences.preferredLanguages.length > 0 ? (
                        <View style={styles.scheduleGridCell}>
                          <Text style={styles.scheduleCellLabel}>LANGUAGES</Text>
                          <View style={styles.reqTagsWrap}>
                            {v2.preferences.preferredLanguages.map((langId) => (
                              <View key={langId} style={styles.reqTagPill}>
                                <Text style={styles.reqTagPillText}>
                                  {getOptionLabel("preferredLanguages", langId, appLanguage)}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {v2.extras.length > 0 ? (
                    <>
                      {v2.preferences.tutorGenderPreference !== "any" || v2.preferences.preferredLanguages.length > 0 ? (
                        <View style={styles.scheduleGridHDivider} />
                      ) : null}
                      <View style={styles.scheduleDaysSection}>
                        <Text style={styles.scheduleCellLabel}>WHAT’S INCLUDED</Text>
                        <View style={styles.reqTagsWrap}>
                          {v2.extras.map((ext) => (
                            <View key={ext} style={styles.extraChip}>
                              <Ionicons name="checkmark-circle-outline" size={14} color={theme.emeraldDark} />
                              <Text style={styles.extraChipText}>
                                {getOptionLabel("requirementExtras", ext, appLanguage)}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    </>
                  ) : null}
                </View>
              ) : null}

              {v2.additionalNotes?.trim() ? (
                <View style={styles.aboutDividerTop}>
                  <Text style={styles.cardSubEyebrow}>ADDITIONAL NOTES</Text>
                  <View style={[styles.descriptionBubble, { marginTop: 8 }]}>
                    <Text style={styles.descriptionText}>{v2.additionalNotes.trim()}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : (
            overviewDetails.description || overviewDetails.attributes.length || extrasList.length ? (
              <View style={styles.cardShell}>
                <Text style={styles.cardSectionEyebrow}>ABOUT THIS JOB</Text>

                {overviewDetails.attributes.length ? (
                  <View
                    style={styles.aboutDetailsGrid}
                    onLayout={(event) => {
                      const width = event.nativeEvent.layout.width;
                      setAboutGridWidth((current) => Math.abs(current - width) > 1 ? width : current);
                    }}
                  >
                    {overviewDetails.attributes.map((item) => (
                      <View
                        key={`${item.label}-${item.value}`}
                        style={[
                          styles.aboutDetailTile,
                          aboutTileWidth ? { width: aboutTileWidth } : null,
                          overviewDetails.attributes.length === 1 && styles.aboutDetailTileWide,
                        ]}
                      >
                        <View style={styles.aboutTileIconRing}>
                          <Ionicons name={getRequirementIcon(item.label)} size={15} color={theme.emeraldDark} />
                        </View>
                        <View style={styles.aboutTileContent}>
                          <Text style={styles.requirementLabel}>{item.label}</Text>
                          <Text style={styles.requirementValue}>{item.value}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}

                {overviewDetails.description ? (
                  <View style={overviewDetails.attributes.length ? styles.aboutDividerTop : undefined}>
                    {overviewDetails.attributes.length ? (
                      <Text style={[styles.cardSubEyebrow, { marginBottom: 8 }]}>DESCRIPTION</Text>
                    ) : null}
                    <View style={styles.descriptionBubble}>
                      <Text style={styles.descriptionText}>{overviewDetails.description}</Text>
                    </View>
                  </View>
                ) : null}

                {extrasList.length ? (
                  <View style={(overviewDetails.attributes.length || overviewDetails.description) ? styles.aboutDividerTop : undefined}>
                    <Text style={[styles.cardSubEyebrow, { marginBottom: 8 }]}>WHAT’S INCLUDED</Text>
                    <View style={styles.extrasWrap}>
                      {extrasList.map((item, index) => (
                        <View key={`${item}-${index}`} style={styles.extraChip}>
                          <Ionicons name="checkmark-circle-outline" size={14} color={theme.emeraldDark} />
                          <Text style={styles.extraChipText}>{item}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null
          )}

          {/* ── 3. JOB OVERVIEW SPECS CARD (BALANCED FULL-WIDTH LAYOUT) ── */}
          <View style={styles.cardShell}>
            <Text style={styles.cardSectionEyebrow}>JOB OVERVIEW</Text>

            {/* Full-width Schedule Block */}
            <View style={styles.overviewBlock}>
              <View style={styles.overviewBlockLabelRow}>
                <Ionicons name="calendar-outline" size={14} color={theme.emeraldDark} />
                <Text style={styles.overviewBlockLabel}>Schedule</Text>
              </View>
              {v2 && v2ScheduleGrid ? (
                <View style={styles.scheduleGridCard}>
                  <View style={styles.scheduleGridRow}>
                    <View style={styles.scheduleGridCell}>
                      <Text style={styles.scheduleCellLabel}>START</Text>
                      <Text style={styles.scheduleCellValue}>{v2ScheduleGrid.startText}</Text>
                    </View>
                    <View style={styles.scheduleGridVDivider} />
                    <View style={styles.scheduleGridCell}>
                      <Text style={styles.scheduleCellLabel}>TIMING</Text>
                      <Text style={styles.scheduleCellValue}>{v2ScheduleGrid.timeText}</Text>
                    </View>
                  </View>

                  <View style={styles.scheduleGridHDivider} />

                  <View style={styles.scheduleGridRow}>
                    <View style={styles.scheduleGridCell}>
                      <Text style={styles.scheduleCellLabel}>FREQUENCY</Text>
                      <Text style={styles.scheduleCellValue}>{v2ScheduleGrid.frequencyText}</Text>
                    </View>
                    {v2ScheduleGrid.durationText ? (
                      <>
                        <View style={styles.scheduleGridVDivider} />
                        <View style={styles.scheduleGridCell}>
                          <Text style={styles.scheduleCellLabel}>DURATION</Text>
                          <Text style={styles.scheduleCellValue}>{v2ScheduleGrid.durationText}</Text>
                        </View>
                      </>
                    ) : null}
                  </View>

                  {!v2ScheduleGrid.isOneTime ? (
                    <>
                      <View style={styles.scheduleGridHDivider} />
                      <View style={styles.scheduleDaysSection}>
                        <Text style={styles.scheduleCellLabel}>DAYS OF WEEK</Text>
                        {v2ScheduleGrid.isFlexibleDays ? (
                          <Text style={styles.scheduleCellValue}>Flexible days</Text>
                        ) : (
                          <View style={styles.scheduleDaysStrip}>
                            {(
                              [
                                { key: "mon", label: "Mon" },
                                { key: "tue", label: "Tue" },
                                { key: "wed", label: "Wed" },
                                { key: "thu", label: "Thu" },
                                { key: "fri", label: "Fri" },
                                { key: "sat", label: "Sat" },
                                { key: "sun", label: "Sun" },
                              ] as const
                            ).map((d) => {
                              const active = v2ScheduleGrid.activeDays.has(d.key);
                              return (
                                <View
                                  key={d.key}
                                  style={[
                                    styles.scheduleDayPill,
                                    active ? styles.scheduleDayPillActive : styles.scheduleDayPillInactive,
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.scheduleDayText,
                                      active ? styles.scheduleDayTextActive : styles.scheduleDayTextInactive,
                                    ]}
                                  >
                                    {d.label}
                                  </Text>
                                </View>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    </>
                  ) : null}
                </View>
              ) : (
                <View style={styles.scheduleGridCard}>
                  <View style={styles.scheduleGridRow}>
                    <View style={styles.scheduleGridCell}>
                      <Text style={styles.scheduleCellLabel}>DATE</Text>
                      <Text style={styles.scheduleCellValue}>{startDateDetails.fullDate}</Text>
                      {isMultiDay && endDateDetails ? (
                        <Text style={styles.scheduleCellSub}>Until {endDateDetails.fullDate}</Text>
                      ) : null}
                    </View>
                    <View style={styles.scheduleGridVDivider} />
                    <View style={styles.scheduleGridCell}>
                      <Text style={styles.scheduleCellLabel}>TIMING</Text>
                      <Text style={styles.scheduleCellValue}>
                        {scheduleDisplay.label}
                      </Text>
                    </View>
                  </View>
                </View>
              )}
            </View>

            {/* Full-width Openings Progress Block */}
            <View style={styles.openingsBox}>
              <View style={styles.specRowInline}>
                <View style={styles.overviewBlockLabelRow}>
                  <Ionicons name="people-outline" size={14} color={theme.emeraldDark} />
                  <Text style={styles.overviewBlockLabel}>Openings</Text>
                </View>
                <Text style={styles.specInlineCount}>{acceptedWorkers} of {totalWorkers} accepted</Text>
              </View>
              <View style={styles.memberProgressTrack}>
                <View style={[styles.memberProgressFill, { width: `${memberProgressPercent}%` }]} />
              </View>
              <Text style={styles.specSubValue}>
                {remainingWorkers > 0 ? `${remainingWorkers} ${remainingWorkers === 1 ? "spot" : "spots"} remaining` : "All spots filled"}
              </Text>
            </View>

            {/* 2-Column Experience & Demo/Shift Grid */}
            <View style={styles.scheduleGridCard}>
              <View style={styles.scheduleGridRow}>
                <View style={styles.scheduleGridCell}>
                  <View style={styles.overviewCellHeader}>
                    <Ionicons name="sparkles-outline" size={12} color={theme.emeraldDark} />
                    <Text style={styles.scheduleCellLabel}>EXPERIENCE</Text>
                  </View>
                  <Text style={styles.scheduleCellValue}>{experienceDisplay}</Text>
                </View>
                <View style={styles.scheduleGridVDivider} />
                <View style={styles.scheduleGridCell}>
                  <View style={styles.overviewCellHeader}>
                    <Ionicons name={v2 ? "play-circle-outline" : "hourglass-outline"} size={12} color={theme.emeraldDark} />
                    <Text style={styles.scheduleCellLabel}>{v2 ? "DEMO CLASS" : "SHIFT"}</Text>
                  </View>
                  {v2 ? (
                    <>
                      <Text style={styles.scheduleCellValue}>{v2DemoItems[0]?.text || "Direct start"}</Text>
                      {v2DemoItems[1] ? (
                        <Text style={styles.scheduleCellSub}>{v2DemoItems[1].text}</Text>
                      ) : null}
                    </>
                  ) : (
                    <Text style={styles.scheduleCellValue}>{calculateShiftDuration(job.startTime, job.endTime)}</Text>
                  )}
                </View>
              </View>
            </View>
          </View>

          {/* ── 4. LOCATION & MAP CARD ── */}
          <View style={styles.cardShell}>
            <Text style={styles.cardSectionEyebrow}>LOCATION</Text>
            {!isOnline ? (
              <View
                ref={mapFrameRef}
                style={[styles.areaMapFrame, { height: mapPreviewHeight }]}
                onLayout={() => {
                  mapFrameRef.current?.measureLayout(
                    scrollViewRef.current as any,
                    (_x, y) => { mapTopInScroll.current = y; },
                    () => {},
                  );
                }}
                accessibilityLabel={`Approximate map area for ${job.area}. No exact worksite pin is shown.`}
              >
                {Platform.OS === "web" && webMapUrl ? (
                  <>
                    {React.createElement("iframe" as any, {
                      key: `map-${mapResourceKey}`,
                      title: `Approximate map of ${job.area || "work area"}`,
                      src: webMapUrl,
                      loading: "lazy",
                      onLoad: () => setMapIsReady(true),
                      referrerPolicy: "no-referrer",
                      style: {
                        position: "absolute", inset: 0, width: "100%", height: "100%", border: 0,
                        transform: mapHasEnteredView ? "scale(1.18)" : "scale(1)",
                        transition: "transform 900ms cubic-bezier(0.2, 0.75, 0.25, 1)",
                      },
                    })}
                    <View pointerEvents="none" style={styles.webMapAreaHighlight}>
                      <View style={[styles.webMapAreaRing, { width: mapPreviewCircleSize, height: mapPreviewCircleSize, borderRadius: mapPreviewCircleSize / 2 }]} />
                    </View>
                  </>
                ) : Platform.OS !== "web" && hasMapCenter ? (
                  <UniversalMap
                    key={`map-${mapResourceKey}`}
                    ref={mapViewRef}
                    latitude={mapLatitude!}
                    longitude={mapLongitude!}
                    locality={job.area || "Work area"}
                    radiusKm={APPROXIMATE_RADIUS_KM}
                    fitRadiusToView
                    interactive={false}
                    style={StyleSheet.absoluteFill}
                  />
                ) : (
                  <View style={styles.areaMapFallback}>
                    <Ionicons name="map-outline" size={26} color={theme.emeraldDark} />
                    <Text style={styles.areaMapFallbackText}>{job.area || "Work area"}</Text>
                    <Text style={styles.areaMapFallbackHint}>
                      {areaMapQuery.isFetching ? "Loading area map…" : "Map preview unavailable"}
                    </Text>
                  </View>
                )}
                {showMapLoadingSkeleton ? (
                  <View pointerEvents="none" style={styles.mapLoadingOverlay}>
                    <Skeleton width="100%" height={mapPreviewHeight} borderRadius={16} />
                  </View>
                ) : null}
                {hasMapCenter ? (
                  <Pressable
                    style={styles.mapExpandButton}
                    onPress={() => setMapFullScreenOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Open approximate area map full screen"
                    hitSlop={6}
                  >
                    <Ionicons name="expand-outline" size={17} color={theme.emeraldDark} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {isOnline ? (
              <View style={styles.scheduleGridCard}>
                <View style={styles.scheduleGridRow}>
                  <View style={styles.scheduleGridCell}>
                    <Text style={styles.scheduleCellLabel}>WORK MODE</Text>
                    <Text style={styles.scheduleCellValue}>Online / Remote</Text>
                  </View>
                  <View style={styles.scheduleGridVDivider} />
                  <View style={styles.scheduleGridCell}>
                    <Text style={styles.scheduleCellLabel}>SESSION DETAILS</Text>
                    <Text style={styles.scheduleCellValue}>Shared after acceptance</Text>
                  </View>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.scheduleGridCard}>
                  <View style={styles.scheduleGridRow}>
                    <View style={styles.scheduleGridCell}>
                      <Text style={styles.scheduleCellLabel}>AREA</Text>
                      <Text style={styles.scheduleCellValue}>
                        {job.area?.trim() || "Worksite area"}
                      </Text>
                    </View>
                    {approximateDistance ? (
                      <>
                        <View style={styles.scheduleGridVDivider} />
                        <View style={styles.scheduleGridCell}>
                          <Text style={styles.scheduleCellLabel}>DISTANCE</Text>
                          <Text style={styles.scheduleCellValue}>
                            {approximateDistance.replace("About ", "")}
                          </Text>
                        </View>
                      </>
                    ) : v2?.location.city?.trim() &&
                      job.area?.trim().toLowerCase() !== v2.location.city.trim().toLowerCase() ? (
                      <>
                        <View style={styles.scheduleGridVDivider} />
                        <View style={styles.scheduleGridCell}>
                          <Text style={styles.scheduleCellLabel}>CITY</Text>
                          <Text style={styles.scheduleCellValue}>
                            {v2.location.city.trim()}
                          </Text>
                        </View>
                      </>
                    ) : null}
                  </View>

                  <View style={styles.scheduleGridHDivider} />

                  {canViewExactLocation ? (
                    <View style={styles.scheduleDaysSection}>
                      <Text style={styles.scheduleCellLabel}>EXACT ADDRESS</Text>
                      <Text style={styles.scheduleCellValue}>
                        {job.address?.trim() ||
                          (hasExactCoords
                            ? "Precise worksite location set"
                            : "Exact address not added yet")}
                      </Text>
                      {v2?.location.landmark?.trim() ? (
                        <Text style={styles.scheduleCellSub}>
                          Landmark: {v2.location.landmark.trim()}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <View style={styles.locationPrivacyRow}>
                      <Ionicons name="shield-checkmark-outline" size={15} color={theme.emeraldDark} />
                      <Text style={styles.locationPrivacyRowText}>
                        Exact address is shared only after your application is accepted.
                      </Text>
                    </View>
                  )}
                </View>

                {canNavigateToWorksite ? (
                  <Pressable
                    style={styles.directionsButton}
                    onPress={() => void handleOpenMaps()}
                    accessibilityRole="button"
                    accessibilityLabel="Open directions to the exact worksite"
                  >
                    <Ionicons name="navigate-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.directionsButtonText}>Open directions</Text>
                    <Ionicons name="arrow-up-right-box" size={14} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </>
            )}
          </View>

          {/* ── 6. SAFETY & REPORT FOOTER ── */}
          {!isOwner ? (
            <Pressable
              style={styles.safetyFooterLink}
              onPress={() => {
                if (isV2Job) {
                  Alert.alert("Report listing", "Submit a safety report for this job?", [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Report",
                      style: "destructive",
                      onPress: () => {
                        void reportJobV2(job.id, { reason: "inappropriate_content" })
                          .then(() => showToast("Listing reported. Our safety team will review it."))
                          .catch((e: any) => Alert.alert("Notice", e?.message || "Already reported."));
                      },
                    },
                  ]);
                } else if (job.ownerId) {
                  router.push({ pathname: "/safety", params: { targetId: job.ownerId } });
                }
              }}
              accessibilityRole="button"
              accessibilityLabel="Report this listing"
            >
              <Ionicons name="flag-outline" size={14} color={theme.muted} />
              <Text style={styles.safetyFooterText}>Report this listing</Text>
            </Pressable>
          ) : null}
        </ScrollView>
        {/* ── 6. STRATEGIC BOTTOM DOCK ── */}
        <View style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {isOwner ? (
            <View style={styles.ownerActionRow}>
              <Pressable
                style={styles.viewAppsButton}
                onPress={() => setApplicationsModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="View Applications"
              >
                <Ionicons name="people" size={17} color="#FFFFFF" />
                <Text style={styles.viewAppsButtonText}>
                  Applications ({applicantsCount})
                </Text>
              </Pressable>

              <Pressable
                style={isCompletedJob ? styles.repostJobButton : styles.editJobButton}
                onPress={isCompletedJob ? handleRepostJob : handleEditJob}
                accessibilityRole="button"
                accessibilityLabel={isCompletedJob ? "Repost Job" : "Edit Job"}
              >
                <Ionicons name={isCompletedJob ? "duplicate-outline" : "create-outline"} size={16} color={isCompletedJob ? "#FFFFFF" : theme.emeraldDark} />
                <Text style={isCompletedJob ? styles.repostJobButtonText : styles.editJobButtonText}>{isCompletedJob ? "Repost Job" : "Edit"}</Text>
              </Pressable>

              <Pressable
                style={styles.deleteJobOwnerBtn}
                onPress={handleDeleteJob}
                accessibilityRole="button"
                accessibilityLabel="Delete Job"
              >
                <Ionicons name="trash-outline" size={17} color="#DC2626" />
              </Pressable>
            </View>
          ) : job?.myApplication && hasActiveApplication ? (
            <View style={styles.workerStatusRow}>
              {job.myApplication.status === "ACCEPTED" || job.myApplication.status === "IN_PROGRESS" ? (
                <View style={styles.appStatusAcceptedBox}>
                  <Ionicons name="checkmark-circle" size={18} color={theme.emeraldDark} />
                  <Text style={styles.appStatusAcceptedText}>{job.myApplication.status === "IN_PROGRESS" ? "Work in progress" : "Application accepted"}</Text>
                </View>
              ) : job.myApplication.status === "PENDING" ? (
                <View style={{ flex: 1, flexDirection: "row", gap: 10 }}>
                  <View style={styles.appStatusPendingBox}>
                    <Ionicons name="time-outline" size={16} color="#B45309" />
                    <Text style={styles.appStatusPendingText}>Under Review</Text>
                  </View>
                  <Pressable
                    style={styles.appWithdrawBtn}
                    onPress={() => {
                      Alert.alert(
                        "Cancel Application?",
                        "Are you sure you want to cancel your application for this job?",
                        [
                          { text: "Keep Application", style: "cancel" },
                          {
                            text: "Yes, Cancel",
                            style: "destructive",
                            onPress: () => setCancellingJobModal(true),
                          },
                        ]
                      );
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel Application"
                  >
                    <Ionicons name="close-circle-outline" size={14} color="#E11D48" />
                    <Text style={styles.appWithdrawText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.appStatusCompletedBox}>
                  <Text style={styles.appStatusCompletedText}>Application Closed</Text>
                </View>
              )}
            </View>
          ) : (
            <Pressable
              style={[
                styles.applyFullButton,
                isUnavailable && styles.applyFullButtonDisabled,
              ]}
              onPress={handleInitiateApply}
              disabled={isUnavailable}
              accessibilityRole="button"
            >
              <Ionicons name="paper-plane" size={17} color="#FFFFFF" />
              <Text style={styles.applyFullButtonText}>
                {isStopped
                  ? "Position On Hold"
                  : isFilled
                  ? "Position Filled"
                  : job.status === "EXPIRED"
                  ? "Applications Closed"
                  : isClosed
                  ? "Applications Closed"
                  : "Apply for this Job"}
              </Text>
            </Pressable>
          )}
        </View>

        <Modal
          visible={mapFullScreenOpen}
          animationType="slide"
          onRequestClose={() => setMapFullScreenOpen(false)}
        >
          <SafeAreaView style={styles.fullMapScreen} edges={["top", "bottom"]}>
            <View style={styles.fullMapHeader}>
              <Pressable
                style={styles.fullMapCloseButton}
                onPress={() => setMapFullScreenOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close full screen map"
                hitSlop={8}
              >
                <Ionicons name="close" size={21} color="#FFFFFF" />
              </Pressable>
              <View style={styles.fullMapHeading}>
                <Text style={styles.fullMapTitle} numberOfLines={1}>{job.area || "Work area"}</Text>
                <Text style={styles.fullMapSubtitle}>
                  {canViewExactLocation ? "Worksite area" : "Approximate area (exact location hidden)"}
                </Text>
              </View>
              <View style={{ width: 40 }} />
            </View>
            <View style={styles.fullMapCanvas}>
              {Platform.OS === "web" && webMapUrl ? (
                <>
                  {React.createElement("iframe" as any, {
                    key: `full-map-${mapResourceKey}`,
                    title: `Full screen approximate map of ${job.area || "work area"}`,
                    src: webMapUrl,
                    loading: "eager",
                    referrerPolicy: "no-referrer",
                    style: { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 },
                  })}
                  <View pointerEvents="none" style={styles.webMapAreaHighlight}>
                    <View style={[styles.webMapAreaRing, { width: fullMapCircleSize, height: fullMapCircleSize, borderRadius: fullMapCircleSize / 2 }]} />
                  </View>
                </>
              ) : (
                <UniversalMap
                  key={`full-map-${mapResourceKey}`}
                  latitude={mapLatitude!}
                  longitude={mapLongitude!}
                  locality={job.area || "Work area"}
                  radiusKm={APPROXIMATE_RADIUS_KM}
                  fitRadiusToView
                  interactive={true}
                  style={StyleSheet.absoluteFill}
                />
              )}
            </View>
          </SafeAreaView>
        </Modal>

        {/* ── APPLICATIONS MODAL ── */}
        <JobApplicationsModal
          visible={applicationsModalVisible}
          jobId={id}
          jobTitle={displayTitle}
          initialApplicants={applicantsList}
          initialApplicantCount={applicantsCount}
          onClose={() => setApplicationsModalVisible(false)}
        />

        {/* ── CANCELLATION MODAL ── */}
        <CancellationModal
          visible={cancellingJobModal}
          title="Cancel Job Application"
          isProvider={false}
          onClose={() => setCancellingJobModal(false)}
          onConfirm={handleCancelApplication}
        />

        {/* ── APPLY PROMPT MODAL ── */}
        <Modal
          visible={applyModalVisible}
          transparent
          statusBarTranslucent
          animationType="fade"
          onRequestClose={() => setApplyModalVisible(false)}
        >
          <View style={styles.modalBackdropCenter}>
            <View style={styles.applyPromptCard}>
              <View style={styles.applyPromptIconRing}>
                <Ionicons name="paper-plane" size={22} color={theme.emeraldDark} />
              </View>
              <Text style={styles.applyPromptTitle}>Apply for {roleLabel}?</Text>
              {job?.assignments && job.assignments.length > 1 ? (
                <View style={{ width: "100%", marginBottom: 12, gap: 6 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "600", color: theme.ink }}>
                    Choose role opening:
                  </Text>
                  {job.assignments
                    .filter((a) => a.remainingTutors > 0)
                    .map((assign) => {
                      const activeKey =
                        selectedAssignmentKey ||
                        job.assignments?.find((x) => x.remainingTutors > 0)?.assignmentKey;
                      const isSel = activeKey === assign.assignmentKey;
                      return (
                        <Pressable
                          key={assign.assignmentKey}
                          onPress={() => setSelectedAssignmentKey(assign.assignmentKey)}
                          style={{
                            padding: 10,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: isSel ? "#15803D" : "#E2E8F0",
                            backgroundColor: isSel ? "#F0FDF4" : "#FFFFFF",
                          }}
                        >
                          <Text style={{ fontSize: 13, fontWeight: "600", color: "#0F172A" }}>
                            {assign.title} ({assign.remainingTutors} open)
                          </Text>
                        </Pressable>
                      );
                    })}
                </View>
              ) : null}
              {job?.v2?.demo?.offered ? (
                <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#15803D", textAlign: "center", marginBottom: 8 }}>
                  Includes demo class: {job.v2.presentation.demoLabel}
                </Text>
              ) : null}
              <Text style={styles.applyPromptDesc}>
                The employer can review your application. Your phone number stays private until your application is accepted.
              </Text>

              <View style={styles.applyPromptBtnRow}>
                <Pressable
                  style={styles.applyPromptCancelBtn}
                  onPress={() => setApplyModalVisible(false)}
                >
                  <Text style={styles.applyPromptCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={styles.applyPromptConfirmBtn}
                  onPress={() => {
                    if (applySubmitLockRef.current || applyMutation.isPending) return;
                    applySubmitLockRef.current = true;
                    applyMutation.mutate();
                  }}
                  disabled={applyMutation.isPending}
                >
                  {applyMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.applyPromptConfirmText}>Submit Application</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </PageTransition>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.canvas,
  },
  topPageGradient: { position: "absolute", top: 0, left: 0, right: 0 },
  stateCenter: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: theme.canvas,
  },
  errorHeading: {
    color: theme.ink,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 14,
  },
  errorSubtext: {
    color: theme.muted,
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 270,
  },
  errorBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.emeraldDark,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 20,
  },
  errorBackBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },

  /* Top Nav */
  topNav: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    backgroundColor: "transparent",
  },
  navRoundBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  navCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  navTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  navSerialPill: {
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 5,
    marginTop: 2,
  },
  navSerialText: {
    fontSize: 9,
    fontWeight: "800",
    color: theme.emeraldDark,
    letterSpacing: 0.6,
  },

  /* Toast Notification */
  toastBox: {
    position: "absolute",
    top: 60,
    left: 16,
    right: 16,
    zIndex: 99,
    backgroundColor: theme.emeraldDark,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
  },
  toastText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "700",
    flex: 1,
  },

  /* Scroll Container */
  scrollContainer: {
    flex: 1,
  },
  overviewContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 12,
  },
  jobHeroCard: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.borderLight,
    padding: 16,
    shadowColor: "#10271D",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  heroTopMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heroCategoryPill: {
    flexShrink: 1,
  },
  heroCategoryPillText: {
    color: theme.emeraldPrimary,
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  heroMetaRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  heroPostedTime: {
    color: theme.muted,
    fontSize: 11,
    fontWeight: "600",
  },
  heroTitle: {
    color: theme.ink,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginTop: 10,
  },
  heroTagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
  },
  heroTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.canvas,
    borderWidth: 1,
    borderColor: theme.borderLight,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: "100%",
  },
  heroTagText: {
    color: theme.charcoal,
    fontSize: 11.5,
    fontWeight: "600",
    flexShrink: 1,
  },
  heroTagOnline: {
    backgroundColor: theme.blueSoft,
    borderColor: "#BFDBFE",
  },
  heroTagTextOnline: {
    color: theme.blueAccent,
    fontWeight: "700",
  },
  heroTagOffline: {
    backgroundColor: theme.emeraldSoft,
    borderColor: "#CBE8D7",
  },
  heroTagTextOffline: {
    color: theme.emeraldDark,
    fontWeight: "700",
  },
  heroPayStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: "#084B36",
  },
  heroPayLeft: {
    gap: 2,
  },
  heroPayLabel: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  heroPayValue: {
    color: "#FFFFFF",
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "900",
    letterSpacing: -0.4,
  },
  heroPaySchedulePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  heroPayScheduleText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  cardShell: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.borderLight,
    padding: 16,
    gap: 14,
    shadowColor: "#10271D",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  cardSectionEyebrow: {
    color: theme.muted,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  cardSubEyebrow: {
    color: theme.emeraldDark,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardHeaderBadge: {
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D1EADB",
  },
  cardHeaderBadgeText: {
    color: theme.emeraldDark,
    fontSize: 11,
    fontWeight: "700",
  },
  specRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  specIconWell: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#EFF7F1",
    borderWidth: 1,
    borderColor: "#DCECE2",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  specContent: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  specRowInline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  specLabel: {
    color: theme.muted,
    fontSize: 11.5,
    fontWeight: "600",
  },
  specInlineCount: {
    color: theme.ink,
    fontSize: 12.5,
    fontWeight: "800",
  },
  specValue: {
    color: theme.ink,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
  },
  specSubValue: {
    color: theme.muted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
    marginTop: 1,
  },
  specDivider: {
    height: 1,
    backgroundColor: theme.borderSubtle,
  },
  reqTagsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 3,
    marginBottom: 2,
  },
  reqTagPill: {
    backgroundColor: theme.canvas,
    borderWidth: 1,
    borderColor: theme.borderLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  reqTagPillText: {
    color: theme.charcoal,
    fontSize: 12,
    fontWeight: "600",
  },
  specWrapPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
  },
  scheduleGridCard: {
    backgroundColor: "#F8FBF9",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E1ECE4",
    overflow: "hidden",
  },
  overviewBlock: {
    gap: 8,
  },
  overviewBlockLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  overviewBlockLabel: {
    color: theme.ink,
    fontSize: 12.5,
    fontWeight: "700",
  },
  overviewCellHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 2,
  },
  openingsBox: {
    backgroundColor: "#F8FBF9",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E1ECE4",
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 6,
  },
  scheduleGridRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  scheduleGridCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 4,
  },
  scheduleCellLabel: {
    color: theme.muted,
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  scheduleCellValue: {
    color: theme.ink,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
  },
  scheduleCellSub: {
    color: theme.muted,
    fontSize: 11,
    fontWeight: "500",
  },
  scheduleGridVDivider: {
    width: 1,
    backgroundColor: "#E4EFE7",
  },
  scheduleGridHDivider: {
    height: 1,
    backgroundColor: "#E4EFE7",
  },
  scheduleDaysSection: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 8,
  },
  scheduleDaysStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  scheduleDayPill: {
    flex: 1,
    height: 26,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  scheduleDayPillActive: {
    backgroundColor: theme.emeraldSoft,
    borderColor: "#B7E2CA",
  },
  scheduleDayPillInactive: {
    backgroundColor: "#FFFFFF",
    borderColor: theme.borderLight,
  },
  scheduleDayText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  scheduleDayTextActive: {
    color: theme.emeraldDark,
  },
  scheduleDayTextInactive: {
    color: theme.faint,
  },
  specChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F2F8F4",
    borderWidth: 1,
    borderColor: "#D6E8DC",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    maxWidth: "100%",
  },
  specChipText: {
    color: theme.ink,
    fontSize: 12.5,
    fontWeight: "700",
    flexShrink: 1,
  },
  reqGroupCard: {
    backgroundColor: "#F8FBF9",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2ECE5",
    padding: 12,
    gap: 10,
  },
  reqGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#E6EFE9",
  },
  reqGroupBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    backgroundColor: "#EFF7F1",
    borderBottomWidth: 1,
    borderBottomColor: "#DCECE2",
  },
  reqGroupTitle: {
    color: theme.emeraldDark,
    fontSize: 12.5,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  reqFieldRow: {
    gap: 4,
  },
  reqFieldLabel: {
    color: theme.muted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  reqSubjectPill: {
    backgroundColor: theme.emeraldSoft,
    borderWidth: 1,
    borderColor: "#CBE8D7",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  reqSubjectPillText: {
    color: theme.emeraldDark,
    fontSize: 12,
    fontWeight: "700",
  },
  reqGroupNoteBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.borderLight,
    padding: 9,
  },
  reqGroupNoteText: {
    flex: 1,
    color: theme.slate,
    fontSize: 12.5,
    lineHeight: 18,
  },
  reqAssignmentsList: {
    gap: 6,
    marginTop: 8,
  },
  reqAssignmentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: theme.canvas,
    borderWidth: 1,
    borderColor: theme.borderLight,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  reqAssignmentTitle: {
    flex: 1,
    color: theme.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  reqAssignmentCountPill: {
    backgroundColor: theme.emeraldSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  reqAssignmentCountText: {
    color: theme.emeraldDark,
    fontSize: 11,
    fontWeight: "700",
  },
  introCard: {
    backgroundColor: theme.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.borderLight,
    padding: 14,
    shadowColor: "#10271D",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  pendingReviewBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#FDE68A",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  pendingReviewText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#B45309",
  },
  introTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  introPillsLeft: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  categoryEyebrow: { flexShrink: 1, color: theme.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  workModePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  workModePillText: { fontSize: 10, fontWeight: "700", color: theme.slate },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20 },
  statusPillOpen: { backgroundColor: "#EAF5EE" },
  statusPillPaused: { backgroundColor: theme.goldSoft },
  statusPillCompleted: { backgroundColor: theme.emeraldSoft },
  statusPillClosed: { backgroundColor: theme.borderSubtle },
  statusDotOpen: { backgroundColor: theme.emeraldPrimary },
  statusDotPaused: { backgroundColor: theme.gold },
  statusDotCompleted: { backgroundColor: theme.emeraldPrimary },
  statusDotClosed: { backgroundColor: theme.faint },
  statusText: { fontSize: 10.5, fontWeight: "800" },
  statusTextOpen: { color: theme.emeraldDark },
  statusTextPaused: { color: "#9A5E00" },
  statusTextCompleted: { color: theme.emeraldDark },
  statusTextClosed: { color: theme.slate },
  overviewTitle: { color: theme.ink, fontSize: 22, lineHeight: 27, fontWeight: "800", letterSpacing: -0.55, marginTop: 9 },
  providerRow: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 11, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.borderSubtle },
  providerProfileButton: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 },
  providerAvatarWrap: { width: 42, height: 42, position: "relative", flexShrink: 0 },
  providerAvatar: { width: 42, height: 42, borderRadius: 21, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#E6F0E9" },
  phoneVerifiedBadge: { position: "absolute", right: -3, bottom: -2, width: 19, height: 19, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: theme.emeraldPrimary, borderWidth: 2, borderColor: "#FFFFFF", elevation: 3 },
  phoneVerifiedTick: { position: "absolute", right: -4, bottom: -4, width: 10, height: 10, alignItems: "center", justifyContent: "center", borderRadius: 5, backgroundColor: "#075B43", borderWidth: 1, borderColor: "#FFFFFF" },
  providerInitial: { color: theme.emeraldDark, fontSize: 17, fontWeight: "800" },
  providerIdentity: { flex: 1, minWidth: 0, gap: 3 },
  providerName: { flexShrink: 1, color: theme.ink, fontSize: 13, fontWeight: "750" as any },
  providerRatingLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  providerRatingText: { color: theme.slate, fontSize: 11, fontWeight: "700" },
  providerReviewText: { color: theme.muted, fontSize: 10.5, fontWeight: "500" },
  providerCallButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, backgroundColor: theme.emeraldSoft },
  providerCallText: { color: theme.emeraldDark, fontSize: 11.5, fontWeight: "800" },
  reportButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: theme.borderSubtle },
  payCard: { backgroundColor: "#EAF5EE", borderRadius: 16, borderWidth: 1, borderColor: "#D7E9DC", padding: 13, gap: 9 },
  payCardMain: { gap: 4 },
  payDisplayText: { color: theme.emeraldDark, fontSize: 24, lineHeight: 30, fontWeight: "900", letterSpacing: -0.5 },
  sectionEyebrow: { color: "#668074", fontSize: 9.5, fontWeight: "800", letterSpacing: 1 },
  payAmountLine: { flexDirection: "row", alignItems: "baseline", gap: 3 },
  payCurrency: { color: theme.emeraldDark, fontSize: 20, fontWeight: "800" },
  payAmount: { color: theme.emeraldDark, fontSize: 28, lineHeight: 33, fontWeight: "900", letterSpacing: -0.7 },
  payUnit: { color: "#4C6D5C", fontSize: 14, fontWeight: "700" },
  payDivider: { height: 1, backgroundColor: "#D3E5D9" },
  payTimingBlock: { flexDirection: "row", alignItems: "center", gap: 7 },
  payTimingText: { color: "#375C49", fontSize: 12, fontWeight: "650" as any },
  overviewSection: { gap: 7 },
  sectionHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionTitle: { color: theme.ink, fontSize: 15, fontWeight: "800", letterSpacing: -0.2 },
  factsSectionHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 2 },
  factsSectionIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#E7F3EB", borderWidth: 1, borderColor: "#D8E9DD" },
  factsSectionHeading: { flex: 1, minWidth: 0, gap: 2 },
  factsSectionHint: { color: "#708378", fontSize: 10.5, lineHeight: 14, fontWeight: "500" },
  factsCountPill: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 11, backgroundColor: "#F0F5F1", borderWidth: 1, borderColor: "#E1EAE4" },
  factsCountText: { color: "#62776A", fontSize: 8.5, fontWeight: "800", letterSpacing: 0.55 },
  factsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  factCell: { width: "48%", minWidth: 0, flexShrink: 0, minHeight: 92, justifyContent: "flex-start", backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#DFE9E2", paddingHorizontal: 12, paddingVertical: 12, shadowColor: "#103F2D", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.045, shadowRadius: 8, elevation: 1 },
  factLabelRow: { minHeight: 25, flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 8 },
  factIconTile: { width: 27, height: 27, flexShrink: 0, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "#EFF7F1" },
  factLabel: { color: "#6B8074", fontSize: 9, lineHeight: 12, fontWeight: "800", letterSpacing: 0.65, flexShrink: 1 },
  factValue: { color: "#10271D", fontSize: 13.5, lineHeight: 18, fontWeight: "800" as any, flexShrink: 1 },
  factSubValue: { color: "#5D7165", fontSize: 10.5, lineHeight: 15, marginTop: 3, flexShrink: 1 },
  whenTimePill: { alignSelf: "flex-start", maxWidth: "100%", minHeight: 25, flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, backgroundColor: "#EFF7F1", borderWidth: 1, borderColor: "#E1EEE4" },
  whenTimeText: { flexShrink: 1, color: "#315C45", fontSize: 10.5, lineHeight: 14, fontWeight: "750" as any },
  memberCountRow: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  memberAcceptedLabel: { color: "#6B8074", fontSize: 10.5, fontWeight: "600" },
  memberProgressTrack: { height: 5, overflow: "hidden", marginTop: 8, borderRadius: 3, backgroundColor: "#E7EFE9" },
  memberProgressFill: { height: "100%", borderRadius: 3, backgroundColor: "#16815E" },
  locationHeadingCopy: { flex: 1, minWidth: 0, gap: 2 },
  locationHeadingHint: { color: "#72857A", fontSize: 10.5, lineHeight: 14 },
  locationPrivacyBadge: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0, backgroundColor: theme.emeraldSoft, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: "#DCEDE1" },
  locationPrivacyBadgeText: { color: theme.emeraldDark, fontSize: 9.5, fontWeight: "700" },
  locationExperienceCard: { gap: 9, padding: 9, borderRadius: 20, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E1EAE4", shadowColor: "#103F2D", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 9, elevation: 2 },
  areaMapFrame: { overflow: "hidden", position: "relative", borderRadius: 15, borderWidth: 1, borderColor: "#DCE7DF", backgroundColor: "#E8EFE9" },
  mapLoadingOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: 16, overflow: "hidden" },
  areaMapFallback: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: "#EAF1EB" },
  areaMapFallbackText: { color: theme.emeraldDark, fontSize: 12, fontWeight: "700" },
  areaMapFallbackHint: { color: theme.slate, fontSize: 10, fontWeight: "500" },
  mapExpandButton: { position: "absolute", top: 9, right: 9, width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.97)", borderWidth: 1, borderColor: "rgba(226,232,240,0.95)", elevation: 3 },
  fullMapScreen: { flex: 1, backgroundColor: "#F8FAFC" },
  fullMapHeader: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: theme.emeraldDark },
  fullMapCloseButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 19, backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  fullMapHeading: { flex: 1, minWidth: 0, gap: 3 },
  fullMapTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  fullMapSubtitle: { color: "rgba(255,255,255,0.72)", fontSize: 10.5, fontWeight: "600" },
  fullMapCanvas: { flex: 1, position: "relative", overflow: "hidden", backgroundColor: "#E8EFE9" },
  webMapAreaHighlight: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  webMapAreaRing: { position: "absolute", width: 108, height: 108, borderRadius: 54, borderWidth: 2, borderColor: "rgba(4,120,87,0.8)", backgroundColor: "rgba(16,185,129,0.12)" },
  locationCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "#F7FAF8", borderWidth: 1, borderColor: "#E6EEE8", borderRadius: 15, padding: 12 },
  locationPin: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#E7F3EB", borderWidth: 1, borderColor: "#D8E9DD" },
  locationCopy: { flex: 1, minWidth: 0, gap: 3 },
  locationArea: { color: theme.ink, fontSize: 13.5, lineHeight: 18, fontWeight: "800", flexShrink: 1 },
  locationAddress: { color: theme.slate, fontSize: 11.5, lineHeight: 16, flexShrink: 1 },
  locationSupportingText: { color: theme.muted, fontSize: 11, lineHeight: 16 },
  approximateAreaBadge: { alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: "#EAF5EE", borderWidth: 1, borderColor: "#D9EBDD" },
  approximateAreaBadgeText: { flexShrink: 1, color: theme.emeraldDark, fontSize: 9.5, lineHeight: 13, fontWeight: "700" },
  locationPrivacyText: { color: "#60786A", fontSize: 10.5, lineHeight: 15, fontWeight: "600", marginTop: 1 },
  locationPrivacyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 10,
    backgroundColor: "#F2F8F4",
  },
  locationPrivacyRowText: {
    flex: 1,
    color: theme.emeraldDark,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  directionsButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14, borderRadius: 14, backgroundColor: theme.emeraldDark },
  directionsButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  aboutHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 2,
  },
  aboutHeadingIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.emeraldSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#D1EADB",
  },
  aboutHeadingHint: {
    color: "#64748B",
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "500",
  },
  aboutCategoryTag: {
    backgroundColor: "#EAF5EE",
    borderWidth: 1,
    borderColor: "#D5EADA",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  aboutCategoryTagText: {
    color: theme.emeraldDark,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  aboutCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2ECE5",
    borderRadius: 20,
    padding: 16,
    gap: 14,
    ...Platform.select({
      ios: { shadowColor: "#0D2318", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 10 },
      android: { elevation: 2 },
    }),
  },
  aboutSectionBlock: {
    gap: 10,
  },
  aboutBlockHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  aboutBlockHeaderText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.emeraldDark,
    letterSpacing: 0.7,
  },
  aboutDetailsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  aboutDetailTile: {
    width: "48%",
    minWidth: 0,
    flexShrink: 0,
    minHeight: 68,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 11,
    borderRadius: 15,
    backgroundColor: "#F8FBF9",
    borderWidth: 1,
    borderColor: "#E2ECE5",
  },
  aboutDetailTileWide: {
    width: "100%",
    flexBasis: "100%",
  },
  aboutTileIconRing: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#EBF5EF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#D8EBE0",
    flexShrink: 0,
  },
  aboutTileContent: {
    flex: 1,
    minWidth: 0,
    justifyContent: "flex-start",
  },
  requirementLabel: {
    color: "#6B7D73",
    fontSize: 9.5,
    lineHeight: 13,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    marginBottom: 2,
    flexShrink: 1,
  },
  requirementValue: {
    color: "#0F291E",
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "800",
    flexShrink: 1,
  },
  aboutDivider: {
    height: 1,
    backgroundColor: "#EEF3F0",
    marginVertical: 2,
  },
  aboutDescriptionBlock: {
    gap: 8,
  },
  descriptionBubble: {
    backgroundColor: "#F8FAF8",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5ECE7",
    borderLeftWidth: 3.5,
    borderLeftColor: theme.emeraldDark,
    padding: 13,
  },
  descriptionText: {
    color: "#1E3328",
    fontSize: 13.5,
    lineHeight: 21,
    letterSpacing: -0.1,
  },
  aboutTrustFootnote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F0F4F1",
  },
  aboutTrustFootnoteText: {
    color: "#657A6F",
    fontSize: 11,
    fontWeight: "600",
    flex: 1,
  },
  extrasWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  extraChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.borderLight, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  extraChipText: { color: theme.slate, fontSize: 11.5, fontWeight: "650" as any },
  v2GroupBlock: { gap: 4 },
  aboutDividerTop: { paddingTop: 12, borderTopWidth: 1, borderTopColor: "#EEF3F0" },
  v2GroupHeading: { color: theme.emeraldDark, fontSize: 11.5, fontWeight: "800", letterSpacing: 0.3, textTransform: "uppercase" },
  v2GroupMeta: { color: theme.slate, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  v2GroupSubjects: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  v2GroupNotes: { color: theme.muted, fontSize: 12.5, lineHeight: 18, fontStyle: "italic", marginTop: 2 },
  safetyFooterLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    marginTop: 2,
  },
  safetyFooterText: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  scrollInner: {
    padding: 14,
    gap: 12,
  },

  /* 1. Hero Card */
  heroCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.2,
    borderColor: theme.borderLight,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  heroMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  heroCategoryBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  heroCategoryBadgeText: {
    color: theme.emeraldDark,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  liveStatusTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveStatusText: {
    fontSize: 10,
    fontWeight: "800",
  },
  heroTradeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: theme.emeraldSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.2,
    borderColor: "#A7F3D0",
  },
  heroIconEmoji: {
    fontSize: 22,
  },
  heroRoleLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.muted,
    marginBottom: 1,
  },
  heroJobTitle: {
    fontSize: 15.5,
    fontWeight: "900",
    color: theme.ink,
    letterSpacing: -0.3,
  },
  heroCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.borderSubtle,
  },
  metaTimeTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaTimeText: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.muted,
  },
  ownerNoticeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  ownerNoticeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.emeraldDark,
  },
  verifiedJobBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  verifiedJobText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.emeraldDark,
  },

  /* 2. Applicant Hub Card */
  applicantHubCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F0FDF4",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.2,
    borderColor: "#86EFAC",
  },
  applicantHubLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  applicantHubIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#86EFAC",
  },
  applicantHubCount: {
    fontSize: 14,
    fontWeight: "900",
    color: theme.ink,
  },
  reviewPill: {
    backgroundColor: theme.emeraldDark,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  reviewPillText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 0.5,
  },
  applicantHubSubtext: {
    fontSize: 11,
    fontWeight: "500",
    color: theme.slate,
    marginTop: 1,
  },
  applicantHubActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: theme.emeraldDark,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    marginLeft: 6,
  },
  applicantHubActionBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  /* 3. Unified Master Specifications Card */
  unifiedMasterCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.2,
    borderColor: theme.borderLight,
    gap: 12,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  blockMiniLabel: {
    fontSize: 9.5,
    fontWeight: "800",
    color: theme.faint,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  masterSectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  cardInternalDivider: {
    height: 1,
    backgroundColor: theme.borderSubtle,
    width: "100%",
  },

  /* Wage Display */
  wageRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 3,
  },
  wageCurrencySign: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.emeraldDark,
  },
  wageAmountNumber: {
    fontSize: 24,
    fontWeight: "900",
    color: theme.ink,
    letterSpacing: -0.4,
  },
  wageUnitText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.muted,
  },
  payoutSchedulePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  payoutSchedulePillText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.emeraldDark,
  },

  /* Compact Tear-Sheet Calendar */
  compactTearSheet: {
    width: 48,
    height: 52,
    borderRadius: 7,
    overflow: "hidden",
    borderWidth: 1.2,
    borderColor: theme.emeraldDark,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
  },
  compactTearSheetHeader: {
    width: "100%",
    backgroundColor: theme.emeraldDark,
    paddingVertical: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  compactTearSheetMonth: {
    fontSize: 9,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 0.8,
  },
  compactTearSheetBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    width: "100%",
  },
  compactTearSheetDay: {
    fontSize: 16,
    fontWeight: "900",
    color: theme.ink,
    lineHeight: 18,
  },
  compactTearSheetWeekday: {
    fontSize: 8,
    fontWeight: "700",
    color: theme.muted,
  },
  scheduleFullDateText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.ink,
  },
  multiDaySubText: {
    fontSize: 10.5,
    fontWeight: "600",
    color: theme.emeraldDark,
  },
  shiftCapsuleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 1,
  },
  shiftTimeRangeText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.slate,
  },
  compactDurationBadge: {
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  compactDurationBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.emeraldDark,
  },

  /* Staffing Chips */
  staffingChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  staffingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  staffingPillText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.ink,
  },
  staffingPillSub: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.muted,
  },

  /* Location in Master Block */
  masterLocationBlock: {
    gap: 8,
  },
  locationHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  gpsVerifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: theme.borderSubtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  gpsVerifiedText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: theme.muted,
  },
  onlineNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F8FAFC",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  onlineNoticeText: {
    fontSize: 11.5,
    color: theme.slate,
    fontWeight: "600",
    flex: 1,
    lineHeight: 16,
  },
  locationDetailWrap: {
    gap: 8,
  },
  localityRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  localityHeadline: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.ink,
  },
  fullStreetAddress: {
    fontSize: 11.5,
    color: theme.muted,
    lineHeight: 16,
    marginTop: 1,
  },
  locationActionButtonsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  locationActionPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 7,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  locationActionPillText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.ink,
  },

  /* 4. Guidelines Master Card */
  guidelinesMasterCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.2,
    borderColor: theme.borderLight,
    gap: 12,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  guidelinesHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  guidelinesHeaderIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: theme.emeraldSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  guidelinesSectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.ink,
  },
  guidelinesSectionHint: {
    fontSize: 11,
    color: theme.muted,
  },
  guidelinesPriorityBadge: {
    backgroundColor: theme.emeraldSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  guidelinesPriorityBadgeCritical: {
    backgroundColor: theme.goldSoft,
    borderColor: "#FDE68A",
  },
  guidelinesPriorityBadgeText: {
    fontSize: 9.5,
    fontWeight: "900",
    color: theme.emeraldDark,
    letterSpacing: 0.5,
  },
  guidelinesPriorityBadgeTextCritical: {
    color: theme.gold,
  },
  clientRemarksBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 12,
    borderLeftWidth: 3.5,
    borderLeftColor: theme.emeraldDark,
    borderWidth: 1,
    borderColor: theme.borderLight,
    gap: 6,
  },
  clientRemarksHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  clientRemarksLabel: {
    fontSize: 9.5,
    fontWeight: "900",
    color: theme.emeraldDark,
    letterSpacing: 0.6,
  },
  clientRemarksText: {
    fontSize: 13,
    color: theme.ink,
    lineHeight: 19,
    fontWeight: "600",
    fontStyle: "italic",
  },
  clientRemarksFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: theme.borderSubtle,
  },
  clientRemarksFooterText: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.emeraldDark,
    flex: 1,
  },
  amenitiesBlock: {
    gap: 6,
  },
  perksRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  perkChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  perkChipText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.ink,
  },
  protocolPillsContainer: {
    gap: 8,
  },
  protocolGrid: {
    gap: 8,
  },
  protocolCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  protocolIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.emeraldSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  protocolCardTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.ink,
  },
  protocolCardDesc: {
    fontSize: 11,
    color: theme.muted,
    marginTop: 1,
  },

  /* 5. Compact Employer Card */
  employerCompactCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.2,
    borderColor: theme.borderLight,
  },
  employerAvatarBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: theme.emeraldDark,
    alignItems: "center",
    justifyContent: "center",
  },
  employerAvatarText: {
    fontSize: 16,
    fontWeight: "900",
    color: "#FFFFFF",
  },
  employerNameText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.ink,
  },
  employerVerifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 1,
  },
  employerVerifiedText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.emeraldDark,
  },
  directCallBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.emeraldDark,
    alignItems: "center",
    justifyContent: "center",
  },
  reportEmployerBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF3ED",
    borderWidth: 1,
    borderColor: "#F1D8CE",
    marginLeft: 8,
  },

  /* 6. Bottom Dock */
  bottomDock: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: theme.borderLight,
    paddingHorizontal: 16,
    paddingTop: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 8,
  },
  ownerActionRow: {
    flexDirection: "row",
    gap: 10,
  },
  viewAppsButton: {
    flex: 1.6,
    height: 46,
    borderRadius: 11,
    backgroundColor: theme.emeraldDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  viewAppsButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  editJobButton: {
    flex: 0.9,
    height: 46,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: theme.emeraldDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  editJobButtonText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.emeraldDark,
  },
  repostJobButton: {
    flex: 1.15,
    height: 46,
    borderRadius: 11,
    backgroundColor: theme.emeraldPrimary,
    borderWidth: 1,
    borderColor: theme.emeraldPrimary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  repostJobButtonText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  deleteJobOwnerBtn: {
    width: 46,
    height: 46,
    borderRadius: 11,
    backgroundColor: "#FEE2E2",
    borderWidth: 1.5,
    borderColor: "#FECACA",
    alignItems: "center",
    justifyContent: "center",
  },
  applyFullButton: {
    height: 46,
    borderRadius: 11,
    backgroundColor: theme.emeraldDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  applyFullButtonDisabled: {
    backgroundColor: theme.faint,
  },
  applyFullButtonText: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  workerStatusRow: {
    width: "100%",
  },
  appStatusAcceptedBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: theme.emeraldSoft,
    paddingVertical: 10,
    borderRadius: 10,
  },
  appStatusAcceptedText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.emeraldDark,
  },
  appStatusPendingBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: theme.goldSoft,
    paddingVertical: 10,
    borderRadius: 10,
  },
  appStatusPendingText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#B45309",
  },
  appWithdrawBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  appWithdrawText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#E11D48",
  },
  appStatusCompletedBox: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.borderSubtle,
    paddingVertical: 10,
    borderRadius: 10,
  },
  appStatusCompletedText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.muted,
  },

  /* Apply Confirmation Modal */
  modalBackdropCenter: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  applyPromptCard: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 20,
    alignItems: "center",
  },
  applyPromptIconRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.emeraldSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  applyPromptTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.ink,
    textAlign: "center",
    marginBottom: 5,
  },
  applyPromptDesc: {
    fontSize: 12,
    color: theme.muted,
    textAlign: "center",
    lineHeight: 17,
    marginBottom: 16,
  },
  applyPromptBtnRow: {
    flexDirection: "row",
    gap: 8,
    width: "100%",
  },
  applyPromptCancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: 9,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  applyPromptCancelText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.slate,
  },
  applyPromptConfirmBtn: {
    flex: 1.3,
    height: 42,
    borderRadius: 9,
    backgroundColor: theme.emeraldDark,
    alignItems: "center",
    justifyContent: "center",
  },
  applyPromptConfirmText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },
});
