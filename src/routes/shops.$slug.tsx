import { shopCategoriesQuery, shopPublishedCategoryIdsQuery, shopQuery, warm } from "@/lib/queries";
import {
  catalogFilterSearchParam,
  catalogFiltersFromSearch,
  catalogQuery,
  catalogSortFromSearch,
  emptyCatalogFilters,
  type CatalogFilters,
  type CatalogSort,
} from "@/lib/catalog";
import { ProductBrowser } from "@/components/site/browser";
import { useCallback, useEffect, useState } from "react";
import { ProductQuickView } from "@/components/site/product-quick-view";
import type { Product } from "@/lib/queries";
import { siteUrl } from "@/lib/site";
import { createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bike, ChevronDown, Clock, Info, MapPin, Phone, Store } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { EmptyState, ErrorBox, MediaImg, Section } from "@/components/site/bits";
import { ChatWithShop } from "@/components/site/chat";
import { addressLabel } from "@/components/site/address-label";
import { useTownshipName } from "@/components/site/cards";

export const Route = createFileRoute("/shops/$slug")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl(`/shops/${params.slug}`) },
      { title: "Shop · Bago Market" },
      {
        name: "description",
        content: "A local shop on Bago Market — browse products, delivery and pickup options.",
      },
      { property: "og:title", content: "Shop · Bago Market" },
      { property: "og:description", content: "Browse this shop's products on Bago Market." },
    ],
    links: [{ rel: "canonical", href: siteUrl(`/shops/${params.slug}`) }],
  }),
  // `chat=1` is set only by the sign-in return for "Chat with shop".
  // The shop's search, filters and sort live in the address so Back from a product restores the list.
  validateSearch: (
    search: Record<string, unknown>,
  ): { chat?: number; q?: string; filters?: CatalogFilters; sort?: CatalogSort; view?: string } => {
    // `view` is the product open in Quick View; it is its own Back step so phone Back closes it.
    const view =
      typeof search["view"] === "string" && /^[0-9a-f-]{36}$/i.test(search["view"])
        ? search["view"]
        : "";
    const q = typeof search["q"] === "string" ? search["q"].trim().slice(0, 100) : "";
    const filters = catalogFiltersFromSearch(search["filters"]);
    const sort = catalogSortFromSearch(search["sort"]);
    return {
      ...(search["chat"] === 1 || search["chat"] === "1" ? { chat: 1 } : {}),
      ...(q ? { q } : {}),
      ...(filters ? { filters } : {}),
      ...(sort ? { sort } : {}),
      ...(view ? { view } : {}),
    };
  },
  loader: ({ params, context: { queryClient: qc } }) =>
    warm([
      qc
        .fetchQuery(shopQuery(params.slug))
        .then((s) => s && qc.prefetchInfiniteQuery(catalogQuery({ shopId: s.id }))),
    ]),
  component: ShopPage,
});

function ShopPage() {
  const { slug } = Route.useParams();
  const { chat, q, filters, sort, view } = Route.useSearch();
  const router = useRouter();
  // True only for the step this page added when a card was tapped, so closing can step back.
  const viewPushed = useRouterState({
    select: (s) => (s.location.state as { quickView?: boolean }).quickView === true,
  });
  const [tapped, setTapped] = useState<Product | null>(null);
  const { t } = useApp();
  const tw = useTownshipName();
  const shop = useQuery(shopQuery(slug));
  const cats = useQuery(shopCategoriesQuery(shop.data?.id));
  const published = useQuery(shopPublishedCategoryIdsQuery(shop.data?.id));
  const navigate = Route.useNavigate();
  useEffect(() => {
    if (shop.data && shop.data.slug !== slug)
      navigate({
        to: "/shops/$slug",
        params: { slug: shop.data.slug },
        search: (previous) => previous,
        replace: true,
      });
  }, [shop.data, slug, chat, navigate]);
  const chatOpened = useCallback(() => {
    void navigate({
      to: "/shops/$slug",
      params: { slug },
      search: ({ chat: _opened, ...rest }) => rest,
      replace: true,
      resetScroll: false,
    });
  }, [navigate, slug]);
  // Changing a filter replaces the current step, so Back never walks through filter changes.
  const browse = (next: { q?: string; filters?: CatalogFilters; sort?: CatalogSort }) =>
    void navigate({
      to: "/shops/$slug",
      params: { slug },
      search: (previous) => {
        const merged = { ...previous, ...next };
        const kept = catalogFilterSearchParam(merged.filters ?? emptyCatalogFilters);
        return {
          ...(merged.chat ? { chat: merged.chat } : {}),
          ...(merged.q ? { q: merged.q } : {}),
          ...(kept ? { filters: kept } : {}),
          ...(merged.sort && merged.sort !== "relevance" ? { sort: merged.sort } : {}),
        };
      },
      replace: true,
      resetScroll: false,
    });

  const openQuickView = (p: Product) => {
    setTapped(p);
    void navigate({
      to: "/shops/$slug",
      params: { slug },
      search: (previous) => ({ ...previous, view: p.id }),
      state: { quickView: true } as never,
      resetScroll: false,
    });
  };
  const closeQuickView = () => {
    if (viewPushed) router.history.back();
    else
      void navigate({
        to: "/shops/$slug",
        params: { slug },
        search: ({ view: _closed, ...rest }) => rest,
        replace: true,
        resetScroll: false,
      });
  };

  if (shop.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (shop.isError) return <ErrorBox onRetry={() => shop.refetch()} />;
  const s = shop.data;
  if (!s)
    return (
      <div className="py-10">
        <EmptyState text={t("search.none")} />
      </div>
    );

  const address = s.township_id || s.address ? addressLabel(s.address, tw(s.township_id)) : "";
  const hasAbout = Boolean(s.description || address || s.phone || s.delivery_note);
  // Only categories with a published product; the list stays empty until that is known.
  const shownCategories = (cats.data ?? []).filter((c) => published.data?.includes(c.id));
  const badge =
    "inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs leading-relaxed text-primary";

  return (
    <div className="py-3 md:py-5">
      <div className="surface min-w-0 overflow-hidden shadow-marketplace">
        <div className="relative hidden aspect-[5/1] max-h-52 w-full overflow-hidden bg-muted md:block">
          <MediaImg
            path={s.cover_url}
            alt={s.name}
            className="size-full"
            eager
            fallback={
              <div
                aria-hidden
                className="grid size-full place-items-center bg-linear-to-br from-primary-soft to-surface text-primary"
              >
                <Store className="size-10 md:size-14" strokeWidth={1.5} />
              </div>
            }
          />
        </div>
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 p-3 md:grid-cols-[minmax(0,1fr)_auto] md:gap-6 md:px-5 md:pb-4">
          <div className="contents md:flex md:min-w-0 md:items-start md:gap-4">
            <div className="relative size-11 shrink-0 overflow-hidden rounded-full border border-hairline bg-card md:-mt-8 md:size-20 md:border-4 md:border-card">
              <MediaImg
                path={s.logo_url}
                alt=""
                className="size-full max-md:object-contain max-md:opacity-100"
                fallback={
                  <div className="grid size-full place-items-center bg-primary-soft text-primary">
                    <Store aria-hidden className="size-5" />
                  </div>
                }
              />
            </div>
            <div className="contents md:block md:min-w-0 md:flex-1 md:space-y-1.5">
              <h1 className="wrap-anywhere font-display text-lg font-bold leading-relaxed text-heading md:text-3xl">
                {s.name}
              </h1>
              {(s.offers_delivery || s.offers_pickup) && (
                <div className="col-span-full flex flex-wrap gap-1.5 md:gap-2">
                  {s.offers_delivery && (
                    <span className={badge}>
                      <Bike aria-hidden className="size-3.5 shrink-0" />
                      {t("shop.delivery")}
                    </span>
                  )}
                  {s.offers_pickup && (
                    <span className={badge}>
                      <Store aria-hidden className="size-3.5 shrink-0" />
                      {t("shop.pickup")}
                    </span>
                  )}
                </div>
              )}
              {s.opening_hours && (
                <p className="col-span-full flex min-w-0 items-start gap-1.5 text-sm leading-relaxed">
                  <Clock aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
                  <span className="sr-only">{t("shop.hours")}: </span>
                  <span className="min-w-0 break-words">{s.opening_hours}</span>
                </p>
              )}
            </div>
          </div>
          <ChatWithShop
            shopId={s.id}
            shopName={s.name}
            compactOnPhone
            autoOpen={chat === 1}
            onAutoOpened={chatOpened}
            className="min-h-11 rounded-xl border-primary bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground max-md:col-start-3 max-md:row-start-1 max-md:gap-1.5 max-md:px-3 md:min-w-48"
          />
        </div>
        {(hasAbout || s.cover_url) && (
          <details
            key={s.id}
            className={`group border-t px-3 md:px-5 ${hasAbout ? "" : "md:hidden"}`}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-heading [&::-webkit-details-marker]:hidden">
              <span className="md:hidden">{t("shop.information")}</span>
              <span className="hidden md:inline">{t("shop.about")}</span>
              <ChevronDown
                aria-hidden
                className="size-5 shrink-0 text-primary transition-transform group-open:rotate-180"
              />
            </summary>
            {s.cover_url && (
              <div className="pb-3 md:hidden">
                <MediaImg
                  path={s.cover_url}
                  alt={s.name}
                  className="h-auto w-full rounded-xl object-contain opacity-100"
                />
              </div>
            )}
            <dl className="grid min-w-0 gap-3 pb-4 text-sm leading-relaxed empty:hidden md:grid-cols-3 md:gap-6">
              {s.description && (
                <div className="flex min-w-0 gap-2">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <dt className="sr-only">{t("shop.about")}</dt>
                    <dd className="whitespace-pre-line break-words text-muted-foreground">
                      {s.description}
                    </dd>
                  </div>
                </div>
              )}
              {(address || s.delivery_note) && (
                <div className="flex min-w-0 gap-2">
                  <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <dt className="sr-only">{t("shop.address")}</dt>
                    {address && <dd className="break-words">{address}</dd>}
                    {s.delivery_note && (
                      <dd className="break-words text-xs text-muted-foreground">
                        {s.delivery_note}
                      </dd>
                    )}
                  </div>
                </div>
              )}
              {s.phone && (
                <div className="flex min-w-0 gap-2">
                  <Phone aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <dt className="sr-only">{t("shop.phone")}</dt>
                    <dd>
                      <a
                        href={`tel:${s.phone}`}
                        className="-mt-3 inline-flex min-h-11 items-center font-semibold tabular-nums text-primary hover:underline"
                      >
                        {s.phone}
                      </a>
                    </dd>
                  </div>
                </div>
              )}
            </dl>
          </details>
        )}
      </div>
      <Section variant="marketplace" title={t("shop.products")}>
        {(cats.isError || published.isError) && (
          <ErrorBox
            onRetry={() => {
              void cats.refetch();
              void published.refetch();
            }}
          />
        )}
        <ProductBrowser
          key={s.id}
          shopId={s.id}
          shopCategories={shownCategories}
          appliedFilters={filters ?? emptyCatalogFilters}
          onFiltersChange={(next) => browse({ filters: next })}
          appliedSort={sort ?? "relevance"}
          onSortChange={(next) => browse({ sort: next })}
          appliedShopSearch={q ?? ""}
          onShopSearchChange={(next) => browse({ q: next })}
          onProductOpen={openQuickView}
        />
      </Section>
      <ProductQuickView id={view} shopId={s.id} preview={tapped} onClose={closeQuickView} />
    </div>
  );
}
