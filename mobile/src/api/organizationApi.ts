import type { OrgReportReason, OrgSortOption, OrgType } from "@bulao/domain";
import { api } from "./client";

export interface OrganizationRecord {
  id: string;
  ownerUserId: string;
  handle: string;
  name: string;
  orgType: OrgType;
  customOrgType?: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  about: string;
  area: string;
  coarseLat: number;
  coarseLng: number;
  usesJobs: boolean;
  usesServices: boolean;
  verificationStatus: "unverified" | "pending" | "verified" | "suspended";
  activeJobsCount: number;
  totalHiresCount: number;
  status: "active" | "inactive" | "archived";
  createdAt: number;
  updatedAt: number;
  registrationId?: string | null;
  followersCount?: number;
  nameChangedAt?: number | null;
}

export interface OrganizationSearchItem extends OrganizationRecord {
  rating: number | null;
  totalReviews: number;
  isNew: boolean;
  distanceKm: number | null;
}

export interface OrganizationSearchResponse {
  items: OrganizationSearchItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface OrganizationPublicProfile extends OrganizationSearchItem {
  followersCount: number;
  isOwner: boolean;
  isFollowing: boolean;
  activeJobs: any[];
  services: any[];
}

export interface OrganizationSearchParams {
  q?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  sort?: OrgSortOption;
  orgType?: OrgType;
  hiringNow?: boolean;
  verifiedOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface MyOrganizationsResponse {
  active: OrganizationRecord | null;
  items: OrganizationRecord[];
  maxOrgs: number;
}

export const organizationApi = {
  getMine(token: string, signal?: AbortSignal) {
    return api<MyOrganizationsResponse>(
      "/organizations/mine",
      undefined,
      "GET",
      token,
      { signal },
    );
  },

  activate(token: string, id: string) {
    return api<OrganizationRecord>(
      `/organizations/${encodeURIComponent(id)}/activate`,
      {},
      "POST",
      token,
    );
  },

  create(
    token: string,
    payload: {
      name: string;
      orgType: OrgType;
      customOrgType?: string | null;
      area: string;
      latitude: number;
      longitude: number;
      about?: string;
      logoUrl?: string | null;
      coverUrl?: string | null;
      usesJobs: boolean;
      usesServices: boolean;
      registrationId?: string | null;
    },
  ) {
    return api<OrganizationRecord>("/organizations", payload, "POST", token);
  },

  update(
    token: string,
    id: string,
    payload: Partial<{
      name: string;
      orgType: OrgType;
      customOrgType?: string | null;
      area: string;
      latitude: number;
      longitude: number;
      about: string;
      logoUrl: string | null;
      coverUrl: string | null;
      usesJobs: boolean;
      usesServices: boolean;
      registrationId: string | null;
      status: "active" | "inactive";
    }>,
  ) {
    return api<OrganizationRecord>(
      `/organizations/${encodeURIComponent(id)}`,
      payload,
      "PATCH",
      token,
    );
  },

  remove(
    token: string,
    id: string,
    activeJobsAction: "revert_to_personal" | "close_jobs" = "revert_to_personal",
  ) {
    return api<{ deleted: boolean }>(
      `/organizations/${encodeURIComponent(id)}`,
      { activeJobsAction },
      "DELETE",
      token,
    );
  },

  search(params: OrganizationSearchParams, token?: string | null, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.lat !== undefined) qs.set("lat", String(params.lat));
    if (params.lng !== undefined) qs.set("lng", String(params.lng));
    if (params.radiusKm !== undefined) qs.set("radiusKm", String(params.radiusKm));
    if (params.sort) qs.set("sort", params.sort);
    if (params.orgType) qs.set("orgType", params.orgType);
    if (params.hiringNow) qs.set("hiringNow", "true");
    if (params.verifiedOnly) qs.set("verifiedOnly", "true");
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    return api<OrganizationSearchResponse>(
      `/organizations/search?${qs.toString()}`,
      undefined,
      "GET",
      token || undefined,
      { signal },
    );
  },

  getPublic(idOrHandle: string, token?: string | null, signal?: AbortSignal) {
    return api<OrganizationPublicProfile>(
      `/organizations/${encodeURIComponent(idOrHandle)}`,
      undefined,
      "GET",
      token || undefined,
      { signal },
    );
  },

  follow(token: string, id: string) {
    return api<{ following: boolean }>(
      `/organizations/${encodeURIComponent(id)}/follow`,
      {},
      "POST",
      token,
    );
  },

  unfollow(token: string, id: string) {
    return api<{ following: boolean }>(
      `/organizations/${encodeURIComponent(id)}/follow`,
      undefined,
      "DELETE",
      token,
    );
  },

  report(token: string, id: string, reason: OrgReportReason, details = "") {
    return api<{ reported: boolean }>(
      `/organizations/${encodeURIComponent(id)}/report`,
      { reason, details },
      "POST",
      token,
    );
  },
};
