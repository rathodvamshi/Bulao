import type { QueryClient } from "@tanstack/react-query";
import type { OrgType } from "@bulao/domain";
import type {
  MyOrganizationsResponse,
  OrganizationRecord,
} from "../../api/organizationApi";
import { queryKeys } from "../../api/queryConfig";
import type { CommonProfileData } from "./types";

export const LOCATION_NOT_SET_LABEL = "Location not set";

export interface BusinessIdentityTarget {
  id: string;
  name: string;
  area?: string | null;
  logoUrl?: string | null;
}

export interface OrganizationEditorFormState {
  name: string;
  orgType: OrgType;
  customOrgType: string;
  area: string;
  lat: number | null;
  lng: number | null;
  about: string;
  logoUrl: string | null;
  coverUrl: string | null;
  hasPendingLogoAsset: boolean;
  hasPendingCoverAsset: boolean;
  registrationId: string;
  usesJobs: boolean;
  usesServices: boolean;
  isActive: boolean;
}

export type OrganizationEditorTarget =
  | { mode: "create"; organization: null }
  | { mode: "edit"; organization: OrganizationRecord }
  | { mode: "unavailable"; organization: null; reason: "missing_id" | "not_found" };

export function formatIdentityArea(area?: string | null): string {
  const trimmed = typeof area === "string" ? area.trim() : "";
  return trimmed || LOCATION_NOT_SET_LABEL;
}

/**
 * Builds a minimal PATCH /users/me payload when renaming the personal profile.
 * Never persists browsing location or hardcoded placeholder strings.
 */
export function buildPersonalProfilePatch(
  currentName: string | null | undefined,
  nextName: string,
): { name: string } | null {
  const normalizedCurrent = (currentName ?? "").trim();
  const normalizedNext = nextName.trim();
  if (normalizedNext.length < 2 || normalizedNext === normalizedCurrent) {
    return null;
  }
  return { name: normalizedNext };
}

/**
 * Resolves whether the organization editor is creating a brand-new organization
 * or editing an explicit organization ID. Never silently falls back to another
 * organization or turns a missing edit target into creation.
 */
export function resolveOrganizationEditorTarget(params: {
  isCreateMode: boolean;
  targetOrgId?: string | null;
  items: readonly OrganizationRecord[];
}): OrganizationEditorTarget {
  const { isCreateMode, targetOrgId, items } = params;
  if (isCreateMode) {
    return { mode: "create", organization: null };
  }
  const cleanId = typeof targetOrgId === "string" ? targetOrgId.trim() : "";
  if (!cleanId) {
    return { mode: "unavailable", organization: null, reason: "missing_id" };
  }
  const match = items.find((item) => item.id === cleanId);
  if (!match) {
    return { mode: "unavailable", organization: null, reason: "not_found" };
  }
  return { mode: "edit", organization: match };
}

export function isOrganizationFormDirty(params: {
  existing: OrganizationRecord | null;
  form: OrganizationEditorFormState;
}): boolean {
  const { existing, form } = params;
  if (!existing) {
    return Boolean(
      form.name.trim() ||
        form.customOrgType.trim() ||
        form.area.trim() ||
        form.lat !== null ||
        form.lng !== null ||
        form.about.trim() ||
        form.hasPendingLogoAsset ||
        form.hasPendingCoverAsset ||
        form.logoUrl !== null ||
        form.coverUrl !== null ||
        form.registrationId.trim(),
    );
  }

  const baseOrgType = (existing.orgType as OrgType) || "other";
  const baseCustomType = baseOrgType === "other" ? (existing.customOrgType || "") : "";
  const currentCustomType = form.orgType === "other" ? form.customOrgType : "";

  return (
    form.name.trim() !== existing.name ||
    form.orgType !== baseOrgType ||
    currentCustomType.trim() !== baseCustomType.trim() ||
    form.area.trim() !== existing.area ||
    form.lat !== existing.coarseLat ||
    form.lng !== existing.coarseLng ||
    form.about.trim() !== (existing.about || "") ||
    form.hasPendingLogoAsset ||
    form.hasPendingCoverAsset ||
    form.logoUrl !== (existing.logoUrl || null) ||
    form.coverUrl !== (existing.coverUrl || null) ||
    form.registrationId.trim() !== (existing.registrationId || "") ||
    form.usesJobs !== existing.usesJobs ||
    form.usesServices !== existing.usesServices ||
    form.isActive !== (existing.status === "active")
  );
}

/**
 * Produces an organization PATCH payload containing ONLY intentionally changed fields.
 * A name-only edit will never send area or coordinates.
 */
export function buildOrganizationUpdatePatch(params: {
  existing: OrganizationRecord;
  form: Omit<OrganizationEditorFormState, "hasPendingLogoAsset" | "hasPendingCoverAsset">;
  finalLogoUrl: string | null;
  finalCoverUrl: string | null;
}): Partial<{
  name: string;
  orgType: OrgType;
  customOrgType: string | null;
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
}> {
  const { existing, form, finalLogoUrl, finalCoverUrl } = params;
  const patch: Record<string, unknown> = {};

  const trimmedName = form.name.trim();
  if (trimmedName !== existing.name) {
    patch.name = trimmedName;
  }

  const baseOrgType = (existing.orgType as OrgType) || "other";
  const baseCustom = baseOrgType === "other" ? (existing.customOrgType || "").trim() || null : null;
  const nextCustom = form.orgType === "other" ? form.customOrgType.trim() || null : null;
  if (form.orgType !== baseOrgType || nextCustom !== baseCustom) {
    patch.orgType = form.orgType;
    patch.customOrgType = nextCustom;
  }

  const trimmedArea = form.area.trim();
  const locationChanged =
    trimmedArea !== existing.area ||
    form.lat !== existing.coarseLat ||
    form.lng !== existing.coarseLng;
  if (locationChanged) {
    patch.area = trimmedArea;
    if (form.lat !== null && form.lng !== null) {
      patch.latitude = form.lat;
      patch.longitude = form.lng;
    }
  }

  const trimmedAbout = form.about.trim();
  if (trimmedAbout !== (existing.about || "")) {
    patch.about = trimmedAbout;
  }

  if (finalLogoUrl !== (existing.logoUrl || null)) {
    patch.logoUrl = finalLogoUrl;
  }

  if (finalCoverUrl !== (existing.coverUrl || null)) {
    patch.coverUrl = finalCoverUrl;
  }

  if (form.usesJobs !== existing.usesJobs) {
    patch.usesJobs = form.usesJobs;
  }

  if (form.usesServices !== existing.usesServices) {
    patch.usesServices = form.usesServices;
  }

  const nextRegId = form.registrationId.trim() || null;
  if (nextRegId !== (existing.registrationId || null)) {
    patch.registrationId = nextRegId;
  }

  const nextStatus = form.isActive ? "active" : "inactive";
  if (nextStatus !== existing.status) {
    patch.status = nextStatus;
  }

  return patch as ReturnType<typeof buildOrganizationUpdatePatch>;
}

export function shouldHydrateOrganizationForm(params: {
  hydratedOrgId: string | null;
  hydratedUpdatedAt: number | null;
  existing: OrganizationRecord;
  form: OrganizationEditorFormState;
}): boolean {
  const { hydratedOrgId, hydratedUpdatedAt, existing, form } = params;
  const switchedTarget = hydratedOrgId !== existing.id;
  if (switchedTarget) return true;
  const formDirty = isOrganizationFormDirty({ existing, form });
  return hydratedUpdatedAt !== existing.updatedAt && !formDirty;
}

export async function uploadOrganizationPendingAssets<
  TAsset,
  TUploaded extends { mediumUrl: string; fullUrl: string; thumbnailUrl?: string },
>(params: {
  logoUrl: string | null;
  coverUrl: string | null;
  pendingLogoAsset: TAsset | null;
  pendingCoverAsset: TAsset | null;
  preferCoverField?: boolean;
  uploadAsset: (
    asset: TAsset,
    purpose: "organization_logo" | "organization_cover",
  ) => Promise<TUploaded>;
  isTargetValid: () => boolean;
  onLogoStateChange?: (uploading: boolean) => void;
  onCoverStateChange?: (uploading: boolean) => void;
  onLogoConfirmed?: (confirmedUrl: string) => void;
  onCoverConfirmed?: (confirmedUrl: string) => void;
}): Promise<{ finalLogoUrl: string | null; finalCoverUrl: string | null }> {
  const {
    logoUrl,
    coverUrl,
    pendingLogoAsset,
    pendingCoverAsset,
    uploadAsset,
    isTargetValid,
    onLogoStateChange,
    onCoverStateChange,
    onLogoConfirmed,
    onCoverConfirmed,
  } = params;

  let finalLogoUrl = logoUrl;
  let finalCoverUrl = coverUrl;

  const tasks: Promise<void>[] = [];

  if (pendingLogoAsset) {
    tasks.push(
      (async () => {
        onLogoStateChange?.(true);
        try {
          const uploaded = await uploadAsset(pendingLogoAsset, "organization_logo");
          const confirmedUrl = uploaded.mediumUrl || uploaded.fullUrl || uploaded.thumbnailUrl || "";
          if (!confirmedUrl) {
            throw new Error("Uploaded business logo URL was missing.");
          }
          if (isTargetValid()) {
            finalLogoUrl = confirmedUrl;
            onLogoConfirmed?.(confirmedUrl);
          }
        } finally {
          onLogoStateChange?.(false);
        }
      })(),
    );
  }

  if (pendingCoverAsset) {
    tasks.push(
      (async () => {
        onCoverStateChange?.(true);
        try {
          const uploaded = await uploadAsset(pendingCoverAsset, "organization_cover");
          const confirmedUrl = uploaded.fullUrl || uploaded.mediumUrl || uploaded.thumbnailUrl || "";
          if (!confirmedUrl) {
            throw new Error("Uploaded business cover URL was missing.");
          }
          if (isTargetValid()) {
            finalCoverUrl = confirmedUrl;
            onCoverConfirmed?.(confirmedUrl);
          }
        } finally {
          onCoverStateChange?.(false);
        }
      })(),
    );
  }

  if (tasks.length > 0) {
    // Settle every in-flight upload before returning/failing so any already
    // confirmed URL stays saved and saveLock stays active until all settle.
    const results = await Promise.allSettled(tasks);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) {
      throw failed.reason instanceof Error ? failed.reason : new Error(String(failed.reason));
    }
  }

  return { finalLogoUrl, finalCoverUrl };
}

export function upsertOrganizationInMineCache(
  current: MyOrganizationsResponse | undefined,
  org: OrganizationRecord,
): MyOrganizationsResponse | undefined {
  if (!current) return current;
  const exists = current.items.some((item) => item.id === org.id);
  const nextItems = exists
    ? current.items.map((item) => {
        if (item.id === org.id) return org;
        if (org.status === "active" && item.status === "active") {
          return { ...item, status: "inactive" as const };
        }
        return item;
      })
    : [
        org,
        ...current.items.map((item) =>
          org.status === "active" && item.status === "active"
            ? { ...item, status: "inactive" as const }
            : item,
        ),
      ];
  const active = nextItems.find((item) => item.status === "active") ?? null;
  return { ...current, items: nextItems, active };
}

/**
 * Updates ONLY the current user's personal identity caches (`me` + personal `profiles`).
 * Never touches `my-organization`, `org-detail`, or another account's cache,
 * and never overwrites a `provider` profile dossier currently displaying an active Business.
 */
export function updateScopedPersonalCaches(
  client: QueryClient,
  scopeId: string,
  fields: Partial<Pick<CommonProfileData, "name" | "photoUrl" | "phone" | "phoneVerified">>,
): void {
  client.setQueryData<CommonProfileData>(queryKeys.me(scopeId), (old) =>
    old ? { ...old, ...fields } : old,
  );
  for (const role of ["provider", "seeker", "service"] as const) {
    client.setQueryData<Record<string, unknown>>(queryKeys.profiles(scopeId, role), (old) => {
      if (!old || typeof old !== "object") return old;
      if (role === "provider" && old.isBusiness === true) return old;
      return { ...old, ...fields };
    });
  }
}

export function updateScopedBusinessCaches(
  client: QueryClient,
  scopeId: string,
  updated: OrganizationRecord,
): void {
  client.setQueryData<MyOrganizationsResponse>(
    queryKeys.myOrganization(scopeId),
    (old) => upsertOrganizationInMineCache(old, updated),
  );
  client.setQueryData<Record<string, unknown>>(
    queryKeys.organizationDetail(updated.id, scopeId),
    (old) =>
      old && typeof old === "object"
        ? {
            ...old,
            name: updated.name,
            orgType: updated.orgType,
            customOrgType: updated.customOrgType ?? null,
            area: updated.area,
            coarseLat: updated.coarseLat,
            coarseLng: updated.coarseLng,
            about: updated.about,
            logoUrl: updated.logoUrl,
            coverUrl: updated.coverUrl,
            usesJobs: updated.usesJobs,
            usesServices: updated.usesServices,
            status: updated.status,
            updatedAt: updated.updatedAt,
          }
        : old,
  );
  if (updated.status === "active") {
    client.setQueryData<Record<string, unknown>>(queryKeys.profiles(scopeId, "provider"), (old) => {
      if (!old || typeof old !== "object" || old.isBusiness !== true) return old;
      return {
        ...old,
        name: updated.name,
        area: updated.area,
        photoUrl: updated.logoUrl ?? null,
        coverUrl: updated.coverUrl,
        organization: updated,
      };
    });
  }
}
