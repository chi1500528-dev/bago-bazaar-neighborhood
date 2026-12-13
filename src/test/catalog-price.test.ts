import { expect, it } from "vitest";
import { catalogPriceSearchClause, priceBound, sellingPriceClause, sellingPriceWithin } from "@/lib/domain/catalog-price";
import { effectivePrice } from "@/lib/domain/rules";

const phoneCase = { price: 8000, sale_price: 6500 };
const kettle = { price: 88000, sale_price: null };

it("includes a 6,500 sale item at max 7,000 and excludes it at max 6,000", () => {
  expect(sellingPriceWithin(phoneCase, undefined, 7000)).toBe(true);
  expect(sellingPriceWithin(phoneCase, undefined, 6000)).toBe(false);
});

it("uses the regular price for items that are not on sale", () => {
  expect(sellingPriceWithin(kettle, undefined, 88000)).toBe(true);
  expect(sellingPriceWithin(kettle, undefined, 87999)).toBe(false);
  expect(sellingPriceWithin(kettle, 88001)).toBe(false);
});

it("filters on the same price the card shows", () => {
  for (const p of [phoneCase, kettle]) {
    expect(sellingPriceWithin(p, effectivePrice(p), effectivePrice(p))).toBe(true);
  }
});

it("asks the database for sale price first, regular price only without a sale", () => {
  expect(sellingPriceClause("max", 7000)).toBe(
    "sale_price.lte.7000,and(sale_price.is.null,price.lte.7000)",
  );
  expect(sellingPriceClause("min", 500)).toBe(
    "sale_price.gte.500,and(sale_price.is.null,price.gte.500)",
  );
});

it("ignores empty or non-numeric filter boxes", () => {
  expect(priceBound("")).toBeUndefined();
  expect(priceBound("7,000")).toBeUndefined();
  expect(priceBound("7000")).toBe(7000);
});

it("combines keyword, min and max in one AND expression before pagination", () => {
  expect(catalogPriceSearchClause("Phone case", "5000", "7000")).toBe(
    "and(or(name.ilike.%Phone case%,description.ilike.%Phone case%),or(sale_price.gte.5000,and(sale_price.is.null,price.gte.5000)),or(sale_price.lte.7000,and(sale_price.is.null,price.lte.7000)))",
  );
  expect(catalogPriceSearchClause(undefined, "", "")).toBeUndefined();
});
