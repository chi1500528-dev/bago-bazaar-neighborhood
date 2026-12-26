import { FilterChips } from "@/components/site/filter-chips";
import { ShopSearchRow } from "@/components/site/shop-search-row";
import { CatalogLoading } from "@/components/site/catalog-loading";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createPortal } from "react-dom";
import { useDeskLayout } from "@/hooks/use-media-query";
import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Search, SlidersHorizontal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { categoriesQuery, SHOP_FIELDS, type Shop } from "@/lib/queries";
import { ErrorBox, Section } from "@/components/site/bits";
import { ShopCard } from "@/components/site/cards";
import { ProductBrowser } from "@/components/site/browser";
import {
  catalogFilterSearchParam,
  emptyCatalogFilters,
  type CatalogSort,
  type CatalogFilters,
  catalogCountQuery,
} from "@/lib/catalog";
import { CatalogFilterSheet } from "@/components/site/catalog-filters";
import { Button } from "@/components/ui/button";

const filterSearch = z
  .object({
    category: z.union([z.literal(""), z.string().uuid()]).catch(""),
    min: z.string().regex(/^\d*$/).catch(""),
    max: z.string().regex(/^\d*$/).catch(""),
    inStock: z.boolean().catch(false),
    method: z.enum(["", "delivery", "pickup"]).catch(""),
  })
  .optional()
  .catch(undefined);

export const Route = createFileRoute("/search")({
  validateSearch: z.object({
    q: z.string().optional().catch(""),
    filters: filterSearch,
    sort: z.enum(["relevance", "newest", "price_asc", "price_desc"]).optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/search") },
      { title: "Search · Bago Market" },
      {
        name: "description",
        content: "Search products and shops on Bago Market in Myanmar or English.",
      },
      { property: "og:title", content: "Search · Bago Market" },
      {
        property: "og:description",
        content: "Browse Bago Market shops, products and categories.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/search") }],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q = "", filters, sort } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t, pick } = useApp();
  const [input, setInput] = useState(q);
  useEffect(() => setInput(q), [q]);
  useEffect(() => {
    const nextQuery = input.trim();
    if (nextQuery === q) return;
    const id = setTimeout(() => {
      void navigate({
        search: (previous) => ({ ...previous, q: nextQuery || undefined }),
        replace: true,
      });
    }, 350);
    return () => clearTimeout(id);
  }, [input, q, navigate]);

  const term = q.replace(/[%_,()]/g, " ");
  const shops = useQuery({
    queryKey: ["search-shops", q],
    queryFn: async () => {
      let b = supabase
        .from("shops")
        .select(SHOP_FIELDS, { count: "exact" })
        .eq("status", "approved")
        .eq("is_active", true);
      if (term) b = b.or(`name.ilike.%${term}%,description.ilike.%${term}%`);
      const { data, error, count } = await b.order("is_featured", { ascending: false }).limit(8);
      if (error) throw error;
      return { rows: (data ?? []) as Shop[], count: count ?? data?.length ?? 0 };
    },
  });
  const cats = useQuery(categoriesQuery);
  const lower = q.toLowerCase();
  const activeFilters = filters ?? emptyCatalogFilters;
  const applyFilters = (next: CatalogFilters) =>
    void navigate({
      search: (previous) => ({
        ...previous,
        q: input.trim() || undefined,
        filters: catalogFilterSearchParam(next),
      }),
      replace: true,
    });
  const matchedCats = q
    ? (cats.data ?? []).filter(
        (c) => c.name_my.includes(q) || c.name_en.toLowerCase().includes(lower),
      )
    : [];

  // The results page owns the draft across breakpoints and filter edits.
  const wide = useDeskLayout();
  const [header, setHeader] = useState<HTMLElement | null>(null);
  useEffect(() => setHeader(wide ? document.getElementById("results-header-search") : null), [wide]);
  const productCount = useQuery(catalogCountQuery({ ...(q ? { q } : {}), ...(filters?.category ? { categoryIds: [filters.category, ...(cats.data ?? []).filter(c => c.parent_id === filters.category).map(c => c.id)] } : {}) }, activeFilters));

  const filtered = !!catalogFilterSearchParam(activeFilters);
  const field = (
    <div className="relative">
      <Search
        className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        type="search"
        aria-label={t("nav.search_placeholder")}
        autoFocus={!!header && !filters}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={t("nav.search_placeholder")}
        className="h-12 md:h-11 w-full rounded-full border bg-card pl-12 text-base shadow-soft outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 pr-14 md:pr-16"
      />
      <CatalogFilterSheet
        filters={activeFilters}
        onApply={applyFilters}
        categories={(cats.data ?? []).map((c) => ({
          id: c.id,
          name: pick(c.name_my, c.name_en),
        }))}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("filter.title")}
            data-hint={t("filter.title")}
            className="market-filter absolute inset-y-1 end-1 size-10 md:h-auto rounded-s-none rounded-e-full border-s border-hairline text-primary"
          >
            <SlidersHorizontal className="size-5" aria-hidden />
            {filtered && (
              <span
                aria-hidden
                className="absolute right-1.5 top-1.5 size-2.5 rounded-full border border-background bg-gold"
              />
            )}
          </Button>
        }
      />
    </div>
  );
  const setSort = (next: CatalogSort) =>
    void navigate({
      search: (previous) => ({
        ...previous,
        q: input.trim() || undefined,
        sort: next === "relevance" ? undefined : next,
      }),
      replace: true,
    });
  const sortMenu = (
    <div className="flex shrink-0 items-center gap-2 text-sm">
      <span className="hidden whitespace-nowrap sm:inline">{t("filter.sort")}</span>
      <Select value={sort ?? "relevance"} onValueChange={(v) => setSort(v as CatalogSort)}>
        <SelectTrigger
          aria-label={t("filter.sort")}
          className="h-auto min-h-11 w-auto min-w-36 gap-2 bg-surface text-foreground leading-relaxed"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {(["relevance", "newest", "price_asc", "price_desc"] as const).map((key) => (
            <SelectItem
              className="min-h-11 data-[state=checked]:bg-primary-soft"
              key={key}
              value={key}
            >
              {t(`filter.${key}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const products = (
    <Section key="products" action={sortMenu} variant="marketplace" title={t("search.products") + (productCount.isSuccess ? ` (${productCount.data})` : "")}>
      <ProductBrowser
        q={q}
        appliedFilters={activeFilters}
        appliedSort={sort ?? "relevance"}
        onFiltersChange={applyFilters}
        searchHeaderFilters
      />
    </Section>
  );
  const matchingShops = (shops.isPending || shops.isError || (shops.data?.rows.length ?? 0) > 0) && (
    <Section key="shops" variant="marketplace" title={t("search.shops") + (shops.isSuccess ? ` (${shops.data.count})` : "")}>
      {shops.isPending && <CatalogLoading kind="shops" />}
      {shops.isError && <ErrorBox onRetry={() => shops.refetch()} />}
      <div className="grid gap-2 desk:grid-cols-2">
        {(shops.data?.rows ?? []).map((s) => (
          <ShopSearchRow key={s.id} shop={s} />
        ))}
      </div>
    </Section>
  );
  const categories = matchedCats.length > 0 && (
    <div key="categories" className="mt-4 flex flex-wrap gap-2">
      {matchedCats.map((c) => (
        <Link
          key={c.id}
          to="/categories"
          search={{ category: c.slug }}
          className="inline-flex min-h-10 items-center rounded-full bg-primary-soft px-4 text-sm text-primary"
        >
          {pick(c.name_my, c.name_en)}
        </Link>
      ))}
    </div>
  );
  return (
    <div className="py-3 md:pt-0 md:pb-6">
      {header ? createPortal(field, header) : <div className="sticky-controls">{field}</div>}
      {filtered && <div className="my-2"><FilterChips filters={activeFilters} categories={(cats.data ?? []).map(c => ({ id: c.id, name: pick(c.name_my, c.name_en) }))} onChange={applyFilters} /></div>}
      {categories}{matchingShops}<div className="search-products-grid">{products}</div>
    </div>
  );
}
