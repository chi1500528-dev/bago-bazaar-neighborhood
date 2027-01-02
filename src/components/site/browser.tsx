import { Choice } from "@/components/ui/choice";
import { CatalogLoading } from "@/components/site/catalog-loading";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { SlidersHorizontal, X, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/app-state";
import { categoriesQuery, type Product } from "@/lib/queries";
import {
  catalogQuery,
  catalogCountQuery,
  emptyCatalogFilters,
  uniqueCatalogProducts,
  type CatalogFilters,
  type CatalogSort,
  type CatalogScope,
} from "@/lib/catalog";
import { EmptyState, ErrorBox, LoadingGrid } from "./bits";
import { ProductCard, useAddToCart } from "./cards";
import { Button } from "@/components/ui/button";
import { CatalogFilterFields, CatalogFilterSheet } from "./catalog-filters";

const control =
  "min-h-11 w-full min-w-0 rounded-lg border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";

export function ProductBrowser({
  categoryIds,
  q,
  shopId,
  shopCategories = [],
  appliedFilters,
  onFiltersChange,
  appliedSort,
  onSortChange,
  searchHeaderFilters = false,
  appliedShopSearch,
  onShopSearchChange,
  emptyAction,
}: CatalogScope & {
  shopCategories?: { id: string; name: string }[];
  appliedFilters?: CatalogFilters;
  onFiltersChange?: (filters: CatalogFilters) => void;
  appliedSort?: CatalogSort;
  onSortChange?: (sort: CatalogSort) => void;
  /** The page's own search field already carries the Filter button at every width. */
  searchHeaderFilters?: boolean;
  /** Shop pages keep the submitted shop search in the address so Back restores the list. */
  appliedShopSearch?: string;
  onShopSearchChange?: (q: string) => void;
  emptyAction?: ReactNode;
  /** Shop pages open a tapped product in Quick View instead of leaving the page. */
}) {
  const { t, pick } = useApp();
  const { add } = useAddToCart();
  const categories = useQuery(categoriesQuery);
  const [localFilters, setLocalFilters] = useState(emptyCatalogFilters);
  const filters = appliedFilters ?? localFilters;
  const setFilters = onFiltersChange ?? setLocalFilters;
  const [localSort, setLocalSort] = useState<CatalogSort>("relevance");
  const sort = appliedSort ?? localSort;
  const setSort = onSortChange ?? setLocalSort;
  const [localSearch, setLocalSearch] = useState("");
  const submittedSearch = appliedShopSearch ?? localSearch;
  const setSubmittedSearch = onShopSearchChange ?? setLocalSearch;
  const [shopSearch, setShopSearch] = useState(submittedSearch);
  const all = categories.data ?? [];
  const options = shopId
    ? shopCategories
    : all.map((c) => ({ id: c.id, name: pick(c.name_my, c.name_en) }));
  const filterCategories = !categoryIds || shopId ? options : [];
  const selectedIds = filters.category
    ? [filters.category, ...all.filter((c) => c.parent_id === filters.category).map((c) => c.id)]
    : categoryIds;
  const scope: CatalogScope = {
    ...(shopId ? { shopId } : {}),
    ...(shopId && filters.category ? { shopCategoryId: filters.category } : {}),
    ...(!shopId && selectedIds ? { categoryIds: selectedIds } : {}),
    ...((shopId ? submittedSearch : q) ? { q: shopId ? submittedSearch : q } : {}),
  };
  const query = useInfiniteQuery(catalogQuery(scope, filters, sort));
  const total = useQuery({ ...catalogCountQuery({ ...(shopId ? { shopId } : {}), ...(categoryIds ? { categoryIds } : {}), ...(q ? { q } : {}) }), enabled: shopViewForCount(shopId) });
  const items = uniqueCatalogProducts(query.data?.pages ?? []);
  // A shop page picks its category with the button row, so it is not listed as a filter.
  const shopView = Boolean(shopId);
  const active = Object.entries(filters).filter(
    ([key, value]) => Boolean(value) && !(shopView && key === "category"),
  );
  const sortSelect = (
    <Choice
      aria-label={t("filter.sort")}
      className={cn(
        control,
        shopView
          ? "h-auto gap-1 px-2 py-1 text-left [&>span]:line-clamp-none [&>span]:whitespace-normal [&>span]:text-balance [&>span]:leading-5 [&>span:lang(my)]:leading-7"
          : "max-w-56",
      )}
      value={sort}
      onValueChange={(v) => setSort(v as CatalogSort)}
    >
      <option value="relevance">{t("filter.relevance")}</option>
      <option value="newest">{t("filter.newest")}</option>
      <option value="price_asc">{t("filter.price_asc")}</option>
      <option value="price_desc">{t("filter.price_desc")}</option>
    </Choice>
  );
  const filterCount = active.length > 0 && <span className="tabular-nums">({active.length})</span>;
  const chipLabel = (key: string, value: string | boolean) =>
    key === "category"
      ? options.find((c) => c.id === value)?.name
      : key === "inStock"
        ? t("filter.in_stock")
        : key === "method"
          ? t(value === "delivery" ? "shop.delivery" : "shop.pickup")
          : `${t(key === "min" ? "filter.min" : "filter.max")}: ${value}`;
  return (
    <div
      className={cn(
        "catalog-browser min-w-0",
        !shopView && !searchHeaderFilters && "grid gap-5 desk:grid-cols-[240px_minmax(0,1fr)]",
      )}
    >
      {!shopView && !searchHeaderFilters && (
        <aside className="hidden min-w-0 border-r pr-5 desk:block">
          <h3 className="mb-5 flex items-center gap-2 text-base font-semibold text-primary">
            <SlidersHorizontal className="size-5" />
            {t("filter.title")}
          </h3>
          <CatalogFilterFields
            filters={filters}
            onChange={setFilters}
            categories={filterCategories}
            shopCategories={Boolean(shopId)}
          />
          {active.length > 0 && (
            <Button
              variant="ghost"
              className="mt-4 w-full"
              onClick={() => setFilters({ ...emptyCatalogFilters })}
            >
              {t("filter.clear")}
            </Button>
          )}
        </aside>
      )}
      <div className="min-w-0">
        {shopView ? (
          <div className="sticky-controls mb-2 space-y-2">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_7.5rem] items-center gap-1.5 sm:gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,13rem)]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSubmittedSearch(shopSearch.trim());
                }}
                className="relative min-w-0"
              >
                <Search
                  aria-hidden
                  className="absolute left-2 top-3.5 size-4 text-muted-foreground min-[360px]:left-3 min-[360px]:top-3 min-[360px]:size-5"
                />
                <input
                  className={cn(control, "pl-7 pr-1 min-[360px]:pl-10 min-[360px]:pr-3 md:pr-12")}
                  type="search"
                  aria-label={t("catalog.shop_search")}
                  placeholder={t("catalog.shop_search")}
                  value={shopSearch}
                  onChange={(e) => {
                    setShopSearch(e.target.value);
                    if (!e.target.value) setSubmittedSearch("");
                  }}
                />
                <Button
                  type="submit"
                  variant="ghost"
                  size="icon"
                  aria-label={t("hero.search_go")}
                  className="absolute right-1 top-1 hidden md:inline-flex"
                >
                  <Search className="size-4" />
                </Button>
              </form>
              <CatalogFilterSheet
                filters={filters}
                onApply={(next) => setFilters({ ...next, category: filters.category })}
                trigger={
                  <Button
                    variant="outline"
                    aria-label={t("filter.title")}
                    className="relative min-h-11 min-w-11 px-2 sm:px-3"
                  >
                    <SlidersHorizontal className="size-4" />
                    <span className="hidden sm:inline">{t("filter.title")}</span>
                    {active.length > 0 && (
                      <>
                        <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-gold text-xs text-gold-foreground min-[360px]:hidden">
                          {active.length}
                        </span>
                        <span className="hidden min-[360px]:inline">{filterCount}</span>
                      </>
                    )}
                  </Button>
                }
              />
              {sortSelect}
            </div>
            {
              <div
                role="group"
                aria-label={t("catalog.shop_categories")}
                className="storefront-scroll flex min-w-0 max-w-full gap-2 overflow-x-auto overscroll-x-contain"
              >
                {[{ id: "", name: t("shop.all") }, ...options].map((c) => {
                  const on = filters.category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={c.name}
                      aria-pressed={on}
                      onClick={() => setFilters({ ...filters, category: c.id })}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold leading-relaxed transition-colors focus-visible:outline-2 focus-visible:outline-ring md:px-6",
                        on
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-hairline bg-surface text-heading hover:border-primary",
                      )}
                    >
                      {c.name}{!c.id && total.isSuccess ? <span aria-hidden> ({total.data})</span> : null}
                    </button>
                  );
                })}
              </div>
            }
          </div>
        ) : !searchHeaderFilters ? (
          <div className="mb-3 flex min-w-0 items-center gap-2">
            <CatalogFilterSheet
              filters={filters}
              onApply={setFilters}
              categories={filterCategories}
              trigger={
                <Button variant="outline" className="shrink-0 lg:hidden">
                  <SlidersHorizontal className="size-4" />
                  {t("filter.title")}
                  {filterCount}
                </Button>
              }
            />
            <label className="ml-auto flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden sm:inline">{t("filter.sort")}</span>
              {sortSelect}
            </label>
          </div>
        ) : null}
        {!searchHeaderFilters && active.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {active.map(([key, value]) => (
              <Button
                key={key}
                variant="secondary"
                className="h-auto min-h-9 max-w-full whitespace-normal px-2 py-1 text-xs"
                aria-label={`${t("filter.remove")}: ${chipLabel(key, value)}`}
                onClick={() => setFilters({ ...filters, [key]: key === "inStock" ? false : "" })}
              >
                {chipLabel(key, value)}
                <X className="size-3 shrink-0" />
              </Button>
            ))}
          </div>
        )}
        {query.isError && items.length > 0 && (
          <ErrorBox
            onRetry={() => (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
          />
        )}
        {query.isLoading ? (
          searchHeaderFilters ? (
            <CatalogLoading kind="products" />
          ) : (
            <LoadingGrid n={8} />
          )
        ) : query.isError && !items.length ? (
          <ErrorBox onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            text={t(
              categoryIds && active.length === 0 ? "categories.empty_products" : "search.none",
            )}
            action={
              active.length > 0 ? (
                <Button variant="outline" onClick={() => setFilters({ ...emptyCatalogFilters })}>
                  {t("filter.clear")}
                </Button>
              ) : (
                emptyAction
              )
            }
          />
        ) : (
          <>
            <div className="product-grid items-stretch">
              {items.map((p) => (
                <ProductCard
                  key={p.id}
                  p={p}
                  onAdd={add}
                  hideShop={shopView}
                />
              ))}
            </div>
            {query.hasNextPage && (
              <div className="mt-6 text-center">
                <Button
                  variant="outline"
                  onClick={() => query.fetchNextPage()}
                  disabled={query.isFetchingNextPage}
                >
                  {query.isFetchingNextPage ? t("common.loading") : t("common.more")}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function shopViewForCount(shopId: string | undefined) { return !!shopId; }
