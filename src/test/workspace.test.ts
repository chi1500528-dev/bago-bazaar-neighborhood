import { expect, it } from "vitest";
import { accountPath, availableWorkspaces, workspaceForPath } from "@/lib/domain/workspace";
import { catalogFiltersFromSearch, catalogSortFromSearch } from "@/lib/catalog";

it("offers My Shop only to merchant accounts and Admin only to admin accounts", () => {
  expect(availableWorkspaces([])).toEqual(["market"]);
  expect(availableWorkspaces(["customer"])).toEqual(["market"]);
  expect(availableWorkspaces(["customer", "merchant"])).toEqual(["market", "shop"]);
  expect(availableWorkspaces(["admin"])).toEqual(["market", "admin"]);
  expect(availableWorkspaces(["merchant", "admin"])).toEqual(["market", "shop", "admin"]);
});

it("shows each workspace's own navigation only to an account that holds its role", () => {
  expect(workspaceForPath("/merchant", ["merchant"])).toBe("shop");
  expect(workspaceForPath("/merchant", ["customer"])).toBe("market");
  expect(workspaceForPath("/admin", ["admin"])).toBe("admin");
  expect(workspaceForPath("/admin", ["merchant"])).toBe("market");
  expect(workspaceForPath("/merchants-guide", ["merchant"])).toBe("market");
  expect(workspaceForPath("/cart", ["merchant", "admin"])).toBe("market");
});

it("restores shop filters from the address and ignores anything unexpected", () => {
  const id = "3f2c1a9e-5b7d-4c1e-9a2b-6d8e0f1a2b3c";
  expect(catalogFiltersFromSearch({ category: id, max: "7000", inStock: true })).toEqual({
    category: id,
    min: "",
    max: "7000",
    inStock: true,
    method: "",
  });
  expect(
    catalogFiltersFromSearch({ category: "x)or(1", min: "-5", method: "drone" }),
  ).toBeUndefined();
  expect(catalogFiltersFromSearch("nope")).toBeUndefined();
  expect(catalogSortFromSearch("price_asc")).toBe("price_asc");
  expect(catalogSortFromSearch("relevance")).toBeUndefined();
  expect(catalogSortFromSearch("drop table")).toBeUndefined();
});

it("keeps Account inside the workspace it was opened from, with the same role rule", () => {
  expect(accountPath("market")).toBe("/account");
  expect(accountPath("shop")).toBe("/merchant/account");
  expect(accountPath("admin")).toBe("/admin/account");
  expect(workspaceForPath("/merchant/account", ["merchant"])).toBe("shop");
  expect(workspaceForPath("/admin/account", ["admin"])).toBe("admin");
  expect(workspaceForPath("/merchant/account", ["customer"])).toBe("market");
  expect(workspaceForPath("/admin/account", ["merchant"])).toBe("market");
  expect(workspaceForPath("/account", ["merchant", "admin"])).toBe("market");
});
