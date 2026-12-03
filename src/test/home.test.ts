import { describe, expect, it } from "vitest";
import { homeShopSections, uniqueArrivals } from "@/lib/domain/home";
import { categoryImage } from "@/lib/category-images";

describe("homepage selection", () => {
  it("keeps up to eight non-food shops in existing priority order", () => {
    const shops = Array.from({ length: 10 }, (_, id) => ({ id, category_id: "other" }));
    expect(homeShopSections(shops, "food").featured.map((shop) => shop.id)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
  });
  it("keeps up to four food shops in the separate section", () => {
    const shops = Array.from({ length: 6 }, (_, id) => ({ id, category_id: "food" }));
    const result = homeShopSections(shops, "food");
    expect(result.food.map((shop) => shop.id)).toEqual([0, 1, 2, 3]);
    expect(result.featured).toHaveLength(0);
  });
  it("never repeats a product while retaining creation-date query order", () => {
    expect(uniqueArrivals([{ id: "new" }, { id: "old" }, { id: "new" }])).toEqual([
      { id: "new" },
      { id: "old" },
    ]);
  });
});

describe("category artwork compatibility", () => {
  it("supports existing single-argument consumers and all three variants", () => {
    expect(categoryImage("food")).toBe("/bago-assets/categories/food-384.webp");
    expect(categoryImage("food", "full")).toBe("/bago-assets/categories/food-768.webp");
    expect(categoryImage("food", "square")).toBe("/bago-assets/categories/food-square-512.webp");
  });
  it("keeps unknown and missing artwork safe", () => {
    expect(categoryImage("unknown")).toBeNull();
    expect(categoryImage(null)).toBeNull();
  });
});
