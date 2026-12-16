import { describe, expect, it } from "vitest";
import {
  AUTHORITATIVE_CATALOGUE,
  MAIN_CATEGORIES,
  SUBCATEGORIES,
  createDefaultJobDraftV2,
  generateDeterministicJobTitle,
  generateJobTextBundle,
  resolveParentCategoryId,
  searchCatalogueSubcategories,
  validateJobDraftV2,
} from "@bulao/domain";

describe("V2 authoritative job catalogue & deterministic generators", () => {
  it("defines the 3 canonical main categories and 7 direct subcategories", () => {
    expect(MAIN_CATEGORIES.map((c) => c.id)).toEqual([
      "tuition",
      "education-training",
      "other",
    ]);
    expect(SUBCATEGORIES.map((s) => s.id)).toEqual([
      "school-tuition",
      "college-tuition",
      "competitive-exams",
      "computer-it-courses",
      "vocational-skills",
      "languages-creative",
      "other-role",
    ]);
    expect(resolveParentCategoryId("school-tuition")).toBe("tuition");
    expect(resolveParentCategoryId("competitive-exams")).toBe("education-training");
    expect(resolveParentCategoryId("other-role")).toBe("other");
  });

  it("supports trilingual and typo-tolerant local category search", () => {
    expect(searchCatalogueSubcategories("tution")[0]?.subcategory.id).toBe("school-tuition");
    expect(searchCatalogueSubcategories("గణితం", "te")[0]?.subcategory.id).toBe("school-tuition");
    expect(searchCatalogueSubcategories("गणित", "hi")[0]?.subcategory.id).toBe("school-tuition");
    expect(searchCatalogueSubcategories("eamcet")[0]?.subcategory.id).toBe("competitive-exams");
    expect(searchCatalogueSubcategories("python")[0]?.subcategory.id).toBe("computer-it-courses");
    expect(searchCatalogueSubcategories("kuchipudi")[0]?.subcategory.id).toBe("languages-creative");
  });

  it("generates deterministic localized titles and descriptions in en, te, and hi", () => {
    const draft = createDefaultJobDraftV2({ subcategoryId: "school-tuition" });
    draft.requirementGroups = [
      {
        id: "group-1",
        studentCount: 1,
        classId: "class-10",
        boardId: "cbse",
        topicIds: [],
        subjectIds: ["mathematics", "science"],
      },
    ];
    draft.location = {
      ...draft.location,
      area: "Madhapur",
      city: "Hyderabad",
      latitude: 17.44,
      longitude: 78.39,
    };

    const enTitle = generateDeterministicJobTitle(draft, "en");
    const teTitle = generateDeterministicJobTitle(draft, "te");
    const hiTitle = generateDeterministicJobTitle(draft, "hi");

    expect(enTitle).toContain("CBSE");
    expect(enTitle).toContain("Maths");
    expect(teTitle.length).toBeGreaterThan(5);
    expect(hiTitle.length).toBeGreaterThan(5);
    expect(enTitle).not.toMatch(/need a need/i);

    const bundle = generateJobTextBundle(draft, "en");
    expect(bundle.description).toContain("School tuition");
    expect(bundle.compensationLabel).toContain("₹");

    const validation = validateJobDraftV2(draft, "en");
    expect(validation.valid).toBe(true);
    expect(AUTHORITATIVE_CATALOGUE.catalogueVersion).toBeGreaterThan(0);
  });
});
