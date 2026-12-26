import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import {
  catalogCountQuery,
  catalogFilterSearchParam,
  catalogFiltersFromSearch,
  catalogQuery,
  catalogSortFromSearch,
  CATALOG_WIDE_PAGE_SIZE,
  emptyCatalogFilters,
  uniqueCatalogProducts,
  type CatalogFilters,
  type CatalogSort,
} from "@/lib/catalog";
import { selectCategory } from "@/lib/domain/category-select";
import { EmptyState, ErrorBox } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { CategoryTurn } from "@/components/site/category-turn";
import { CatalogLoading } from "@/components/site/catalog-loading";
import { ProductCard, useAddToCart } from "@/components/site/cards";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

type CategoriesSearch = {
  /** A Marketplace category slug opens that category; an old /c/<slug> link lands here with it. */
  category?: string;
  /** A subcategory slug of that category. */
  sub?: string;
  /** Words typed in this page's own search field. */
  q?: string;
  group?: string;
  filters?: CatalogFilters;
  sort?: CatalogSort;
  /** "all" keeps the subcategory grid open, also after returning from a product. */
  view?: "all";
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/i;

export const Route = createFileRoute("/categories")({
  validateSearch: (search: Record<string, unknown>): CategoriesSearch => {
    const category = search["category"];
    const sub = search["sub"];
    const q = search["q"];
    const chosen = typeof category === "string" && SLUG.test(category);
    const filters = chosen ? catalogFiltersFromSearch(search["filters"]) : undefined;
    const sort = chosen ? catalogSortFromSearch(search["sort"]) : undefined;
    return {
      ...(!chosen && typeof search["group"]==="string" && SLUG.test(search["group"]) ? {group:search["group"]}:{}),
      ...(chosen ? { category } : {}),
      ...(chosen && typeof sub === "string" && SLUG.test(sub) ? { sub } : {}),
      ...(typeof q === "string" && q.trim() ? { q: q.trim().slice(0, 100) } : {}),
      ...(filters ? { filters } : {}),
      ...(sort ? { sort } : {}),
      ...(chosen && search["view"] === "all" ? { view: "all" as const } : {}),
    };
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/categories") },
      { title: "Categories · Bago Market" },
      { name: "description", content: "Browse all product categories on Bago Market." },
      { property: "og:title", content: "Categories · Bago Market" },
      {
        property: "og:description",
        content: "Food, groceries, fashion, electronics and more from Bago shops.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/categories") }],
  }),
  component: Categories,
});

type Category = NonNullable<ReturnType<typeof useCategories>["data"]>[number];
function useCategories() {
  return useQuery(categoriesQuery);
}

const cardClass =
  "flex min-h-14 min-w-0 items-center gap-2 rounded-2xl border bg-card p-1.5 pr-2.5 text-left text-xs font-semibold leading-snug text-heading transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring sm:text-sm";
const discClass =
  "grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary-soft text-primary";

/**
 * Main categories always show the Home category artwork (still on touch, the Home hover motion
 * on desktop). A subcategory keeps its own image, or the existing neutral icon without one.
 */
function CategoryImage({ category, motion }: { category: Category; motion: boolean }) {
  if (category.parent_id)
    return (
      <span className={discClass}>
        <CategoryArtwork
          slug={category.slug}
          icon={category.icon}
          customPath={category.image_url}
        />
      </span>
    );
  return (
    <span className="block size-11 shrink-0">
      <CategoryTurn
        key={category.slug}
        slug={category.slug}
        motion={motion}
        fallback={<CategoryArtwork slug={category.slug} icon={category.icon} />}
      />
    </span>
  );
}

function Categories() {
  const search = Route.useSearch();
  const { t } = useApp();
  const q = useCategories();
  if (q.isPending)
    return (
      <div
        className="mt-3 h-40 animate-pulse rounded-2xl bg-muted"
        role="status"
        aria-label={t("common.loading")}
      />
    );
  if (q.isError) return <ErrorBox onRetry={() => q.refetch()} />;
  if (!search.category) return <Directory all={search.group?q.data.filter(c=>c.slug===search.group):q.data} words={search.q ?? ""} />;
  const picked = selectCategory(q.data, search.category, search.sub);
  if (!picked.main)
    return (
      <EmptyState
        text={t("categories.unavailable")}
        action={
          <Button asChild variant="outline">
            <Link to="/categories">{t("nav.categories")}</Link>
          </Button>
        }
      />
    );
  return (
    <Detail
      key={picked.main.id}
      main={picked.main}
      sub={picked.sub}
      subs={picked.children}
      ids={picked.ids}
    />
  );
}

function useTurnMotion() {
  return useMediaQuery(
    "(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
}

/** The directory: every real main Marketplace category, narrowed by the page's own search. */
function Directory({ all, words }: { all: Category[]; words: string }) {
  const { t, pick } = useApp();
  const motion = useTurnMotion();
  const needle = words.trim().toLowerCase();
  const top = all.filter(
    (c) =>
      !c.parent_id &&
      (!needle || c.name_my.toLowerCase().includes(needle) || c.name_en.toLowerCase().includes(needle)),
  );
  return (
    <div className="py-2 desk:py-4">
      <h1 className="sr-only desk:not-sr-only desk:mb-3 desk:text-2xl desk:font-bold desk:text-heading">
        {t("nav.categories")}
      </h1>
      <p className="mb-2 text-[13px] tabular-nums text-muted-foreground" role="status">{t("nav.categories")} · {top.length}</p>
      {top.length === 0 ? (
        <EmptyState text={t("categories.no_match")} />
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {top.map((c) => {
            const name = pick(c.name_my, c.name_en);
            return (
              <li key={c.id} className="min-w-0">
                <Link
                  to="/categories"
                  search={{ category: c.slug }}
                  title={name}
                  className={cn(cardClass, "h-full border-hairline")}
                >
                  <CategoryImage category={c} motion={motion} />
                  <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** One category: its real subcategories, a product count, Sort and the shared product grid. */
function Detail({
  main,
  sub,
  subs,
  ids,
}: {
  main: Category;
  sub?: Category | undefined;
  subs: Category[];
  ids: string[];
}) {
  const { t, pick } = useApp();
  const { add } = useAddToCart();
  const motion = useTurnMotion();
  const navigate = Route.useNavigate();
  const { q = "", filters = emptyCatalogFilters, sort = "relevance", view } = Route.useSearch();
  const expanded = view === "all";
  const scope = { categoryIds: ids, ...(q ? { q } : {}) };
  const products = useInfiniteQuery(catalogQuery(scope, filters, sort, CATALOG_WIDE_PAGE_SIZE));
  const count = useQuery(catalogCountQuery(scope, filters));
  const items = uniqueCatalogProducts(products.data?.pages ?? []);
  const narrowed = !!q || !!catalogFilterSearchParam(filters);
  const title = pick(main.name_my, main.name_en);

  const option = (category: Category | undefined, body: (name: string) => ReactNode, cls: string) => {
    const on = category ? category.id === sub?.id : !sub;
    const name = category ? pick(category.name_my, category.name_en) : t("shop.all");
    return (
      <Link
        key={category?.id ?? "all"}
        from={Route.fullPath}
        to="."
        search={(previous) => {
          const { sub: _old, ...rest } = previous;
          void _old;
          return category ? { ...rest, sub: category.slug } : rest;
        }}
        replace
        resetScroll={false}
        aria-current={on ? "true" : undefined}
        data-on={on ? "true" : undefined}
        title={name}
        className={cls}
      >
        {body(name)}
      </Link>
    );
  };
  const image = (category: Category | undefined, on: boolean, size: string) => (
    <span
      className={cn(
        "block shrink-0 rounded-full ring-2 ring-offset-2 ring-offset-[var(--page-canvas)]",
        size,
        on ? "ring-primary" : "ring-transparent",
      )}
    >
      <span className="block size-full [&>span]:size-full">
        <CategoryImage category={category ?? main} motion={motion} />
      </span>
    </span>
  );
  const round = (category?: Category) =>
    option(
      category,
      (name) => (
        <>
          {image(category, category ? category.id === sub?.id : !sub, "size-12")}
          <span className="block w-full truncate">{name}</span>
        </>
      ),
      "flex w-[4.5rem] shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl py-1 text-center text-[11px] font-semibold leading-relaxed text-heading focus-visible:outline-2 focus-visible:outline-ring data-[on=true]:text-primary desk:w-24 desk:text-xs",
    );
  const card = (category?: Category) =>
    option(
      category,
      (name) => (
        <>
          <CategoryImage category={category ?? main} motion={motion} />
          <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{name}</span>
        </>
      ),
      cn(
        cardClass,
        "border-hairline data-[on=true]:border-primary data-[on=true]:bg-primary-soft data-[on=true]:text-primary",
      ),
    );

  return (
    <div className="grid min-w-0 gap-3 py-2 desk:py-4">
      <div className="hidden items-center gap-1 desk:flex">
        <Link
          to="/categories"
          aria-label={t("common.back")}
          className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="min-w-0 truncate text-2xl font-bold leading-relaxed text-heading">
          {title}
        </h1>
      </div>
      <h1 className="sr-only desk:hidden">{title}</h1>

      {subs.length > 0 && (
        <section aria-labelledby="subcategories" className="min-w-0">
          <div className="mb-1 flex min-w-0 items-center justify-between gap-2">
            <h2 id="subcategories" className="text-sm font-bold text-heading desk:text-base">
              {t("categories.subcategories")}
            </h2>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="subcategory-options"
              onClick={() =>
                void navigate({
                  search: (previous) => {
                    const { view: _old, ...rest } = previous;
                    void _old;
                    return expanded ? rest : { ...rest, view: "all" as const };
                  },
                  replace: true,
                  resetScroll: false,
                })
              }
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-1 text-xs font-semibold text-heading focus-visible:outline-2 focus-visible:outline-ring desk:text-sm"
            >
              {expanded ? t("categories.show_less") : t("categories.view_all", { n: subs.length })}
              <ChevronDown aria-hidden className={cn("size-4", expanded && "rotate-180")} />
            </button>
          </div>
          {expanded ? (
            <div
              id="subcategory-options"
              className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
            >
              {card()}
              {subs.map((c) => card(c))}
            </div>
          ) : (
            <div
              id="subcategory-options"
              data-scroll-restoration-id="category-subcategories"
              className="storefront-scroll flex min-w-0 snap-x gap-1 overflow-x-auto overscroll-x-contain px-1 py-1.5 desk:gap-2"
            >
              {round()}
              {subs.map((c) => round(c))}
            </div>
          )}
        </section>
      )}

      <div className="flex min-w-0 items-center justify-between gap-2">
        <p role="status" className="min-w-0 truncate text-sm text-muted-foreground">
          {count.isSuccess ? t("categories.count", { n: count.data }) : ""}
        </p>
        <Select
          value={sort}
          onValueChange={(value) =>
            void navigate({
              search: (previous) => {
                const { sort: _old, ...rest } = previous;
                void _old;
                return value === "relevance" ? rest : { ...rest, sort: value as CatalogSort };
              },
              replace: true,
              resetScroll: false,
            })
          }
        >
          <SelectTrigger
            aria-label={t("filter.sort")}
            className="h-auto min-h-9 w-auto min-w-32 gap-2 rounded-full bg-card px-3 text-xs leading-relaxed text-foreground sm:text-sm"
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

      {products.isPending ? (
        <CatalogLoading kind="products" />
      ) : products.isError && !items.length ? (
        <ErrorBox onRetry={() => products.refetch()} />
      ) : !items.length ? (
        <EmptyState
          text={t(narrowed ? "search.none" : "categories.empty_products")}
          action={
            narrowed ? (
              <Button
                variant="outline"
                onClick={() =>
                  void navigate({
                    search: (previous) => {
                      const { q: _q, filters: _f, ...rest } = previous;
                      void _q;
                      void _f;
                      return rest;
                    },
                    replace: true,
                    resetScroll: false,
                  })
                }
              >
                {t("filter.clear")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="product-grid items-stretch">
            {items.map((p) => (
              <ProductCard key={p.id} p={p} onAdd={add} />
            ))}
          </div>
          {products.isError && (
            <ErrorBox
              onRetry={() =>
                products.isFetchNextPageError ? products.fetchNextPage() : products.refetch()
              }
            />
          )}
          {products.hasNextPage && !products.isFetchNextPageError && (
            <div className="mt-2 text-center">
              <Button
                variant="outline"
                disabled={products.isFetchingNextPage}
                onClick={() => products.fetchNextPage()}
              >
                {t(products.isFetchingNextPage ? "common.loading" : "common.more")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
