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

      markJobSeen: (jobId: string, currentApplicantCount: number) => {
        const state = get();
        const prev = state.seenApplicantCounts[jobId] || 0;
        const next = Math.max(prev, currentApplicantCount);
        if (next === prev) return;
        const nextCounts = { ...state.seenApplicantCounts, [jobId]: next };
        set({
          seenApplicantCounts: nextCounts,
          ...(state.activeUserId
            ? {
                byUser: {
                  ...state.byUser,
                  [state.activeUserId]: {
                    seenApplicantCounts: nextCounts,
                    workerAdjustments: state.workerAdjustments,
                  },
                },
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
        set({
          seenApplicantCounts: nextCounts,
          ...(state.activeUserId
            ? {
                byUser: {
                  ...state.byUser,
                  [state.activeUserId]: {
                    seenApplicantCounts: nextCounts,
                    workerAdjustments: state.workerAdjustments,
                  },
                },
              }
            : {}),
        });
      },

      isJobUnseen: (jobId: string, currentApplicantCount: number) => {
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

      getAdjustedWorkers: (jobId: string, baseWorkers: number = 1) => {
        const added = get().workerAdjustments[jobId] || 0;
        return Math.max(1, (baseWorkers || 1) + added);
      },

      incrementWorkers: (jobId: string) => {
        const state = get();
        const currentAdded = state.workerAdjustments[jobId] || 0;
        const nextAdded = currentAdded + 1;
        const nextAdjustments = {
          ...state.workerAdjustments,
          [jobId]: nextAdded,
        };
        set({
          workerAdjustments: nextAdjustments,
          ...(state.activeUserId
            ? {
                byUser: {
                  ...state.byUser,
                  [state.activeUserId]: {
                    seenApplicantCounts: state.seenApplicantCounts,
                    workerAdjustments: nextAdjustments,
                  },
                },
              }
            : {}),
        });
        return nextAdded;
      },
    }),
    {
      name: "bulao-jobs-notification-store",
      storage: createJSONStorage(() => secureStorage),
      // Persist only account-scoped entries so active memory never leaks across accounts on restart.
      partialize: (state) => ({ byUser: state.byUser }),
    }
  )
);
