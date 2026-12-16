import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tab } from "@/lib/domain/mobile-home";
export const bannerQuery = queryOptions({
  queryKey: ["promos", "home"],
  queryFn: async ({ signal }) => {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("promotions")
      .select("*")
      .eq("is_home_banner", true)
      .eq("is_active", true)
      .lte("starts_at", now)
      .or("ends_at.is.null,ends_at.gt." + now)
      .order("sort")
      .order("id")
      .limit(1)
      .abortSignal(signal)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
});
export type Tile = {
  id: string;
  shop_id: string;
  name: string;
  images: string[];
  price: number;
  sale_price: number | null;
  stock: number;
  category_id: string | null;
};
export type Shop = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  products: Tile[];
  shop_follows?: { shop_id: string }[];
};
export type Open = (item: Pick<Tile, "id" | "shop_id">) => void;
export const feedBatch = 6;
const TILE_FIELDS = "id,shop_id,name,images,price,sale_price,stock,category_id";

async function fetchShops({
  tab,
  user,
  start,
  signal,
  categoryIds,
}: {
  tab: Tab;
  user: string | undefined;
  start: number;
  signal: AbortSignal;
  categoryIds?: string[];
}) {
  const follows = user
    ? tab === "following"
      ? ",shop_follows!inner(shop_id)"
      : ",shop_follows(shop_id)"
    : "";
  const relation = categoryIds?.length ? "products!inner" : "products";
  const query = supabase
    .from("shops")
    .select(`id,slug,name,logo_url,${relation}(${TILE_FIELDS})` + follows)
    .eq("status", "approved")
    .eq("is_active", true)
    .eq("products.is_active", true)
    .order("created_at", { referencedTable: "products", ascending: false })
    .order("id", { referencedTable: "products" })
    .limit(6, { referencedTable: "products" });
  if (categoryIds?.length) query.in("products.category_id", categoryIds);
  if (tab === "featured") query.eq("is_featured", true);
  if (user) query.eq("shop_follows.user_id", user);
  if (tab === "discover")
    query.order("is_featured", { ascending: false }).order("created_at", { ascending: false });
  else query.order("name");
  const { data, error } = await query
    .order("id")
    .range(start, start + feedBatch)
    .abortSignal(signal);
  if (error) throw error;
  return (data ?? []) as unknown as Shop[];
}

export const shopFeedQuery = (tab: Tab, user?: string) =>
  infiniteQueryOptions({
    queryKey: ["feed", user, tab],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => fetchShops({ tab, user, start: pageParam, signal }),
    getNextPageParam: (last, _, offset) =>
      last.length > feedBatch ? offset + feedBatch : undefined,
  });

/** Shops with at least one public product in the selected marketplace category or its descendants. */
export const categoryShopFeedQuery = (categoryIds: string[], user?: string) =>
  infiniteQueryOptions({
    queryKey: ["feed", user, "category", categoryIds],
    initialPageParam: 0,
    enabled: categoryIds.length > 0,
    queryFn: ({ pageParam, signal }) =>
      fetchShops({ tab: "shops", user, start: pageParam, signal, categoryIds }),
    getNextPageParam: (last, _, offset) =>
      last.length > feedBatch ? offset + feedBatch : undefined,
  });
