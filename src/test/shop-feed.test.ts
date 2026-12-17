import { expect, it } from "vitest";
import {
  categoryScopeIds,
  productsForShopCategory,
  shopCategoryChips,
} from "@/lib/domain/shop-feed";

const categories = [
  { id: "fashion", parent_id: null, name_my: "အဝတ်အထည်", name_en: "Fashion" },
  { id: "men", parent_id: "fashion", name_my: "အမျိုးသားဝတ်", name_en: "Men's Clothing" },
  { id: "shirts", parent_id: "men", name_my: "အင်္ကျီ", name_en: "Shirts" },
  { id: "women", parent_id: "fashion", name_my: "အမျိုးသမီးဝတ်", name_en: "Women's Clothing" },
  { id: "food", parent_id: null, name_my: "အစားအသောက်", name_en: "Food" },
];

it("scopes a main category to itself and every descendant, never an unrelated category", () => {
  expect(categoryScopeIds("fashion", categories)).toEqual(["fashion", "men", "shirts", "women"]);
  expect(categoryScopeIds("men", categories)).toEqual(["men", "shirts"]);
  expect(categoryScopeIds("food", categories)).toEqual(["food"]);
});

it("offers the shop's own categories and drops an empty or redundant row", () => {
  const own = [
    { id: "baby", name: "Baby care" },
    { id: "toys", name: "Toys" },
  ];
  const loaded = [{ shop_category_id: "baby" }, { shop_category_id: null }];
  expect(shopCategoryChips(own, loaded, 6).map((chip) => chip.name)).toEqual(["Baby care", "Toys"]);
  expect(shopCategoryChips([], loaded, 6)).toEqual([]);
  expect(shopCategoryChips(undefined, loaded, 6)).toEqual([]);
  // One chip that shows exactly what All shows is redundant.
  expect(shopCategoryChips([own[0]!], [{ shop_category_id: "baby" }], 6)).toEqual([]);
  // It stays useful when some products sit outside it, or more products exist than were loaded.
  expect(shopCategoryChips([own[0]!], loaded, 6)).toHaveLength(1);
  expect(shopCategoryChips([own[0]!], Array(6).fill({ shop_category_id: "baby" }), 6)).toHaveLength(1);
});

it("keeps local All inside the eligible scope and filters only the chosen shop category", () => {
  const eligible = [
    { id: "bottle", shop_category_id: "baby" },
    { id: "ball", shop_category_id: "toys" },
  ];
  expect(productsForShopCategory(eligible, "baby").map((product) => product.id)).toEqual(["bottle"]);
  expect(productsForShopCategory(eligible, null)).toEqual(eligible);
});
