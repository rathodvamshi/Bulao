import { create } from "zustand";
import {
  SUBCATEGORY_BY_ID,
  createDefaultJobDraftV2,
  createDefaultRequirementGroup,
  getDefaultStartsAtTimestamp,
  hydrateJobDraftV2FromStorage,
  normalizeJobDraftV2,
  pruneSchoolGroupWithNotices,
  switchJobDraftCategory,
  validateJobDraftV2,
  validateJobStage,
  type CompensationSpec,
  type DemoArrangement,
  type JobDraftV2,
  type JobLocationV2,
  type LegacyJobDbLike,
  type RequirementGroup,
  type SubcategoryId,
  type SupportedLanguage,
  type TeachingMode,
  type TutorArrangement,
  type TutorPreferences,
  type ValidationIssue,
  type AnswerValue,
  type ClassSchedule,
} from "@bulao/domain";
import { secureStorage } from "../../../store/secureStorage";
import { toSafeSecureStoreKeySegment } from "../../../store/secureStorageKey";

const DRAFT_KEY_PREFIX = "bulao_post_job_v2_draft_";
const RECENT_KEY_PREFIX = "bulao_post_job_v2_recent_";
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let draftOperationEpoch = 0;

function generateSubmissionKey(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `bulao-${ts}-${rand}`;
}

function getDraftStorageKey(userId: string | null): string {
  return `${DRAFT_KEY_PREFIX}${toSafeSecureStoreKeySegment(userId || "anon")}`;
}

function getRecentStorageKey(userId: string | null): string {
  return `${RECENT_KEY_PREFIX}${toSafeSecureStoreKeySegment(userId || "anon")}`;
}

type PersistedDraftEnvelope = {
  version: 2;
  savedAt: number;
  stage: PostJobStage;
  selectedSubcategoryId?: SubcategoryId | null;
  submissionKey: string;
  draft: JobDraftV2;
};

export type PostJobStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type PostJobMode = "create" | "edit" | "repost";

export type PostJobStoreState = {
  activeUserId: string | null;
  stage: PostJobStage;
  selectedSubcategoryId: SubcategoryId | null;
  mode: PostJobMode;
  editingJobId: string | null;
  repostingFromJobId: string | null;
  hiredCount: number;
  lockedFields: string[];
  draft: JobDraftV2;
  recentSubcategories: SubcategoryId[];
  errors: ValidationIssue[];
  submissionKey: string;
  hasUnsavedChanges: boolean;
  isSubmitting: boolean;
  offlinePendingRetry: boolean;
  lastSavedAt: number | null;
  categoryNotice: string | null;
  groupChangeNotice: string | null;

  // Lifecycle & auth scoping
  setActiveUser: (userId: string | null) => Promise<void>;
  initClean: (options?: {
    subcategoryId?: SubcategoryId;
    language?: SupportedLanguage;
    location?: Partial<JobLocationV2>;
  }) => void;
  initForEdit: (job: Record<string, unknown>, lang?: SupportedLanguage) => void;
  initForRepost: (job: Record<string, unknown>, lang?: SupportedLanguage) => void;
  initFromHydratedEdit: (params: {
    jobId: string;
    draft: JobDraftV2;
    hiredCount: number;
    lockedFields: string[];
  }) => void;
  resetFlow: () => void;

  // Navigation & persistence
  setStage: (stage: PostJobStage) => void;
  setLanguage: (lang: SupportedLanguage) => void;
  saveDraftNow: () => Promise<void>;
  clearSavedDraft: (expectedUserId?: string) => Promise<void>;
  restoreSavedDraft: (userId: string | null) => Promise<boolean>;

  // Domain mutations
  setSubcategory: (subcategoryId: SubcategoryId) => void;
  updateGroup: (index: number, patch: Partial<RequirementGroup>) => void;
  addGroup: () => void;
  removeGroup: (index: number) => void;
  setAnswer: (questionId: string, value: AnswerValue) => void;
  setTeachingMode: (mode: TeachingMode) => void;
  setTeachingDetails: (patch: {
    hybridOfflineMode?: "home_visit" | "tutor_location";
    travelRadiusKm?: number | null;
    assignmentTeachingOverrides?: JobDraftV2["assignmentTeachingOverrides"];
    assignmentScheduleOverrides?: JobDraftV2["assignmentScheduleOverrides"];
    compensationBenefits?: string[];
    assignmentDemoOverrides?: JobDraftV2["assignmentDemoOverrides"];
  }) => void;
  setTutorArrangement: (patch: Partial<TutorArrangement>) => void;
  setLocation: (patch: Partial<JobLocationV2>) => void;
  setSchedule: (patch: Partial<ClassSchedule>) => void;
  setCompensation: (comp: CompensationSpec) => void;
  setDemo: (patch: Partial<DemoArrangement>) => void;
  setPreferences: (patch: Partial<TutorPreferences>) => void;
  toggleExtra: (extraId: string) => void;
  setCustomText: (patch: {
    customTitle?: string;
    customRoleLabel?: string;
    additionalNotes?: string;
  }) => void;
  clearCategoryNotice: () => void;
  clearGroupChangeNotice: () => void;

  // Validation & submission helpers
  validateStage: (stage?: PostJobStage) => ValidationIssue[];
  validateAll: () => ReturnType<typeof validateJobDraftV2>;
  setSubmitting: (submitting: boolean, expectedUserId?: string | null) => void;
  setOfflinePendingRetry: (pending: boolean, expectedUserId?: string | null) => void;
  rotateSubmissionKey: (expectedUserId?: string | null) => void;
  recordRecentSubcategory: (subcategoryId: SubcategoryId) => void;
};

function scheduleDebouncedSave(get: () => PostJobStoreState) {
  if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => {
    void get().saveDraftNow();
  }, 500);
}

export const useJobDraftStore = create<PostJobStoreState>((set, get) => ({
  activeUserId: null,
  stage: 1,
  selectedSubcategoryId: null,
  mode: "create",
  editingJobId: null,
  repostingFromJobId: null,
  hiredCount: 0,
  lockedFields: [],
  draft: createDefaultJobDraftV2(),
  recentSubcategories: [],
  errors: [],
  submissionKey: generateSubmissionKey(),
  hasUnsavedChanges: false,
  isSubmitting: false,
  offlinePendingRetry: false,
  lastSavedAt: null,
  categoryNotice: null,
  groupChangeNotice: null,

  setActiveUser: async (userId) => {
    const currentState = get();
    const prevUserId = currentState.activeUserId;
    if (prevUserId === userId) return;
    const opEpoch = ++draftOperationEpoch;

    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }

    // Snapshot previous user's create-mode draft synchronously, then immediately clear
    // in-memory store state before any async storage I/O so logout / rapid switches never
    // leave the previous user's draft or activeUserId visible in memory.
    let pendingPrevWrite: { key: string; payload: string } | null = null;
    if (prevUserId && currentState.hasUnsavedChanges && currentState.mode === "create") {
      try {
        const envelope: PersistedDraftEnvelope = {
          version: 2,
          savedAt: Date.now(),
          stage: currentState.stage,
          selectedSubcategoryId: currentState.selectedSubcategoryId,
          submissionKey: currentState.submissionKey,
          draft: currentState.draft,
        };
        const serialized = JSON.stringify(envelope);
        if (serialized.length < 3800) {
          pendingPrevWrite = {
            key: getDraftStorageKey(prevUserId),
            payload: serialized,
          };
        }
      } catch {
        // Ignore serialization failure
      }
    }

    set({
      activeUserId: userId,
      stage: 1,
      selectedSubcategoryId: null,
      mode: "create",
      editingJobId: null,
      repostingFromJobId: null,
      hiredCount: 0,
      lockedFields: [],
      draft: createDefaultJobDraftV2({ language: currentState.draft.language }),
      recentSubcategories: [],
      errors: [],
      submissionKey: generateSubmissionKey(),
      hasUnsavedChanges: false,
      isSubmitting: false,
      offlinePendingRetry: false,
      lastSavedAt: null,
      categoryNotice: null,
      groupChangeNotice: null,
    });

    if (pendingPrevWrite) {
      try {
        await secureStorage.setItem(pendingPrevWrite.key, pendingPrevWrite.payload);
      } catch {
        // Safe fail if device storage full
      }
      if (get().activeUserId !== userId || opEpoch !== draftOperationEpoch) return;
    }

    if (userId) {
      try {
        const recentRaw = await secureStorage.getItem(getRecentStorageKey(userId));
        if (get().activeUserId !== userId || opEpoch !== draftOperationEpoch) return;
        if (recentRaw) {
          const parsedRecent = JSON.parse(recentRaw);
          if (Array.isArray(parsedRecent)) {
            const validRecent = parsedRecent.filter((id): id is SubcategoryId =>
              typeof id === "string" && SUBCATEGORY_BY_ID.has(id as SubcategoryId),
            );
            set({ recentSubcategories: validRecent.slice(0, 4) });
          }
        }
      } catch {
        // Ignore storage read issue
      }
      if (get().activeUserId !== userId || opEpoch !== draftOperationEpoch) return;
      await get().restoreSavedDraft(userId);
    }
  },

  initClean: (options) => {
    const lang = options?.language ?? get().draft.language;
    const draft = createDefaultJobDraftV2({
      subcategoryId: options?.subcategoryId,
      language: lang,
      location: options?.location,
    });
    set({
      stage: 1,
      selectedSubcategoryId: options?.subcategoryId ?? null,
      mode: "create",
      editingJobId: null,
      repostingFromJobId: null,
      hiredCount: 0,
      lockedFields: [],
      draft,
      errors: [],
      submissionKey: generateSubmissionKey(),
      hasUnsavedChanges: false,
      isSubmitting: false,
      offlinePendingRetry: false,
      categoryNotice: null,
    });
  },

  initFromHydratedEdit: (params) => {
    set({
      stage: 2,
      selectedSubcategoryId: params.draft.subcategoryId,
      mode: "edit",
      editingJobId: params.jobId,
      repostingFromJobId: null,
      hiredCount: params.hiredCount,
      lockedFields: params.lockedFields,
      draft: normalizeJobDraftV2(params.draft),
      errors: [],
      hasUnsavedChanges: false,
      isSubmitting: false,
      offlinePendingRetry: false,
      categoryNotice: null,
    });
  },

  initForEdit: (job, lang) => {
    const jobId = String(job.id || "");
    const activeLang = lang ?? get().draft.language;
    const rowLike: LegacyJobDbLike = {
      id: jobId,
      schema_version: typeof job.schemaVersion === "number" ? job.schemaVersion : 1,
      canonical_payload:
        job.v2 && typeof job.v2 === "object"
          ? JSON.stringify({ ...(job.v2 as Record<string, unknown>), schemaVersion: 2 })
          : typeof job.canonicalPayload === "string"
            ? job.canonicalPayload
            : null,
      category_id: String(job.categoryId || ""),
      role_id: String(job.roleId || ""),
      title: typeof job.customTitle === "string" ? job.customTitle : String(job.title || ""),
      details: String(job.details || ""),
      workers: typeof job.workers === "number" ? job.workers : 1,
      pay_paise: typeof job.payPaise === "number" ? job.payPaise : 0,
      pay_unit: String(job.payUnit || "month"),
      paid_when: String(job.paidWhen || "monthly"),
      duration: String(job.duration || "ongoing"),
      starts_at: typeof job.startsAt === "number" ? job.startsAt : getDefaultStartsAtTimestamp(),
      ends_at: typeof job.endsAt === "number" ? job.endsAt : null,
      start_time: String(job.startTime || "17:00"),
      end_time: String(job.endTime || "18:30"),
      experience: String(job.experience || "any"),
      latitude: typeof job.latitude === "number" ? job.latitude : 0,
      longitude: typeof job.longitude === "number" ? job.longitude : 0,
      area: String(job.area || ""),
      address: String(job.address || ""),
      extras: (job.extras as string[] | string | undefined) ?? [],
      form_data: (job.formData as Record<string, unknown> | undefined) ?? null,
      teaching_mode: typeof job.teachingMode === "string" ? job.teachingMode : null,
    };
    const hydrated = hydrateJobDraftV2FromStorage(rowLike, activeLang);
    const hiredCount = typeof job.acceptedCount === "number" ? job.acceptedCount : 0;
    set({
      stage: 2,
      selectedSubcategoryId: hydrated.subcategoryId,
      mode: "edit",
      editingJobId: jobId,
      repostingFromJobId: null,
      hiredCount,
      lockedFields: hiredCount > 0 ? ["subcategoryId", "minWorkersFloor"] : [],
      draft: hydrated,
      errors: [],
      hasUnsavedChanges: false,
      isSubmitting: false,
      offlinePendingRetry: false,
      categoryNotice: null,
    });
  },

  initForRepost: (job, lang) => {
    const jobId = String(job.id || "");
    const activeLang = lang ?? get().draft.language;
    const rowLike: LegacyJobDbLike = {
      id: jobId,
      schema_version: typeof job.schemaVersion === "number" ? job.schemaVersion : 1,
      canonical_payload:
        job.v2 && typeof job.v2 === "object"
          ? JSON.stringify({ ...(job.v2 as Record<string, unknown>), schemaVersion: 2 })
          : typeof job.canonicalPayload === "string"
            ? job.canonicalPayload
            : null,
      category_id: String(job.categoryId || ""),
      role_id: String(job.roleId || ""),
      title: typeof job.customTitle === "string" ? job.customTitle : String(job.title || ""),
      details: String(job.details || ""),
      workers: typeof job.workers === "number" ? job.workers : 1,
      pay_paise: typeof job.payPaise === "number" ? job.payPaise : 0,
      pay_unit: String(job.payUnit || "month"),
      paid_when: String(job.paidWhen || "monthly"),
      duration: String(job.duration || "ongoing"),
      starts_at: getDefaultStartsAtTimestamp(),
      ends_at: null,
      start_time: String(job.startTime || "17:00"),
      end_time: String(job.endTime || "18:30"),
      experience: String(job.experience || "any"),
      latitude: typeof job.latitude === "number" ? job.latitude : 0,
      longitude: typeof job.longitude === "number" ? job.longitude : 0,
      area: String(job.area || ""),
      address: String(job.address || ""),
      extras: (job.extras as string[] | string | undefined) ?? [],
      form_data: (job.formData as Record<string, unknown> | undefined) ?? null,
      teaching_mode: typeof job.teachingMode === "string" ? job.teachingMode : null,
    };
    const hydrated = hydrateJobDraftV2FromStorage(rowLike, activeLang);
    hydrated.repostedFromJobId = jobId;
    set({
      stage: 1,
      selectedSubcategoryId: hydrated.subcategoryId,
      mode: "repost",
      editingJobId: null,
      repostingFromJobId: jobId,
      hiredCount: 0,
      lockedFields: [],
      draft: hydrated,
      errors: [],
      submissionKey: generateSubmissionKey(),
      hasUnsavedChanges: true,
      isSubmitting: false,
      offlinePendingRetry: false,
      categoryNotice: null,
    });
  },

  resetFlow: () => {
    get().initClean();
  },

  setStage: (stage) => set({ stage, errors: [] }),

  setLanguage: (language) =>
    set((s) => ({
      draft: { ...s.draft, language },
    })),

  saveDraftNow: async () => {
    const state = get();
    const targetUserId = state.activeUserId;
    if (state.mode !== "create" || !targetUserId) return;
    try {
      const envelope: PersistedDraftEnvelope = {
        version: 2,
        savedAt: Date.now(),
        stage: state.stage,
        selectedSubcategoryId: state.selectedSubcategoryId,
        submissionKey: state.submissionKey,
        draft: state.draft,
      };
      const serialized = JSON.stringify(envelope);
      // Keep persisted payload compact for SecureStore key limits on mobile devices
      if (serialized.length < 3800) {
        await secureStorage.setItem(getDraftStorageKey(targetUserId), serialized);
        if (get().activeUserId === targetUserId) {
          set({ lastSavedAt: envelope.savedAt });
        }
      }
    } catch {
      // Safe fail if device storage full
    }
  },

  clearSavedDraft: async (expectedUserId) => {
    const userId = expectedUserId ?? get().activeUserId;
    if (!userId) return;
    try {
      await secureStorage.removeItem(getDraftStorageKey(userId));
    } catch {
      // Ignore storage error
    }
    if (get().activeUserId === userId) {
      set({ lastSavedAt: null, hasUnsavedChanges: false });
    }
  },

  restoreSavedDraft: async (userId) => {
    if (!userId) return false;
    const opEpoch = ++draftOperationEpoch;
    try {
      const raw = await secureStorage.getItem(getDraftStorageKey(userId));
      if (get().activeUserId !== userId || opEpoch !== draftOperationEpoch) return false;
      if (!raw) return false;
      const parsed = JSON.parse(raw) as PersistedDraftEnvelope;
      if (parsed?.version !== 2 || !parsed.draft) return false;
      // Ignore stale drafts older than 14 days
      if (Date.now() - parsed.savedAt > 14 * 86400_000) {
        await secureStorage.removeItem(getDraftStorageKey(userId));
        return false;
      }
      const restoredSubId: SubcategoryId | null =
        parsed.selectedSubcategoryId === null
          ? null
          : parsed.selectedSubcategoryId && SUBCATEGORY_BY_ID.has(parsed.selectedSubcategoryId)
            ? parsed.selectedSubcategoryId
            : parsed.draft.subcategoryId && SUBCATEGORY_BY_ID.has(parsed.draft.subcategoryId)
              ? parsed.draft.subcategoryId
              : null;
      set({
        stage: restoredSubId ? parsed.stage || 1 : 1,
        selectedSubcategoryId: restoredSubId,
        mode: "create",
        submissionKey: parsed.submissionKey || generateSubmissionKey(),
        draft: normalizeJobDraftV2(parsed.draft),
        hasUnsavedChanges: true,
        lastSavedAt: parsed.savedAt,
      });
      return true;
    } catch {
      return false;
    }
  },

  setSubcategory: (subcategoryId) => {
    draftOperationEpoch += 1;
    const prevSelected = get().selectedSubcategoryId;
    const prevSub = get().draft.subcategoryId;
    const nextDraft = switchJobDraftCategory(get().draft, subcategoryId);
    const notice =
      prevSelected !== null && prevSub !== subcategoryId && get().hasUnsavedChanges
        ? "CATEGORY_CHANGED"
        : null;
    set({
      selectedSubcategoryId: subcategoryId,
      draft: nextDraft,
      errors: [],
      hasUnsavedChanges: true,
      categoryNotice: notice,
    });
    get().recordRecentSubcategory(subcategoryId);
    scheduleDebouncedSave(get);
  },

  updateGroup: (index, patch) => {
    set((s) => {
      let noticeToSet = s.groupChangeNotice;
      const groups = s.draft.requirementGroups.map((g, idx) => {
        if (idx !== index) return g;
        if (s.draft.subcategoryId === "school-tuition") {
          const { group, notices } = pruneSchoolGroupWithNotices(g, patch, idx, s.draft.language);
          if (notices.length > 0) {
            noticeToSet = notices[0]!;
          }
          return group;
        }
        return { ...g, ...patch };
      });
      return {
        draft: normalizeJobDraftV2({ ...s.draft, requirementGroups: groups }),
        hasUnsavedChanges: true,
        errors: [],
        groupChangeNotice: noticeToSet,
      };
    });
    scheduleDebouncedSave(get);
  },

  addGroup: () => {
    set((s) => {
      if (s.draft.requirementGroups.length >= 10) return s;
      const next = createDefaultRequirementGroup(
        s.draft.subcategoryId,
        s.draft.requirementGroups.length,
      );
      return {
        draft: normalizeJobDraftV2({
          ...s.draft,
          requirementGroups: [...s.draft.requirementGroups, next],
        }),
        hasUnsavedChanges: true,
      };
    });
    scheduleDebouncedSave(get);
  },

  removeGroup: (index) => {
    set((s) => {
      if (s.draft.requirementGroups.length <= 1) return s;
      const remaining = s.draft.requirementGroups.filter((_, idx) => idx !== index);
      return {
        draft: normalizeJobDraftV2({ ...s.draft, requirementGroups: remaining }),
        hasUnsavedChanges: true,
      };
    });
    scheduleDebouncedSave(get);
  },

  setAnswer: (questionId, value) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        answers: { ...s.draft.answers, [questionId]: value },
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setTeachingMode: (teachingMode) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        teachingMode,
        teachingModeSelected: true,
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setTeachingDetails: (patch) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        ...patch,
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setTutorArrangement: (patch) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        tutorArrangement: { ...s.draft.tutorArrangement, ...patch },
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setLocation: (patch) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        location: { ...s.draft.location, ...patch },
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setSchedule: (patch) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        schedule: { ...s.draft.schedule, ...patch },
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setCompensation: (compensation) => {
    set((s) => ({
      draft: normalizeJobDraftV2({ ...s.draft, compensation, compensationSelected: true }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setDemo: (patch) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        demo: { ...s.draft.demo, ...patch },
        demoSelected: true,
      }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  setPreferences: (patch) => {
    set((s) => ({
      draft: normalizeJobDraftV2({
        ...s.draft,
        preferences: { ...s.draft.preferences, ...patch },
      }),
      hasUnsavedChanges: true,
    }));
    scheduleDebouncedSave(get);
  },

  toggleExtra: (extraId) => {
    set((s) => {
      const exists = s.draft.extras.includes(extraId);
      const nextExtras = exists
        ? s.draft.extras.filter((id) => id !== extraId)
        : [...s.draft.extras, extraId];
      return {
        draft: normalizeJobDraftV2({ ...s.draft, extras: nextExtras }),
        hasUnsavedChanges: true,
      };
    });
    scheduleDebouncedSave(get);
  },

  setCustomText: (patch) => {
    draftOperationEpoch += 1;
    set((s) => ({
      draft: normalizeJobDraftV2({ ...s.draft, ...patch }),
      hasUnsavedChanges: true,
      errors: [],
    }));
    scheduleDebouncedSave(get);
  },

  clearCategoryNotice: () => set({ categoryNotice: null }),
  clearGroupChangeNotice: () => set({ groupChangeNotice: null }),

  validateStage: (stage) => {
    const s = get();
    const rawStage = stage ?? s.stage;
    const targetStage: 1 | 2 | 3 = rawStage <= 1 ? 1 : rawStage === 2 ? 2 : 3;
    const normalized = normalizeJobDraftV2(s.draft);
    const validationTarget =
      targetStage === 1
        ? ({ ...normalized, subcategoryId: s.selectedSubcategoryId as SubcategoryId } as JobDraftV2)
        : normalized;
    const issues = validateJobStage(validationTarget, targetStage, normalized.language, {
      isEdit: s.mode === "edit",
    });
    set({ draft: normalized, errors: issues });
    return issues;
  },

  validateAll: () => {
    const s = get();
    const normalized = normalizeJobDraftV2(s.draft);
    const res = validateJobDraftV2(normalized, normalized.language, {
      isEdit: s.mode === "edit",
    });
    set({ draft: normalized, errors: res.issues });
    return res;
  },

  setSubmitting: (isSubmitting, expectedUserId) => {
    if (expectedUserId !== undefined && get().activeUserId !== expectedUserId) return;
    set({ isSubmitting });
  },
  setOfflinePendingRetry: (offlinePendingRetry, expectedUserId) => {
    if (expectedUserId !== undefined && get().activeUserId !== expectedUserId) return;
    set({ offlinePendingRetry });
  },
  rotateSubmissionKey: (expectedUserId) => {
    if (expectedUserId !== undefined && get().activeUserId !== expectedUserId) return;
    set({ submissionKey: generateSubmissionKey(), offlinePendingRetry: false });
  },

  recordRecentSubcategory: (subcategoryId) => {
    const userId = get().activeUserId;
    set((s) => {
      const next = [subcategoryId, ...s.recentSubcategories.filter((id) => id !== subcategoryId)].slice(0, 4);
      if (userId) {
        void Promise.resolve(
          secureStorage.setItem(getRecentStorageKey(userId), JSON.stringify(next)),
        ).catch(() => undefined);
      }
      return { recentSubcategories: next };
    });
  },
}));
