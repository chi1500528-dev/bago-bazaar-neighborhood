import type { PublicShopFields } from "./domain/shop-location";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const SHOP_FIELDS =
  "id, slug, name, description, logo_url, cover_url, township_id, category_id, offers_delivery, offers_pickup, delivery_fee, opening_hours, is_food, is_featured, address, phone, delivery_note";
export const PRODUCT_FIELDS =
  "id, shop_id, has_choices, name, description, price, sale_price, stock, images, category_id, shop_category_id, created_at, shops!inner(id, name, slug, logo_url, status, is_active)";

export const townshipsQuery = queryOptions({
  queryKey: ["townships"],
  staleTime: 60 * 60 * 1000,
  queryFn: async () => {
    const { data, error } = await supabase
      .from("townships")
      .select("id, slug, name_my, name_en")
      .eq("is_active", true)
      .order("sort");
    if (error) throw error;
    return data;
  },
});

export const categoriesQuery = queryOptions({
  queryKey: ["categories"],
  staleTime: 10 * 60 * 1000,
  queryFn: async () => {
    const { data, error } = await supabase
      .from("categories")
      .select("id, parent_id, slug, name_my, name_en, icon, sort, is_active, image_url")
      .eq("is_active", true)
      .order("sort");
    if (error) throw error;
    return data;
  },
});

export type Shop = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  cover_url: string | null;
  township_id: string | null;
  category_id: string | null;
  offers_delivery: boolean;
  offers_pickup: boolean;
  delivery_fee: number;
  opening_hours: string | null;
  is_food: boolean;
  is_featured: boolean;
  address: string | null;
  phone: string | null;
  delivery_note: string | null;
};
export type Product = { has_choices?:boolean;
  id: string;
  shop_id: string;
  name: string;
  description: string | null;
  price: number;
  sale_price: number | null;
  stock: number;
  images: string[];
  category_id: string | null;
  shop_category_id?: string | null;
  created_at: string;
  shops: { logo_url?: string | null; id: string; name: string; slug: string };
};

export function useCartShop(shopId: string | undefined) {
  return useQuery({
    queryKey: ["cart-shop", shopId],
    enabled: !!shopId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shops")
        .select(
          "id, name, slug, offers_delivery, offers_pickup, delivery_fee, pickup_info, address, township_id, phone",
        )
        .eq("id", shopId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

// ---- Public catalog reads, shared by page loaders (pre-filled on the server) and components ----
export const homeShopsQuery = queryOptions({
  queryKey: ["home-shops"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("shops")
      .select(SHOP_FIELDS)
      .eq("status", "approved")
      .eq("is_active", true)
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(24);
    if (error) throw error;
    return data as Shop[];
  },
});
export const homeProductsQuery = queryOptions({
  queryKey: ["home-products"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_FIELDS)
      .eq("is_active", true)
      .eq("shops.status", "approved")
      .eq("shops.is_active", true)
      .order("created_at", { ascending: false })
      .limit(8);
    if (error) throw error;
    return data as unknown as Product[];
  },
});
export const promosQuery = queryOptions({
  queryKey: ["promos"],
  queryFn: async () => {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("promotions")
      .select("*")
      .eq("is_home_banner", false)
      .eq("is_active", true)
      .lte("starts_at", now)
      .or(`ends_at.is.null,ends_at.gt.${now}`)
      .order("sort")
      .order("id")
      .limit(6);
    if (error) throw error;
    return data;
  },
});
export const productQuery = (id: string) =>
  queryOptions({
    queryKey: ["product", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_FIELDS)
        .eq("id", id)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Product | null;
    },
  });
async function publicShopBy(field: "id" | "slug", value: string) {
  const fields =
    SHOP_FIELDS + ",public_delivery_note,public_pickup_note,maps_embed_url,maps_open_url";
  const read = (columns: string) =>
    supabase.from("shops").select(columns).eq(field, value).maybeSingle();
  let result = await read(fields);
  // Older databases lack the optional public profile columns.
  if (result.error?.code === "42703" || result.error?.code === "PGRST204")
    result = await read(SHOP_FIELDS);
  if (result.error) throw result.error;
  return result.data as unknown as (Shop & PublicShopFields) | null;
}
export const shopQuery = (slug: string) =>
  queryOptions({
    queryKey: ["shop", slug],
    queryFn: async () => {
      const data = await publicShopBy("slug", slug);
      if (data) return data;
      const { data: old } = await supabase
        .from("shop_slug_history")
        .select("shop_id")
        .eq("old_slug", slug)
        .maybeSingle();
      return old ? publicShopBy("id", old.shop_id) : null;
    },
  });
export const shopCategoriesQuery = (shopId: string | undefined) =>
  queryOptions({
    queryKey: ["shop-categories", shopId],
    enabled: !!shopId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_categories")
        .select("id, name, sort")
        .eq("shop_id", shopId!)
        .order("sort")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
export const shopProductsQuery = (shopId: string | undefined) =>
  queryOptions({
    queryKey: ["shop-products", shopId],
    enabled: !!shopId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_FIELDS)
        .eq("shop_id", shopId!)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return data as unknown as Product[];
    },
  });
export const categoryShopsQuery = (categoryId: string | undefined) =>
  queryOptions({
    queryKey: ["cat-shops", categoryId],
    enabled: !!categoryId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shops")
        .select(SHOP_FIELDS)
        .eq("status", "approved")
        .eq("is_active", true)
        .eq("category_id", categoryId!)
        .limit(8);
      if (error) throw error;
      return data as Shop[];
    },
  });

/** Wait for data to pre-fill the page, but never longer than `ms` — a slow database must not block the page. */
export function warm(work: Promise<unknown>[], ms = 2500) {
  return Promise.race([Promise.allSettled(work), new Promise((r) => setTimeout(r, ms))]).then(
    () => undefined,
  );
}

/** Shop category ids that have at least one published product (for the storefront buttons). */
export const shopPublishedCategoryIdsQuery = (shopId: string | undefined) =>
  queryOptions({
    queryKey: ["shop-published-category-ids", shopId],
    enabled: !!shopId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("shop_category_id")
        .eq("shop_id", shopId!)
        .eq("is_active", true)
        .not("shop_category_id", "is", null)
        .limit(1000);
      if (error) throw error;
      return [...new Set(data.map((row) => row.shop_category_id))].filter(
        (id): id is string => !!id,
      );
    },
  });
