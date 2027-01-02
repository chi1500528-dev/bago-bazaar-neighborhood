import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { ShopOwnCategory } from "@/lib/domain/shop-feed";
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
  shop_category_id: string | null;
};
export type Shop = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  products: Tile[];
  /** The shop's own categories that hold at least one eligible product. */
  shop_categories?: ShopOwnCategory[];
  shop_follows?: { shop_id: string }[];
};
export type Open = (item: Pick<Tile, "id" | "shop_id">) => void;
export const feedBatch = 6;
/** Products loaded per shop card; a card shows three whole tiles and swipes to the rest. */
export const SHOP_CARD_TILES = 6;
const TILE_FIELDS = "id,shop_id,has_choices,name,images,price,sale_price,stock,category_id,shop_category_id";
// One matching product per shop category is enough to know the chip is not empty.
const OWN_CATEGORIES = "shop_categories(id,name,sort,products!inner(id))";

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
  const relation = categoryIds ? "products!inner" : "products";
  const query = supabase
    .from("shops")
    .select(`id,slug,name,logo_url,${relation}(${TILE_FIELDS}),${OWN_CATEGORIES}` + follows)
    .eq("status", "approved")
    .eq("is_active", true)
    .eq("products.is_active", true)
    .order("created_at", { referencedTable: "products", ascending: false })
    .order("id", { referencedTable: "products" })
    .limit(SHOP_CARD_TILES, { referencedTable: "products" })
    .eq("shop_categories.products.is_active", true)
    .limit(1, { referencedTable: "shop_categories.products" })
    .order("sort", { referencedTable: "shop_categories" })
    .order("created_at", { referencedTable: "shop_categories" });
  if (categoryIds?.length) {
    query.in("products.category_id", categoryIds);
    // Chips stay inside the selected marketplace category too.
    query.in("shop_categories.products.category_id", categoryIds);
  }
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
    // Empty scope means all public products, including uncategorized products.
    queryFn: ({ pageParam, signal }) =>
      fetchShops({ tab: "shops", user, start: pageParam, signal, categoryIds }),
    getNextPageParam: (last, _, offset) =>
      last.length > feedBatch ? offset + feedBatch : undefined,
  });

/** One card's products for a chosen shop category, kept inside the page's marketplace scope. */
export const shopCardProductsQuery = (
  shopId: string,
  shopCategoryId: string | null,
  categoryIds: readonly string[] = [],
) =>
  queryOptions({
    queryKey: ["feed-card", shopId, shopCategoryId, [...categoryIds]],
    enabled: !!shopCategoryId,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const query = supabase
        .from("products")
        .select(TILE_FIELDS)
        .eq("shop_id", shopId)
        .eq("is_active", true)
        .eq("shop_category_id", shopCategoryId ?? "");
      if (categoryIds.length) query.in("category_id", [...categoryIds]);
      const { data, error } = await query
        .order("created_at", { ascending: false })
        .order("id")
        .limit(SHOP_CARD_TILES)
        .abortSignal(signal);
      if (error) throw error;
      return (data ?? []) as unknown as Tile[];
    },
  });
