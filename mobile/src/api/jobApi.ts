import { api, type ApiRequestOptions } from "./client";
import type { Job } from "./types";

export interface SearchJobsParams {
  latitude: number;
  longitude: number;
  radiusKm?: number;
  categoryId?: string | null;
  q?: string;
  cursor?: string;
  all?: boolean;
}

export interface SearchJobsResult {
  items: Job[];
  nextCursor: string | null;
}

export const jobApi = {
  searchJobs: async (
    params: SearchJobsParams,
    token?: string | null,
    options?: Pick<ApiRequestOptions, "signal">,
  ): Promise<SearchJobsResult> => {
    const searchParams = new URLSearchParams();
    searchParams.append("latitude", params.latitude.toString());
    searchParams.append("longitude", params.longitude.toString());
    if (params.radiusKm !== undefined) {
      searchParams.append("radiusKm", params.radiusKm.toString());
    }
    if (params.all) {
      searchParams.append("all", "true");
    }
    if (params.categoryId) searchParams.append("categoryId", params.categoryId);
    if (params.q?.trim()) searchParams.append("q", params.q.trim());
    if (params.cursor) searchParams.append("cursor", params.cursor);

    return api<SearchJobsResult>(`/jobs?${searchParams.toString()}`, undefined, "GET", token, options);
  },
};
