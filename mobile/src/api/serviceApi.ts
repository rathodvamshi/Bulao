import { tenDigitPhone, type Location } from "@bulao/domain";
import type { QueryClient } from "@tanstack/react-query";
import type { ServiceItem } from "../features/profile/types";
import { api, type ApiRequestOptions } from "./client";
import { invalidateServiceDomainQueries } from "./queryConfig";

export { tenDigitPhone };

export function servicePhoneVisible(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

export type ServiceSearchItem = {
  id: string; userId?: string; title: string; providerName: string; providerPhoto: string | null;
  shopPhotoUrl?: string | null; categoryIcon?: string; providerPhone?: string | null; ownerPhone?: string | null;
  providerVerified?: boolean | number; phoneVisible?: boolean | number;
  serviceMode?: string | null; offeredServices?: string[] | string;
  categoryId: string; category: string; area: string; distanceKm: number;
  rating: number | null; totalReviews: number; pricingModel: string | null; basePricePaise: number | null;
};

export const serviceApi = {
  mine: (options?: Pick<ApiRequestOptions, "signal">) =>
    api<ServiceItem[]>("/services/mine", undefined, "GET", undefined, options),
  detail: (id: string, options?: Pick<ApiRequestOptions, "signal">) =>
    api<ServiceItem>(`/services/${encodeURIComponent(id)}`, undefined, "GET", undefined, options),
  providerListings: (id: string, options?: Pick<ApiRequestOptions, "signal">) =>
    api<ServiceItem[]>(`/services/provider/${encodeURIComponent(id)}/listings`, undefined, "GET", undefined, options),
  search: (
    location: Location,
    categoryId: string,
    q: string,
    cursor: number,
    options?: Pick<ApiRequestOptions, "signal">,
  ) => {
    const params = new URLSearchParams({ latitude: String(location.latitude), longitude: String(location.longitude), radiusKm: "50", cursor: String(cursor) });
    if (categoryId) params.set("categoryId", categoryId);
    if (q.trim()) params.set("q", q.trim());
    return api<{ items: ServiceSearchItem[]; nextCursor: number | null }>(
      `/services?${params}`,
      undefined,
      "GET",
      undefined,
      options,
    );
  },
  request: (serviceId: string, location: Location, details: string, scheduledAt?: number) => {
    const area = String(location.area ?? "").trim();
    const latitude = Number(location.latitude);
    const longitude = Number(location.longitude);
    const cleanDetails = details.trim();
    if (area.length < 2 || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error("Choose a valid service location first.");
    }
    if (!cleanDetails) throw new Error("Add a few details about the service you need.");
    return api<{ id: string }>("/service-requests", {
      serviceId, area, latitude, longitude, details: cleanDetails,
      ...(scheduledAt === undefined ? {} : { scheduledAt: Math.floor(scheduledAt) }),
    });
  },
  submitRating: (serviceId: string, stars: number, feedback: string, images?: string[]) =>
    api<{ success: boolean; message: string; ratingId?: string }>(
      `/services/${encodeURIComponent(serviceId)}/ratings`,
      { stars, feedback, images: images || [] }
    ),
  getReviews: (serviceId: string, sort: string = "recent", cursor?: string | null, limit: number = 10) => {
    const params = new URLSearchParams({ sort, limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return api<{
      rating: number | null;
      totalReviews: number;
      ratingBreakdown: { stars1: number; stars2: number; stars3: number; stars4: number; stars5: number };
      reviews: Array<{
        id: string;
        stars: number;
        body?: string;
        feedback?: string;
        createdAt?: number;
        authorName?: string;
        authorPhoto?: string | null;
        images?: string[];
      }>;
      hasMore: boolean;
      nextCursor: string | null;
    }>(`/services/${encodeURIComponent(serviceId)}/reviews?${params}`);
  },
  deleteReview: (serviceId: string, ratingId: string) =>
    api<{ success: boolean; message: string }>(
      `/services/${encodeURIComponent(serviceId)}/ratings/${encodeURIComponent(ratingId)}`,
      undefined,
      "DELETE"
    ),
};

export async function invalidateServiceQueries(client: QueryClient, scopeId?: string) {
  await invalidateServiceDomainQueries(client, scopeId);
}
