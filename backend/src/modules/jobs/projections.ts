import {
  hydrateJobDraftV2FromStorage,
  projectJobV2ForViewer,
  type LegacyJobDbLike,
  type SupportedLanguage,
} from "@bulao/domain";

export type AssignmentProjectionRow = {
  assignmentKey: string;
  title: string;
  subjectIds: string[];
  groupIds: string[];
  requiredTutors: number;
  hiredTutors: number;
  remainingTutors: number;
  status: string;
};

export type JobDetailRow = LegacyJobDbLike & {
  id: string;
  ownerId: string;
  categoryId: string;
  roleId: string;
  roleName?: string | null;
  categoryName?: string | null;
  area: string;
  latitude: number;
  longitude: number;
  startsAt: number;
  workers: number;
  payPaise: number;
  payUnit: string;
  paidWhen?: string | null;
  duration?: string | null;
  endsAt?: number | null;
  hours?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  experience?: string | null;
  address?: string | null;
  extras?: string | string[] | null;
  details: string;
  title?: string | null;
  status: string;
  moderationStatus?: string | null;
  schemaVersion?: number | null;
  catalogueVersion?: number | null;
  canonicalPayload?: string | null;
  teachingMode?: string | null;
  formData?: unknown;
  repostedFromJobId?: string | null;
  createdAt?: number | null;
  updatedAt?: number | null;
  ownerName?: string | null;
  ownerPhotoUrl?: string | null;
  ownerVerified?: boolean | number | null;
  ownerRating?: number | null;
  ownerReviewsCount?: number | null;
};

export function buildViewerJobResponse(
  row: JobDetailRow,
  options: {
    isOwner: boolean;
    isAcceptedWorker: boolean;
    viewerLang?: SupportedLanguage;
    assignments?: AssignmentProjectionRow[];
    acceptedCount?: number;
    applicantCount?: number;
    myApplicationId?: string | null;
    myApplicationStatus?: string | null;
    myInteractionId?: string | null;
    myInteractionStatus?: string | null;
    demoStatus?: string | null;
  },
) {
  const hydrated = hydrateJobDraftV2FromStorage(
    {
      id: row.id,
      schema_version: row.schemaVersion ?? row.schema_version,
      canonical_payload: row.canonicalPayload ?? row.canonical_payload,
      category_id: row.categoryId,
      role_id: row.roleId,
      title: row.title,
      details: row.details,
      workers: row.workers,
      pay_paise: row.payPaise,
      pay_unit: row.payUnit,
      paid_when: row.paidWhen,
      duration: row.duration,
      starts_at: row.startsAt,
      ends_at: row.endsAt,
      start_time: row.startTime,
      end_time: row.endTime,
      experience: row.experience,
      latitude: row.latitude,
      longitude: row.longitude,
      area: row.area,
      address: row.address,
      extras: row.extras,
      form_data: row.formData as Record<string, unknown> | string | null,
      teaching_mode: row.teachingMode ?? row.teaching_mode,
    },
    options.viewerLang ?? "en",
  );

  const projectedV2 = projectJobV2ForViewer(
    hydrated,
    { isOwner: options.isOwner, isAcceptedWorker: options.isAcceptedWorker },
    options.viewerLang ?? hydrated.language,
  );

  const acceptedCount = options.acceptedCount ?? 0;
  const remainingWorkers = Math.max(0, row.workers - acceptedCount);
  const canSeeExactLocation = options.isOwner || options.isAcceptedWorker;

  return {
    id: row.id,
    ownerId: row.ownerId,
    ownerName: row.ownerName ?? null,
    ownerPhotoUrl: row.ownerPhotoUrl ?? null,
    ownerVerified: Boolean(row.ownerVerified),
    ownerRating: row.ownerRating ?? null,
    ownerReviewsCount: row.ownerReviewsCount ?? 0,
    categoryId: row.categoryId,
    categoryName: row.categoryName ?? projectedV2.categoryId,
    roleId: row.roleId,
    roleName: row.roleName ?? projectedV2.presentation.title,
    title: row.title?.trim() || projectedV2.presentation.title,
    details: row.details || projectedV2.presentation.description,
    workers: row.workers,
    acceptedCount,
    remainingWorkers,
    payPaise: row.payPaise,
    payUnit: row.payUnit,
    paidWhen: row.paidWhen ?? "monthly",
    duration: row.duration ?? "ongoing",
    startsAt: row.startsAt,
    endsAt: row.endsAt ?? null,
    hours: row.hours ?? "custom",
    startTime: row.startTime ?? hydrated.schedule.startTime,
    endTime: row.endTime ?? hydrated.schedule.endTime,
    experience: row.experience ?? "any",
    area: row.area,
    address: canSeeExactLocation ? row.address ?? "" : "",
    latitude: canSeeExactLocation ? row.latitude : null,
    longitude: canSeeExactLocation ? row.longitude : null,
    mapLatitude: projectedV2.location.mapLatitude,
    mapLongitude: projectedV2.location.mapLongitude,
    locationExactHidden: !canSeeExactLocation,
    extras: hydrated.extras,
    teachingMode: hydrated.teachingMode,
    isOnlineOnly: hydrated.teachingMode === "online",
    status: row.status,
    moderationStatus: row.moderationStatus ?? "approved",
    schemaVersion: row.schemaVersion ?? 1,
    catalogueVersion: row.catalogueVersion ?? hydrated.catalogueVersion,
    repostedFromJobId: row.repostedFromJobId ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
    applicantCount: options.applicantCount ?? 0,
    hasApplied: Boolean(options.myApplicationId),
    myApplicationId: options.myApplicationId ?? null,
    myApplicationStatus: options.myApplicationStatus ?? null,
    myInteractionId: options.myInteractionId ?? options.myApplicationId ?? null,
    myInteractionStatus: options.myInteractionStatus ?? options.myApplicationStatus ?? null,
    demoStatus: options.demoStatus ?? null,
    assignments:
      options.assignments && options.assignments.length > 0
        ? options.assignments
        : projectedV2.tutorArrangement.assignments.map((a) => ({
            assignmentKey: a.id,
            title: a.title,
            subjectIds: a.subjectIds,
            groupIds: a.groupIds,
            requiredTutors: a.requiredTutors,
            hiredTutors: 0,
            remainingTutors: a.requiredTutors,
            status: "OPEN",
          })),
    v2: projectedV2,
  };
}
