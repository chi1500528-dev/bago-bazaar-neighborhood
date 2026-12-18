import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { categoryShopFeedQuery, feedBatch } from "@/lib/home-feed";
import { shopQuery } from "@/lib/queries";
const api = vi.hoisted(() => ({
  select: vi.fn(),
  in: vi.fn(),
  range: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  abortSignal: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ ...api, limit: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis() }),
  },
}));
it("keeps pagination and public visibility, filtering both products and chips only when scoped", async () => {
  for (const fn of [api.select, api.in, api.range, api.eq]) fn.mockReturnThis();
  const client = new QueryClient();
  api.abortSignal.mockResolvedValue({
    data: Array.from({ length: feedBatch + 1 }, (_, i) => ({ id: i })),
  });
  const all = categoryShopFeedQuery([]);
  await client.fetchInfiniteQuery({ ...all, pages: 2 });
  expect(api.select).toHaveBeenCalledWith(expect.stringContaining("products!inner("));
  expect(api.range).toHaveBeenCalledWith(feedBatch, feedBatch * 2);
  expect(api.eq).toHaveBeenCalledWith("status", "approved");
  expect(api.eq).toHaveBeenCalledWith("is_active", true);
  expect(api.eq).toHaveBeenCalledWith("products.is_active", true);
  expect(api.in).not.toHaveBeenCalled();
  await client.fetchInfiniteQuery(categoryShopFeedQuery(["food", "child"]));
  expect(api.in).toHaveBeenCalledWith("products.category_id", ["food", "child"]);
  expect(api.in).toHaveBeenCalledWith("shop_categories.products.category_id", ["food", "child"]);
  client.clear();
});
it("reads legacy shops without requesting order instructions and never masks permission errors", async () => {
  api.select.mockReturnThis();
  api.eq.mockReturnThis();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  api.maybeSingle
    .mockResolvedValueOnce({ error: { code: "42703" } })
    .mockResolvedValueOnce({ data: { id: "a" } });
  await expect(client.fetchQuery(shopQuery("a"))).resolves.toEqual({ id: "a" });
  expect(api.select).toHaveBeenLastCalledWith(expect.not.stringContaining("maps_embed_url"));
  expect(api.select).not.toHaveBeenCalledWith(expect.stringContaining("pickup_info"));
  api.maybeSingle.mockResolvedValueOnce({ error: { code: "42501" } });
  await expect(client.fetchQuery(shopQuery("b"))).rejects.toEqual({ code: "42501" });
  client.clear();
});
