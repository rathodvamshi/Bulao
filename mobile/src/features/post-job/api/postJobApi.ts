import type {
  ApplyJobV2Input,
  CloseJobV2Input,
  DemoActionInput,
  JobDraftV2,
  PublicJobProjectionV2,
  ReportJobV2Input,
  SupportedLanguage,
} from "@bulao/domain";
import { api } from "../../../api/client";

export type PostJobResponseV2 = {
  id: string;
  status: string;
  moderationStatus: "approved" | "requires_review" | "rejected";
  moderationReasons?: string[];
  schemaVersion: number;
  catalogueVersion?: number;
  title?: string;
  v2?: PublicJobProjectionV2;
  replayed?: boolean;
};

export type EditJobHydrationResponse = {
  jobId: string;
  status: string;
  moderationStatus: string;
  isLegacyV1: boolean;
  hiredCount: number;
  lockedFields: string[];
  draft: JobDraftV2;
};

export type UpdateJobResponseV2 = {
  id: string;
  updated: boolean;
  status: string;
  moderationStatus: string;
  changedSections: string[];
  isMaterial: boolean;
};

export async function publishJobV2(
  draft: JobDraftV2,
  submissionKey: string,
  tokenOverride?: string | null,
  organizationId?: string | null,
): Promise<PostJobResponseV2> {
  return api<PostJobResponseV2>(
    "/jobs",
    {
      ...draft,
      submissionKey,
      ...(organizationId !== undefined ? { organizationId } : {}),
    },
    "POST",
    tokenOverride,
  );
}

export async function fetchJobForEditV2(
  jobId: string,
  lang: SupportedLanguage = "en",
): Promise<EditJobHydrationResponse> {
  return api<EditJobHydrationResponse>(`/jobs/${jobId}/edit?lang=${lang}`, undefined, "GET");
}

export async function updateJobV2(
  jobId: string,
  draft: JobDraftV2,
  tokenOverride?: string | null,
): Promise<UpdateJobResponseV2> {
  return api<UpdateJobResponseV2>(`/jobs/${jobId}`, draft, "PUT", tokenOverride);
}

export async function repostJobV2(
  sourceJobId: string,
  opts?: { startsAt?: number; submissionKey?: string },
): Promise<PostJobResponseV2> {
  return api<PostJobResponseV2>(`/jobs/${sourceJobId}/repost`, opts ?? {}, "POST");
}

export async function closeJobV2(
  jobId: string,
  input: CloseJobV2Input,
): Promise<{ id: string; status: string; closeReason: string }> {
  return api(`/jobs/${jobId}/close`, input, "POST");
}

export async function applyToJobV2(
  jobId: string,
  input?: ApplyJobV2Input,
): Promise<{
  id: string;
  status?: string;
  jobId?: string;
  assignmentKey?: string | null;
  demoOffered?: boolean;
}> {
  return api(`/jobs/${jobId}/apply`, input ?? {}, "POST");
}

export async function manageJobDemoV2(
  jobId: string,
  input: DemoActionInput,
): Promise<{ jobId: string; interactionId: string; demoStatus: string; hireStatus: string }> {
  return api(`/jobs/${jobId}/demo`, input, "POST");
}

export async function reportJobV2(
  jobId: string,
  input: ReportJobV2Input,
): Promise<{ reported: boolean; jobId: string }> {
  return api(`/jobs/${jobId}/report`, input, "POST");
}
