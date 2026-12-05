import { afterEach, expect, it, vi } from "vitest";
import {
  promotionDay,
  promotionDayBoundary,
  promotionDestination,
  validCategoryParent,
  validPromotionWindow,
} from "@/lib/domain/admin-content";
import { promosQuery } from "@/lib/queries";

const fixture = vi.hoisted(() => ({
  from: vi.fn(),
  eq: vi.fn(),
  lte: vi.fn(),
  or: vi.fn(),
  order: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: fixture.from } }));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("keeps categories with descendants at the top level and lets legacy nodes move there", () => {
  const categories = [
    { id: "food", parent_id: null },
    { id: "other", parent_id: null },
    { id: "fruit", parent_id: "food" },
    { id: "citrus", parent_id: "fruit" },
    { id: "orphan", parent_id: "missing" },
  ];
  expect(validCategoryParent(categories, "food", "other")).toBe(false);
  expect(validCategoryParent(categories, "food", "food")).toBe(false);
  expect(validCategoryParent(categories, "citrus", "fruit")).toBe(false);
  expect(validCategoryParent(categories, "orphan", "missing")).toBe(false);
  expect(validCategoryParent(categories, "orphan", "other")).toBe(true);
  expect(validCategoryParent(categories, "fruit", null)).toBe(true);
  expect(validCategoryParent(categories, undefined, "food")).toBe(true);
});

it("maps the first and last Yangon calendar days to the correct UTC boundaries", () => {
  const start = promotionDayBoundary("2026-12-05");
  const end = promotionDayBoundary("2026-12-05", true);
  expect(start).toBe("2026-12-04T17:30:00.000Z");
  expect(end).toBe("2026-12-05T17:30:00.000Z");
  expect(promotionDay(start)).toBe("2026-12-05");
  expect(promotionDay(end, true)).toBe("2026-12-05");
  expect(promotionDay("2026-12-05T17:29:59.999Z")).toBe("2026-12-05");
  expect(promotionDay(end)).toBe("2026-12-06");
  expect(promotionDayBoundary("2026-02-31")).toBeNull();
  expect(validPromotionWindow(start!, end)).toBe(true);
  expect(validPromotionWindow(end!, start)).toBe(false);
  expect(validPromotionWindow(start!, start)).toBe(false);
  expect(validPromotionWindow(start!, "invalid")).toBe(false);
});

it("preserves valid store destinations and rejects links outside the allowed schemes and routes", () => {
  expect(promotionDestination(" /c/food ")).toBe("/c/food");
  expect(promotionDestination("/shops/local-shop")).toBe("/shops/local-shop");
  expect(promotionDestination("https://example.com/about")).toBe("https://example.com/about");
  for (const path of [
    "javascript:alert(1)",
    "//other.test/",
    "/admin",
    "/\\other.test",
    "/api/public/sb",
    "https://user@other.test/",
  ]) {
    expect(promotionDestination(path)).toBeNull();
  }
});

it("asks the server only for public and currently running promotions, before sorting and limiting", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T17:30:00.000Z"));
  const response = { data: [{ id: "public" }], error: null };
  const chain = { ...fixture };
  fixture.from.mockReturnValue({ select: () => chain });
  for (const method of [fixture.eq, fixture.lte, fixture.or, fixture.order])
    method.mockReturnValue(chain);
  fixture.limit.mockResolvedValue(response);
  const fn = promosQuery.queryFn!;
  if (typeof fn !== "function") throw new Error("Expected a promotions query function");
  expect(
    await fn({
      client: {} as never,
      queryKey: ["promos"],
      signal: new AbortController().signal,
      meta: undefined,
    }),
  ).toEqual(response.data);
  expect(fixture.eq).toHaveBeenCalledWith("is_active", true);
  expect(fixture.lte).toHaveBeenCalledWith("starts_at", "2026-12-05T17:30:00.000Z");
  expect(fixture.or).toHaveBeenCalledWith("ends_at.is.null,ends_at.gt.2026-12-05T17:30:00.000Z");
  expect(fixture.order.mock.calls).toEqual([["sort"], ["id"]]);
  expect(fixture.limit).toHaveBeenCalledWith(6);
});
