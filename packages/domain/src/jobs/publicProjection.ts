import type { SupportedLanguage } from "./catalogue/types";
import { generateJobTextBundle, type GeneratedJobTextBundle } from "./generators";
import type { JobDraftV2 } from "./schemas/jobV2";

export type JobViewerContext = {
  isOwner: boolean;
  isAcceptedWorker: boolean;
};

export type PublicProjectedLocation = {
  countryCode: string;
  city: string;
  area: string;
  address: string;
  landmark: string;
  postalCode: string;
  mapLatitude: number;
  mapLongitude: number;
  latitude: number | null;
  longitude: number | null;
  locationExactHidden: boolean;
};

export type PublicJobProjectionV2 = {
  schemaVersion: 2;
  catalogueVersion: number;
  categoryId: JobDraftV2["categoryId"];
  subcategoryId: JobDraftV2["subcategoryId"];
  customRoleLabel?: string;
  teachingMode: JobDraftV2["teachingMode"];
  isOnlineOnly: boolean;
  requirementGroups: JobDraftV2["requirementGroups"];
  answers: JobDraftV2["answers"];
  tutorArrangement: JobDraftV2["tutorArrangement"];
  location: PublicProjectedLocation;
  schedule: JobDraftV2["schedule"];
  compensation: JobDraftV2["compensation"];
  demo: JobDraftV2["demo"];
  preferences: JobDraftV2["preferences"];
  extras: JobDraftV2["extras"];
  additionalNotes?: string;
  presentation: GeneratedJobTextBundle;
};

export function coarsenCoordinate(coord: number): number {
  return Math.round(coord * 10) / 10;
}

export function projectJobV2ForViewer(
  draft: JobDraftV2,
  viewer: JobViewerContext,
  lang: SupportedLanguage = draft.language,
): PublicJobProjectionV2 {
  const canSeeExact = viewer.isOwner || viewer.isAcceptedWorker;
  const presentation = generateJobTextBundle(draft, lang);

  return {
    schemaVersion: 2,
    catalogueVersion: draft.catalogueVersion,
    categoryId: draft.categoryId,
    subcategoryId: draft.subcategoryId,
    customRoleLabel: draft.customRoleLabel,
    teachingMode: draft.teachingMode,
    isOnlineOnly: draft.teachingMode === "online",
    requirementGroups: draft.requirementGroups,
    answers: draft.answers,
    tutorArrangement: draft.tutorArrangement,
    location: {
      countryCode: draft.location.countryCode,
      city: draft.location.city,
      area: draft.location.area,
      address: canSeeExact ? draft.location.address : "",
      landmark: canSeeExact ? draft.location.landmark : "",
      postalCode: canSeeExact ? draft.location.postalCode : "",
      mapLatitude: coarsenCoordinate(draft.location.latitude),
      mapLongitude: coarsenCoordinate(draft.location.longitude),
      latitude: canSeeExact ? draft.location.latitude : null,
      longitude: canSeeExact ? draft.location.longitude : null,
      locationExactHidden: !canSeeExact,
    },
    schedule: draft.schedule,
    compensation: draft.compensation,
    demo: draft.demo,
    preferences: draft.preferences,
    extras: draft.extras,
    additionalNotes: draft.additionalNotes,
    presentation,
  };
}
