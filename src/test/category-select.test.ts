import { describe, expect, it } from "vitest";
import { selectCategory } from "@/lib/domain/category-select";

const cat = (id: string, parent_id: string | null = null) => ({
  id,
  parent_id,
  slug: id,
  name_my: id,
  name_en: id,
});
const all = [cat("food"), cat("rice", "food"), cat("drinks", "food"), cat("baby")];

describe("Marketplace category selection", () => {
  it("shows everything when no category is selected", () => {
    expect(selectCategory(all)).toEqual({ children: [], ids: [] });
    expect(selectCategory(all, "missing").ids).toEqual([]);
  });
  it("includes a main category's subcategories", () => {
    const picked = selectCategory(all, "food");
    expect(picked.main?.id).toBe("food");
    expect(picked.sub).toBeUndefined();
    expect(picked.children.map((c) => c.id)).toEqual(["rice", "drinks"]);
    expect(picked.ids).toEqual(["food", "rice", "drinks"]);
  });
  it("narrows to one subcategory and ignores one from another category", () => {
    expect(selectCategory(all, "food", "drinks").ids).toEqual(["drinks"]);
    expect(selectCategory(all, "baby", "drinks").ids).toEqual(["baby"]);
  });
  it("opens an old subcategory link inside its main category", () => {
    const picked = selectCategory(all, "rice");
    expect(picked.main?.id).toBe("food");
    expect(picked.sub?.id).toBe("rice");
    expect(picked.ids).toEqual(["rice"]);
  });
  it("has no subcategory row for a category without subcategories", () => {
    expect(selectCategory(all, "baby").children).toEqual([]);
  });
});
