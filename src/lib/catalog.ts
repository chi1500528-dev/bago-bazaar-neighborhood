import { infiniteQueryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PRODUCT_FIELDS, type Product } from "@/lib/queries";
import { priceBound, sellingPriceClause } from "@/lib/domain/catalog-price";

export const CATALOG_PAGE_SIZE = 12;
export type CatalogSort = "relevance" | "newest" | "price_asc" | "price_desc";
export type CatalogFilters = {
  category: string;
  min: string;
  max: string;
  inStock: boolean;
  method: "" | "delivery" | "pickup";
};
export const emptyCatalogFilters: CatalogFilters = {
  category: "",
  min: "",
  max: "",
  inStock: false,
  method: "",
};

export function catalogFilterSearchParam(filters: CatalogFilters) {
  return Object.values(filters).some(Boolean) ? filters : undefined;
}

export type CatalogScope = {
  q?: string;
  shopId?: string;
  shopCategoryId?: string;
  categoryIds?: string[];
};

// Min/Max filter on the selling price (sale price when set) inside the database,
// before pagination. Price ORDER still uses the regular price: ordering by selling
// price and a genuine On Sale filter need the deferred database column.
export function catalogQuery(
  scope: CatalogScope = {},
  filters: CatalogFilters = emptyCatalogFilters,
  sort: CatalogSort = "relevance",
) {
  return infiniteQueryOptions({
    queryKey: ["catalog", scope, filters, sort],
    initialPageParam: 0,
    getNextPageParam: (last: Product[], pages) =>
      last.length === CATALOG_PAGE_SIZE ? pages.length : undefined,
    queryFn: async ({ pageParam, signal }) => {
      let b = supabase
        .from("products")
        .select(PRODUCT_FIELDS)
        .eq("is_active", true)
        .eq("shops.status", "approved")
        .eq("shops.is_active", true);
      if (scope.shopId) b = b.eq("shop_id", scope.shopId);
      if (scope.shopCategoryId) b = b.eq("shop_category_id", scope.shopCategoryId);
      if (scope.categoryIds?.length) b = b.in("category_id", scope.categoryIds);
      if (scope.q) {
        const term = scope.q.replace(/[%_,()]/g, " ");
        b = b.or(`name.ilike.%${term}%,description.ilike.%${term}%`);
      }
      const min = priceBound(filters.min);
      const max = priceBound(filters.max);
      if (min !== undefined) b = b.or(sellingPriceClause("min", min));
      if (max !== undefined) b = b.or(sellingPriceClause("max", max));
      if (filters.inStock) b = b.gt("stock", 0);
      if (filters.method === "delivery") b = b.eq("shops.offers_delivery", true);
      if (filters.method === "pickup") b = b.eq("shops.offers_pickup", true);
      b =
        sort === "price_asc" || sort === "price_desc"
          ? b.order("price", { ascending: sort === "price_asc" })
          : b.order("created_at", { ascending: false });
      const { data, error } = await b
        .order("id", { ascending: true })
        .range(pageParam * CATALOG_PAGE_SIZE, (pageParam + 1) * CATALOG_PAGE_SIZE - 1)
        .abortSignal(signal);
      if (error) throw error;
      return data as unknown as Product[];
    },
  });
}

export function uniqueCatalogProducts(pages: Product[][]) {
  return [...new Map(pages.flat().map((p) => [p.id, p])).values()];
}
