import {
  LEGACY_COMPAT_CATEGORIES,
  MAIN_CATEGORIES,
  SUBCATEGORIES,
} from "./catalogue/categories";
import {
  SCHOOL_BOARD_STATES,
  SCHOOL_BOARDS,
  SCHOOL_CLASSES,
  SCHOOL_STREAMS,
  SCHOOL_SUBJECTS,
} from "./catalogue/subjects";
import { JOB_CATALOGUE_VERSION } from "./catalogue/version";

export type SeedCategoryRow = {
  id: string;
  kind: "job";
  name: string;
  description: string;
  sortOrder: number;
};

export type SeedRoleRow = {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  defaultPayPaise: number;
  defaultPayUnit: "hour" | "day" | "job" | "month";
  sortOrder: number;
};

export function getCatalogueDatabaseRecords(): {
  categories: SeedCategoryRow[];
  roles: SeedRoleRow[];
} {
  const categories: SeedCategoryRow[] = [
    ...MAIN_CATEGORIES.map((c) => ({
      id: c.id,
      kind: c.kind,
      name: c.name.en,
      description: c.description.en,
      sortOrder: c.sortOrder,
    })),
    ...LEGACY_COMPAT_CATEGORIES.map((c) => ({ ...c })),
  ];

  const roles: SeedRoleRow[] = [];
  const seenRoleIds = new Set<string>();

  for (const sub of SUBCATEGORIES) {
    seenRoleIds.add(sub.id);
    roles.push({
      id: sub.id,
      categoryId: sub.parentId,
      name: sub.name.en,
      description: sub.subtitle.en,
      defaultPayPaise: 300000,
      defaultPayUnit: "month",
      sortOrder: sub.sortOrder,
    });
    // Seed legacy alias roles cleanly mapped under the authoritative parent category so pre-V2 rows never break foreign-key/trigger checks
    for (const legacyId of sub.legacyRoleIds) {
      if (seenRoleIds.has(legacyId)) continue;
      seenRoleIds.add(legacyId);
      roles.push({
        id: legacyId,
        categoryId: sub.parentId,
        name: sub.name.en,
        description: `${sub.subtitle.en} (legacy alias)`,
        defaultPayPaise: 300000,
        defaultPayUnit: "month",
        sortOrder: 100 + roles.length,
      });
    }
  }

  return { categories, roles };
}

function sqlEscape(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function getSchoolAcademicCatalogueSnapshot() {
  return {
    catalogueVersion: JOB_CATALOGUE_VERSION,
    classes: SCHOOL_CLASSES.filter((c) => c.isActive !== false),
    boards: SCHOOL_BOARDS.filter((b) => b.isActive !== false),
    boardStates: SCHOOL_BOARD_STATES.filter((s) => s.isActive !== false),
    streams: SCHOOL_STREAMS.filter((s) => s.isActive !== false),
    subjects: SCHOOL_SUBJECTS.filter((s) => s.isActive !== false),
  };
}

export function generateCatalogueSqlSeed(): string {
  const { categories, roles } = getCatalogueDatabaseRecords();
  const lines: string[] = [
    "-- Generated from packages/domain authoritative catalogue. Do not hand-edit.",
  ];

  for (const c of categories) {
    lines.push(
      `INSERT INTO categories (id, kind, name, description, sort_order) VALUES (${sqlEscape(c.id)}, ${sqlEscape(c.kind)}, ${sqlEscape(c.name)}, ${sqlEscape(c.description)}, ${c.sortOrder}) ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, sort_order=excluded.sort_order;`,
    );
  }

  for (const r of roles) {
    lines.push(
      `INSERT INTO roles (id, category_id, name, description, default_pay_paise, default_pay_unit, sort_order) VALUES (${sqlEscape(r.id)}, ${sqlEscape(r.categoryId)}, ${sqlEscape(r.name)}, ${sqlEscape(r.description)}, ${r.defaultPayPaise}, ${sqlEscape(r.defaultPayUnit)}, ${r.sortOrder}) ON CONFLICT(id) DO UPDATE SET category_id=excluded.category_id, name=excluded.name, description=excluded.description, sort_order=excluded.sort_order;`,
    );
  }

  return lines.join("\n");
}
