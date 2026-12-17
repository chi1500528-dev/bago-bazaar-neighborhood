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
import { catalogFilterSearchParam, emptyCatalogFilters, type CatalogFilters } from "@/lib/catalog";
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
        .select(SHOP_FIELDS)
        .eq("status", "approved")
        .eq("is_active", true);
      if (term) b = b.or(`name.ilike.%${term}%,description.ilike.%${term}%`);
      const { data, error } = await b.order("is_featured", { ascending: false }).limit(8);
      if (error) throw error;
      return data as Shop[];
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

  return (
    <div className="py-6">
      <h1 className="mb-3 text-2xl font-bold text-heading md:text-3xl">{t("search.title")}</h1>
      <div className="sticky-controls">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            aria-label={t("nav.search_placeholder")}
            autoFocus={!filters}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t("nav.search_placeholder")}
            className="h-12 w-full rounded-full border bg-card pl-12 pr-4 text-base shadow-soft outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 pr-14 md:pr-16"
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
                className="absolute inset-y-1 end-1 size-10 rounded-s-none rounded-e-full border-s border-hairline text-primary"
              >
                <SlidersHorizontal className="size-5" aria-hidden />
                {filters && (
                  <span
                    aria-hidden
                    className="absolute right-1.5 top-1.5 size-2.5 rounded-full border border-background bg-gold"
                  />
                )}
              </Button>
            }
          />
        </div>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t("shopping.delivery_coverage")}</p>
      {matchedCats.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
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
      )}
      {(shops.isError || (shops.data?.length ?? 0) > 0) && (
        <Section variant="marketplace" title={t("search.shops")}>
          {shops.isError && <ErrorBox onRetry={() => shops.refetch()} />}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(shops.data ?? []).map((s) => (
              <ShopCard key={s.id} s={s} />
            ))}
          </div>
        </Section>
      )}
      <Section variant="marketplace" title={t("search.products")}>
        <ProductBrowser
          q={q}
          appliedFilters={activeFilters}
          appliedSort={sort ?? "relevance"}
          onFiltersChange={applyFilters}
          searchHeaderFilters
          onSortChange={(next) =>
            void navigate({
              search: (previous) => ({
                ...previous,
                q: input.trim() || undefined,
                sort: next === "relevance" ? undefined : next,
              }),
              replace: true,
            })
          }
        />
      </Section>
    </div>
  );
}
