import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SlidersHorizontal, X, Search } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import {
  catalogQuery,
  emptyCatalogFilters,
  uniqueCatalogProducts,
  type CatalogFilters,
  type CatalogSort,
  type CatalogScope,
} from "@/lib/catalog";
import { EmptyState, ErrorBox, LoadingGrid } from "./bits";
import { ProductCard, useAddToCart } from "./cards";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const control =
  "min-h-11 w-full min-w-0 rounded-lg border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";

export function ProductBrowser({
  categoryIds,
  q,
  shopId,
  shopCategories = [],
}: CatalogScope & { shopCategories?: { id: string; name: string }[] }) {
  const { t, pick } = useApp();
  const { add, dialog } = useAddToCart();
  const categories = useQuery(categoriesQuery);
  const [filters, setFilters] = useState<CatalogFilters>({ ...emptyCatalogFilters });
  const [draft, setDraft] = useState<CatalogFilters>({ ...emptyCatalogFilters });
  const [open, setOpen] = useState(false);
  const [sort, setSort] = useState<CatalogSort>("relevance");
  const [shopSearch, setShopSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const all = categories.data ?? [];
  const options = shopId
    ? shopCategories
    : all.map((c) => ({ id: c.id, name: pick(c.name_my, c.name_en) }));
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
  const items = uniqueCatalogProducts(query.data?.pages ?? []);
  const active = Object.entries(filters).filter(([, value]) => Boolean(value));
  const change = (value: CatalogFilters, mobile: boolean) =>
    mobile ? setDraft(value) : setFilters(value);
  const fields = (value: CatalogFilters, mobile: boolean) => (
    <div className="space-y-5">
      {(!categoryIds || shopId) && options.length > 0 && (
        <label className="block space-y-2 text-sm font-semibold">
          <span>{t(shopId ? "catalog.shop_categories" : "filter.category")}</span>
          <select
            aria-label={t("filter.category")}
            className={control}
            value={value.category}
            onChange={(e) => change({ ...value, category: e.target.value }, mobile)}
          >
            <option value="">{t("filter.all")}</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{t("filter.price")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["min", "max"] as const).map((key) => (
            <input
              key={key}
              aria-label={t(key === "min" ? "filter.min" : "filter.max")}
              inputMode="numeric"
              className={control}
              placeholder={t(key === "min" ? "filter.min" : "filter.max")}
              value={value[key]}
              onChange={(e) =>
                change({ ...value, [key]: e.target.value.replace(/\D/g, "") }, mobile)
              }
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm font-semibold">{t("filter.availability")}</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={value.inStock}
            onChange={(e) => change({ ...value, inStock: e.target.checked }, mobile)}
          />
          {t("filter.in_stock")}
        </label>
      </fieldset>
      <label className="block space-y-2 text-sm font-semibold">
        <span>{t("filter.method")}</span>
        <select
          aria-label={t("filter.method")}
          className={control}
          value={value.method}
          onChange={(e) =>
            change({ ...value, method: e.target.value as CatalogFilters["method"] }, mobile)
          }
        >
          <option value="">{t("filter.all")}</option>
          <option value="delivery">{t("shop.delivery")}</option>
          <option value="pickup">{t("shop.pickup")}</option>
        </select>
      </label>
    </div>
  );
  const chipLabel = (key: string, value: string | boolean) =>
    key === "category"
      ? options.find((c) => c.id === value)?.name
      : key === "inStock"
        ? t("filter.in_stock")
        : key === "method"
          ? t(value === "delivery" ? "shop.delivery" : "shop.pickup")
          : `${t(key === "min" ? "filter.min" : "filter.max")}: ${value}`;
  return (
    <div className="catalog-browser grid min-w-0 gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      {dialog}
      <aside className="hidden min-w-0 border-r pr-5 lg:block">
        <h3 className="mb-5 flex items-center gap-2 text-base font-semibold text-primary">
          <SlidersHorizontal className="size-5" />
          {t("filter.title")}
        </h3>
        {fields(filters, false)}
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
      <div className="min-w-0">
        {shopId && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedSearch(shopSearch.trim());
            }}
            className="relative mb-3"
          >
            <Search aria-hidden className="absolute left-3 top-3.5 size-5 text-muted-foreground" />
            <input
              className={`${control} pl-10 pr-12`}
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
              className="absolute right-1 top-1"
            >
              <Search className="size-4" />
            </Button>
          </form>
        )}
        <div className="mb-3 flex min-w-0 items-center gap-2">
          <Button
            variant="outline"
            className="shrink-0 lg:hidden"
            onClick={() => {
              setDraft({ ...filters });
              setOpen(true);
            }}
          >
            <SlidersHorizontal className="size-4" />
            {t("filter.title")}
            {active.length > 0 && <span className="tabular-nums">({active.length})</span>}
          </Button>
          <label className="ml-auto flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden sm:inline">{t("filter.sort")}</span>
            <select
              aria-label={t("filter.sort")}
              className={`${control} max-w-56`}
              value={sort}
              onChange={(e) => setSort(e.target.value as CatalogSort)}
            >
              <option value="relevance">{t("filter.relevance")}</option>
              <option value="newest">{t("filter.newest")}</option>
              <option value="price_asc">{t("filter.price_asc")}</option>
              <option value="price_desc">{t("filter.price_desc")}</option>
            </select>
          </label>
        </div>
        {active.length > 0 && (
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
        {query.isLoading ? (
          <LoadingGrid n={8} />
        ) : query.isError ? (
          <ErrorBox onRetry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            text={t("search.none")}
            action={
              active.length > 0 ? (
                <Button variant="outline" onClick={() => setFilters({ ...emptyCatalogFilters })}>
                  {t("filter.clear")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {items.map((p) => (
                <ProductCard key={p.id} p={p} onAdd={add} />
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
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="catalog-filter-sheet flex max-h-[85dvh] flex-col gap-0 rounded-t-2xl p-0"
        >
          <div className="border-b px-5 py-4 pr-12">
            <SheetTitle className="flex items-center gap-2">
              <SlidersHorizontal className="size-5 text-primary" />
              {t("filter.title")}
            </SheetTitle>
          </div>
          <div className="min-h-0 overflow-y-auto p-5">{fields(draft, true)}</div>
          <div className="catalog-filter-footer grid grid-cols-2 gap-3 border-t bg-surface px-5 pt-4">
            <Button variant="outline" onClick={() => setDraft({ ...emptyCatalogFilters })}>
              {t("filter.clear")}
            </Button>
            <Button
              onClick={() => {
                setFilters({ ...draft });
                setOpen(false);
              }}
            >
              {t("filter.apply")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
