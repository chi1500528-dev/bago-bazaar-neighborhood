import { ShopPageFollow } from "@/components/site/shop-feed-card";
import { ShopLocation } from "@/components/site/shop-location";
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
import { Bike, ChevronDown, Clock, MapPin, Phone, Store } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { HistoryBackArrow, EmptyState, ErrorBox, MediaImg, Section } from "@/components/site/bits";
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
  const details = (s.description || address || s.phone || s.delivery_note) && (
    <div className="min-w-0 space-y-2 wrap-anywhere text-sm leading-relaxed">
      {s.description && (
        <p className="whitespace-pre-line text-muted-foreground">{s.description}</p>
      )}
      {address && (
        <p className="flex gap-2">
          <MapPin aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
          {address}
        </p>
      )}
      {s.delivery_note && (
        <p className="text-muted-foreground">
          {t("merchant.delivery_note")} · {s.delivery_note}
        </p>
      )}
      {s.phone && (
        <a
          href={"tel:" + s.phone}
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        >
          <Phone aria-hidden className="size-4" />
          {s.phone}
        </a>
      )}
    </div>
  );
  // Only categories with a published product; the list stays empty until that is known.
  const shownCategories = (cats.data ?? []).filter((c) => published.data?.includes(c.id));
  return (
    <div className="py-3 md:py-5 [&_.shop-product-grid_.marketplace-product-image_img]:opacity-100">
      <div className="mb-2 flex flex-wrap items-center gap-1 md:gap-3">
        <HistoryBackArrow to="/" showLabel={false} />
        <div className="flex-1" />
        <ChatWithShop
          shopId={s.id}
          shopName={s.name}
          compactOnPhone
          autoOpen={chat === 1}
          onAutoOpened={chatOpened}
          className="border-primary bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground max-md:px-2"
        />
        <ShopPageFollow id={s.id} slug={s.slug} />
      </div>
      <div className="surface min-w-0 overflow-hidden shadow-marketplace">
        <div
          className={
            "relative isolate flex items-end bg-brand-action " +
            (s.cover_url ? "min-h-28 md:min-h-48 lg:min-h-56" : "")
          }
        >
          {s.cover_url && (
            <MediaImg
              path={s.cover_url}
              alt=""
              className="absolute inset-0 -z-20 size-full object-cover opacity-100"
              eager
            />
          )}
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-linear-to-t from-black/75 via-black/25 to-transparent"
          />
          <div className="flex min-w-0 items-center gap-3 bg-linear-to-r from-black/35 via-black/20 to-transparent p-3 text-white md:gap-4 md:p-5">
            <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-white text-[#006b2d] md:size-20">
              <MediaImg
                path={s.logo_url}
                alt=""
                className="size-full object-contain opacity-100"
                fallback={<Store aria-hidden className="size-6" />}
              />
            </div>
            <h1 className="wrap-anywhere font-display text-lg font-bold leading-relaxed text-white drop-shadow-md md:text-3xl">
              {s.name}
            </h1>
          </div>
        </div>
        <div className="grid min-w-0 gap-x-6 px-3 py-2 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:p-5">
          <div className="min-w-0 space-y-2">
            {s.opening_hours?.trim() && (
              <p className="flex items-start gap-2 text-sm leading-relaxed">
                <Clock aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
                <span className="wrap-anywhere">
                  {t("shop.hours")} · {s.opening_hours}
                </span>
              </p>
            )}
            <div className="hidden md:block">{details}</div>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-2 py-2 md:grid-cols-1 md:content-start md:border-l md:py-0 md:pl-5">
            {(["delivery", "pickup"] as const).map((method) => {
              const delivery = method === "delivery";
              if (!(delivery ? s.offers_delivery : s.offers_pickup)) return null;
              const Icon = delivery ? Bike : Store;
              const note = (delivery ? s.public_delivery_note : s.public_pickup_note)?.trim();
              return (
                <div
                  key={method}
                  className="min-w-0 rounded-xl bg-sage px-3 py-2 text-sm leading-relaxed"
                >
                  <div className="flex items-center gap-2 font-semibold text-primary">
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {t(delivery ? "shop.delivery" : "shop.pickup")}
                  </div>
                  {note && <p className="mt-1 whitespace-pre-line wrap-anywhere">{note}</p>}
                </div>
              );
            })}
          </div>
          {details && (
            <details key={s.id} className="group border-t md:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold">
                {t("shop.information")}
                <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
              </summary>
              {details}
            </details>
          )}
          <ShopLocation key={s.id} shop={s} />
        </div>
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
