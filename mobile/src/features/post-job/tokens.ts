import { Platform } from "react-native";
import type { Ionicons } from "@expo/vector-icons";
import type { IconKey, SubcategoryId } from "@bulao/domain";

export const POST_JOB_COLORS = {
  primary: "#15803D",
  primaryDark: "#166534",
  primaryDeep: "#14532D",
  primaryLight: "#F0FDF4",
  primarySoft: "#DCFCE7",
  primaryBorder: "#86EFAC",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceElevated: "#FFFFFF",
  surfaceMuted: "#F1F5F9",
  surfaceSubtle: "#F8FAFC",
  textPrimary: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#64748B",
  border: "#E2E8F0",
  borderStrong: "#CBD5E1",
  warning: "#B45309",
  warningBg: "#FEF3C7",
  warningBorder: "#FDE68A",
  error: "#B91C1C",
  errorBg: "#FEE2E2",
  white: "#FFFFFF",
} as const;

export const POST_JOB_SHADOWS = {
  card: Platform.select({
    ios: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
    },
    android: { elevation: 1 },
    default: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
    },
  }),
  selectedCard: Platform.select({
    ios: {
      shadowColor: "#15803D",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.12,
      shadowRadius: 10,
    },
    android: { elevation: 3 },
    default: {
      shadowColor: "#15803D",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.12,
      shadowRadius: 10,
    },
  }),
  primaryButton: Platform.select({
    ios: {
      shadowColor: "#15803D",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
    },
    android: { elevation: 3 },
    default: {
      shadowColor: "#15803D",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
    },
  }),
  stickyFooter: Platform.select({
    ios: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.05,
      shadowRadius: 10,
    },
    android: { elevation: 8 },
    default: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.05,
      shadowRadius: 10,
    },
  }),
};

export const CATEGORY_ACCENTS: Record<
  SubcategoryId,
  { bg: string; iconColor: string }
> = {
  "school-tuition": { bg: "#F0FDF4", iconColor: "#15803D" },
  "college-tuition": { bg: "#F0FDF4", iconColor: "#15803D" },
  "competitive-exams": { bg: "#F0FDF4", iconColor: "#15803D" },
  "computer-it-courses": { bg: "#F0FDF4", iconColor: "#15803D" },
  "vocational-skills": { bg: "#F0FDF4", iconColor: "#15803D" },
  "languages-creative": { bg: "#F0FDF4", iconColor: "#15803D" },
  "other-role": { bg: "#F0FDF4", iconColor: "#15803D" },
};

export const POST_JOB_LAYOUT = {
  screenPadding: 16,
  sectionSpacing: 20,
  cardPadding: 15,
  gridGap: 12,
  chipSpacing: 8,
  cardRadius: 16,
  buttonRadius: 12,
  buttonHeight: 56,
  minTouchTarget: 48,
  iconSize: 26,
} as const;

export const POST_JOB_TYPOGRAPHY = {
  screenTitle: { fontSize: 24, fontWeight: "700" as const, lineHeight: 30, color: POST_JOB_COLORS.textPrimary, letterSpacing: -0.3 },
  sectionHeading: { fontSize: 17.5, fontWeight: "600" as const, lineHeight: 23, color: POST_JOB_COLORS.textPrimary },
  questionLabel: { fontSize: 15.5, fontWeight: "600" as const, lineHeight: 22, color: POST_JOB_COLORS.textPrimary },
  body: { fontSize: 15, fontWeight: "400" as const, lineHeight: 22, color: POST_JOB_COLORS.textPrimary },
  supporting: { fontSize: 13.5, fontWeight: "400" as const, lineHeight: 19, color: POST_JOB_COLORS.textSecondary },
  buttonText: { fontSize: 16, fontWeight: "600" as const, lineHeight: 22, color: POST_JOB_COLORS.white },
} as const;

export type IoniconName = keyof typeof Ionicons.glyphMap;

export const CENTRAL_ICON_MAP: Record<IconKey, IoniconName> = {
  school: "book-outline",
  college: "school-outline",
  exams: "clipboard-outline",
  computer: "laptop-outline",
  skills: "construct-outline",
  creative: "color-palette-outline",
  otherWork: "add-circle-outline",
  home: "home-outline",
  online: "videocam-outline",
  location: "location-outline",
  time: "time-outline",
  schedule: "calendar-outline",
  budget: "cash-outline",
  people: "people-outline",
  language: "language-outline",
  safety: "shield-checkmark-outline",
  selected: "checkmark-circle",
};

export function getMappedIonicon(key: IconKey): IoniconName {
  return CENTRAL_ICON_MAP[key] ?? "briefcase-outline";
}
