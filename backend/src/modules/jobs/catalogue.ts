import {
  AUTHORITATIVE_CATALOGUE,
  JOB_CATALOGUE_VERSION,
  LEGACY_COMPAT_CATEGORIES,
  MAIN_CATEGORIES,
  SUBCATEGORIES,
  SUBCATEGORY_BY_ID,
  mapLegacyRoleToSubcategory,
  type SubcategoryId,
} from "@bulao/domain";
import { ApiError } from "../../middleware/errors";

const ALLOWED_LEGACY_CATEGORY_IDS = new Set(LEGACY_COMPAT_CATEGORIES.map((c) => c.id));
const ALLOWED_MAIN_CATEGORY_IDS = new Set<string>(MAIN_CATEGORIES.map((c) => c.id));

const LEGACY_ROLE_ID_SET = new Set<string>();
for (const sub of SUBCATEGORIES) {
  LEGACY_ROLE_ID_SET.add(sub.id);
  for (const r of sub.legacyRoleIds) {
    LEGACY_ROLE_ID_SET.add(r);
  }
}

export function getCataloguePayloadWithEtag() {
  return {
    etag: `W/"job-catalogue-${JOB_CATALOGUE_VERSION}"`,
    version: JOB_CATALOGUE_VERSION,
    catalogue: AUTHORITATIVE_CATALOGUE,
  };
}

/**
 * Validates submitted category/role identifiers against the authoritative domain catalogue
 * (or preserves explicit legacy compatibility category/role pairs during migration without
 * ever auto-creating unapproved arbitrary rows in categories/roles).
 */
export function resolveAuthoritativeCategoryAndRole(
  rawCategoryId: string,
  rawRoleId: string,
): {
  categoryId: string;
  roleId: string;
  subcategoryId: SubcategoryId;
  isLegacyMapping: boolean;
} {
  const cat = (rawCategoryId || "").trim();
  const role = (rawRoleId || "").trim();

  if (SUBCATEGORY_BY_ID.has(role as SubcategoryId)) {
    const sub = SUBCATEGORY_BY_ID.get(role as SubcategoryId)!;
    return {
      categoryId: sub.parentId,
      roleId: sub.id,
      subcategoryId: sub.id,
      isLegacyMapping: cat !== sub.parentId,
    };
  }

  if (LEGACY_ROLE_ID_SET.has(role.toLowerCase())) {
    const mapped = mapLegacyRoleToSubcategory(role, cat);
    const sub = SUBCATEGORY_BY_ID.get(mapped)!;
    return {
      categoryId: sub.parentId,
      roleId: mapped,
      subcategoryId: mapped,
      isLegacyMapping: true,
    };
  }

  if (ALLOWED_LEGACY_CATEGORY_IDS.has(cat)) {
    // Allow existing non-tutor legacy categories during deprecation without inventing roles in DB
    return {
      categoryId: "other",
      roleId: "other-role",
      subcategoryId: "other-role",
      isLegacyMapping: true,
    };
  }

  if (ALLOWED_MAIN_CATEGORY_IDS.has(cat) && role === "other-role") {
    return {
      categoryId: "other",
      roleId: "other-role",
      subcategoryId: "other-role",
      isLegacyMapping: false,
    };
  }

  throw new ApiError(
    "INVALID_CATEGORY_OR_ROLE",
    422,
    "The selected category or role is not in the active catalogue. Refresh the catalogue and try again.",
  );
}
