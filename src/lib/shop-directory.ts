import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SHOP_FIELDS, type Shop } from "./queries";
import type { Tile } from "./home-feed";
import type { DirectoryTab } from "./domain/mobile-home";

function matchingShops(tab: DirectoryTab, user: string | undefined, q: string, category: string, count = false) {
  let b = supabase.from("shops").select(SHOP_FIELDS + (tab === "following" ? ",shop_follows!inner(shop_id)" : ""), count ? { count: "exact", head: true } : undefined)
    .eq("status", "approved").eq("is_active", true);
  if (tab === "featured") b = b.eq("is_featured", true);
  if (tab === "following") b = b.eq("shop_follows.user_id", user ?? "00000000-0000-0000-0000-000000000000");
  const term = q.replace(/[%_,()]/g, " ").trim();
  if (term) b = b.ilike("name", `%${term}%`);
  if (category) b = b.eq("category_id", category);
  return b;
}
export const directoryQuery = (tab: DirectoryTab, user: string | undefined, q: string, category: string) => infiniteQueryOptions({
  queryKey: ["shop-directory", user, tab, q, category], initialPageParam: 0,
  queryFn: async ({ pageParam, signal }) => {
    const { data, error } = await matchingShops(tab, user, q, category).order("name").order("id").range(pageParam, pageParam + 11).abortSignal(signal);
    if (error) throw error;
    return (data ?? []) as unknown as Shop[];
  },
  getNextPageParam: (last, _, offset) => last.length === 12 ? offset + 12 : undefined,
});
export const directoryCount = (tab: DirectoryTab, user: string | undefined, q: string, category: string) => queryOptions({
  queryKey: ["shop-directory-count", user, tab, q, category],
  queryFn: async ({ signal }) => {
    const { count, error } = await matchingShops(tab, user, q, category, true).abortSignal(signal);
    if (error) throw error; return count ?? 0;
  },
});
export const directoryCategories = queryOptions({
  queryKey: ["shop-directory-categories"],
  queryFn: async () => {
    const { data, error } = await supabase.from("shops").select("category_id").eq("status", "approved").eq("is_active", true);
    if (error) throw error; return [...new Set((data ?? []).flatMap(s => s.category_id ? [s.category_id] : []))];
  },
});
export const shopPreviewQuery = (id: string) => queryOptions({
  queryKey: ["shop-preview", id],
  queryFn: async ({ signal }) => {
    const { data, error, count } = await supabase.from("products").select("id,shop_id,name,images,price,sale_price,stock,category_id,shop_category_id,shops!inner(id,status,is_active)", { count: "exact" })
      .eq("shop_id", id).eq("is_active", true).eq("shops.status", "approved").eq("shops.is_active", true)
      .order("created_at", { ascending: false }).order("id").limit(3).abortSignal(signal);
    if (error) throw error; return { products: (data ?? []) as unknown as Tile[], count: count ?? 0 };
  },
});
