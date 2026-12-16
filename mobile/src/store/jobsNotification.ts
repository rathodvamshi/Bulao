import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { secureStorage } from "./secureStorage";

export type SimpleJob = {
  id: string;
  applicantCount: number;
};

type UserNotificationState = {
  seenApplicantCounts: Record<string, number>;
  workerAdjustments: Record<string, number>;
};

const EMPTY_USER_STATE: UserNotificationState = {
  seenApplicantCounts: {},
  workerAdjustments: {},
};

const MAX_JOBS_PER_USER = 100;
const MAX_PERSISTED_USERS = 5;

function capRecord(rec: Record<string, number>, max: number): Record<string, number> {
  const keys = Object.keys(rec);
  if (keys.length <= max) return rec;
  const trimmed: Record<string, number> = {};
  for (const k of keys.slice(keys.length - max)) {
    trimmed[k] = rec[k]!;
  }
  return trimmed;
}

function capByUser(
  byUser: Record<string, UserNotificationState>,
  activeUserId: string,
  nextState: UserNotificationState,
): Record<string, UserNotificationState> {
  const next: Record<string, UserNotificationState> = { ...byUser, [activeUserId]: nextState };
  const userIds = Object.keys(next);
  if (userIds.length <= MAX_PERSISTED_USERS) return next;
  const trimmed: Record<string, UserNotificationState> = {};
  for (const id of userIds.slice(userIds.length - MAX_PERSISTED_USERS)) {
    trimmed[id] = next[id]!;
  }
  return trimmed;
}

interface JobsNotificationState {
  activeUserId: string | null;
  seenApplicantCounts: Record<string, number>; // jobId -> applicantCount when last seen
  workerAdjustments: Record<string, number>; // jobId -> added workers count
  byUser: Record<string, UserNotificationState>;
  setActiveUser: (userId: string | null) => void;
  markJobSeen: (jobId: string, currentApplicantCount: number) => void;
  markAllJobsSeen: (jobs: SimpleJob[]) => void;
  isJobUnseen: (jobId: string, currentApplicantCount: number) => boolean;
  hasAnyUnseenJobs: (jobs?: SimpleJob[]) => boolean;
  getAdjustedWorkers: (jobId: string, baseWorkers?: number) => number;
  incrementWorkers: (jobId: string) => number;
}

export const useJobsNotification = create<JobsNotificationState>()(
  persist(
    (set, get) => ({
      activeUserId: null,
      seenApplicantCounts: {},
      workerAdjustments: {},
      byUser: {},

      setActiveUser: (userId) => {
        const current = get();
        if (current.activeUserId === userId) return;
        const scoped = userId ? current.byUser[userId] ?? EMPTY_USER_STATE : EMPTY_USER_STATE;
        set({
          activeUserId: userId,
          seenApplicantCounts: { ...scoped.seenApplicantCounts },
          workerAdjustments: { ...scoped.workerAdjustments },
        });
      },

      markJobSeen: (jobId, currentApplicantCount) => {
        const state = get();
        const prev = state.seenApplicantCounts[jobId] || 0;
        const next = Math.max(prev, currentApplicantCount);
        if (next === prev) return;
        const nextCounts = capRecord({ ...state.seenApplicantCounts, [jobId]: next }, MAX_JOBS_PER_USER);
        set({
          seenApplicantCounts: nextCounts,
          ...(state.activeUserId
            ? {
                byUser: capByUser(state.byUser, state.activeUserId, {
                  seenApplicantCounts: nextCounts,
                  workerAdjustments: state.workerAdjustments,
                }),
              }
            : {}),
        });
      },

      markAllJobsSeen: (jobs) => {
        const state = get();
        let changed = false;
        const nextCounts: Record<string, number> = { ...state.seenApplicantCounts };
        jobs.forEach((j) => {
          const prev = nextCounts[j.id] || 0;
          const next = Math.max(prev, j.applicantCount || 0);
          if (next !== prev) {
            nextCounts[j.id] = next;
            changed = true;
          }
        });
        if (!changed) return;
        const cappedCounts = capRecord(nextCounts, MAX_JOBS_PER_USER);
        set({
          seenApplicantCounts: cappedCounts,
          ...(state.activeUserId
            ? {
                byUser: capByUser(state.byUser, state.activeUserId, {
                  seenApplicantCounts: cappedCounts,
                  workerAdjustments: state.workerAdjustments,
                }),
              }
            : {}),
        });
      },

      isJobUnseen: (jobId, currentApplicantCount) => {
        if (!currentApplicantCount || currentApplicantCount <= 0) return false;
        const seenCount = get().seenApplicantCounts[jobId] || 0;
        return currentApplicantCount > seenCount;
      },

      hasAnyUnseenJobs: (jobs) => {
        if (!jobs || jobs.length === 0) return false;
        const { seenApplicantCounts } = get();
        return jobs.some((j) => {
          const count = j.applicantCount || 0;
          if (count <= 0) return false;
          const seen = seenApplicantCounts[j.id] || 0;
          return count > seen;
        });
      },

      getAdjustedWorkers: (jobId, baseWorkers = 1) => {
        const added = get().workerAdjustments[jobId] || 0;
        return Math.max(1, (baseWorkers || 1) + added);
      },

      incrementWorkers: (jobId) => {
        const state = get();
        const currentAdded = state.workerAdjustments[jobId] || 0;
        const nextAdded = currentAdded + 1;
        const nextAdjustments = capRecord(
          {
            ...state.workerAdjustments,
            [jobId]: nextAdded,
          },
          MAX_JOBS_PER_USER,
        );
        set({
          workerAdjustments: nextAdjustments,
          ...(state.activeUserId
            ? {
                byUser: capByUser(state.byUser, state.activeUserId, {
                  seenApplicantCounts: state.seenApplicantCounts,
                  workerAdjustments: nextAdjustments,
                }),
              }
            : {}),
        });
        return nextAdded;
      },
    }),
    {
      name: "bulao-jobs-notification-store",
      version: 2,
      storage: createJSONStorage(() => secureStorage),
      // Drop legacy v0/v1 unscoped top-level data so it can never leak into another account.
      migrate: (persistedState: any) => ({
        byUser:
          persistedState && typeof persistedState === "object" && persistedState.byUser && typeof persistedState.byUser === "object"
            ? persistedState.byUser
            : {},
      }),
      partialize: (state) => ({ byUser: state.byUser }),
    }
  )
);
