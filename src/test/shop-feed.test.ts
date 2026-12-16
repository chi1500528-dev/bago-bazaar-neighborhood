import { expect, it } from "vitest";
import {
  categoryScopeIds,
  productsForShopCategory,
  shopCategoryOptions,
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

it("uses only real category names represented by the card's eligible products", () => {
  const products = [
    { category_id: "men" },
    { category_id: "men" },
    { category_id: "women" },
    { category_id: null },
  ];
  expect(shopCategoryOptions(products, categories).map((category) => category.id)).toEqual([
    "men",
    "women",
  ]);
  expect(shopCategoryOptions([{ category_id: "men" }], categories)).toHaveLength(1);
});

it("keeps local All inside the eligible scope and filters only the chosen category", () => {
  const eligible = [
    { id: "shirt", category_id: "men" },
    { id: "dress", category_id: "women" },
  ];
  expect(productsForShopCategory(eligible, "men").map((product) => product.id)).toEqual(["shirt"]);
  expect(productsForShopCategory(eligible, null)).toEqual(eligible);
});
