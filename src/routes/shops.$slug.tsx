import { ShopGlyph } from "@/components/site/shopping-icon";
import { ShopIdentity } from "@/components/site/shop-identity";
import { ShopPageFollow } from "@/components/site/shop-feed-card";
import { ShopLocation } from "@/components/site/shop-location";
import { shopCategoriesQuery, shopPublishedCategoryIdsQuery, shopQuery, warm } from "@/lib/queries";
import {
  catalogFilterSearchParam,
  catalogFiltersFromSearch,
  catalogQuery,
  catalogCountQuery,
  catalogSortFromSearch,
  emptyCatalogFilters,
  type CatalogFilters,
  type CatalogSort,
} from "@/lib/catalog";
import { ProductBrowser } from "@/components/site/browser";
import { useCallback, useEffect } from "react";
import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bike, ChevronDown, Clock, MapPin, Phone } from "lucide-react";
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
  ): { chat?: number; q?: string; filters?: CatalogFilters; sort?: CatalogSort } => {
    const q = typeof search["q"] === "string" ? search["q"].trim().slice(0, 100) : "";
    const filters = catalogFiltersFromSearch(search["filters"]);
    const sort = catalogSortFromSearch(search["sort"]);
    return {
      ...(search["chat"] === 1 || search["chat"] === "1" ? { chat: 1 } : {}),
      ...(q ? { q } : {}),
      ...(filters ? { filters } : {}),
      ...(sort ? { sort } : {}),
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
  const { chat, q, filters, sort } = Route.useSearch();
  const { t } = useApp();
  const tw = useTownshipName();
  const shop = useQuery(shopQuery(slug));
  const cats = useQuery(shopCategoriesQuery(shop.data?.id));
  const published = useQuery(shopPublishedCategoryIdsQuery(shop.data?.id));
  const total = useQuery({ ...catalogCountQuery({ shopId: shop.data?.id ?? "" }), enabled: !!shop.data?.id });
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
        <p className="flex gap-2"><Bike aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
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
      <div className="hidden desk:mb-2 desk:block"><HistoryBackArrow to="/" showLabel /></div>
      <div className="min-w-0 overflow-hidden rounded-2xl border border-hairline bg-card shadow-marketplace">
        {s.cover_url && <MediaImg path={s.cover_url} alt="" className="h-24 w-full object-cover opacity-100 sm:h-32 desk:h-44" eager />}
        <div className="p-3 desk:p-4">
          <div className="flex min-w-0 flex-col gap-2 desk:flex-row desk:items-center desk:justify-between">
            <div className="min-w-0"><ShopIdentity shop={s} name={s.name} logo={s.logo_url} categoryId={s.category_id} township={tw(s.township_id)} count={total.data} heading />

            </div>
            <div className="grid grid-cols-2 gap-2 desk:flex desk:shrink-0">
              <ShopPageFollow id={s.id} slug={s.slug} />
              <ChatWithShop shopId={s.id} shopName={s.name} compactOnPhone autoOpen={chat === 1} onAutoOpened={chatOpened} className="min-w-0 rounded-full bg-primary-soft text-primary" />
            </div>
          </div>
          <details key={s.id} className="group mt-2 border-t border-hairline">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold text-heading">{t("shop.information")}<ChevronDown aria-hidden className="size-4 group-open:rotate-180" /></summary>
            <div className="grid gap-3 pb-2 desk:grid-cols-2">
              <div className="space-y-2">{details}{s.opening_hours?.trim() && <p className="flex gap-2 text-sm leading-relaxed"><Clock aria-hidden className="mt-1 size-4 shrink-0 text-primary" />{t("shop.hours")} · {s.opening_hours}</p>}</div>
              <div className="space-y-2">{(["delivery", "pickup"] as const).map(method => {
                const delivery = method === "delivery"; if (!(delivery ? s.offers_delivery : s.offers_pickup)) return null;
                const note = (delivery ? s.public_delivery_note : s.public_pickup_note)?.trim();
                return <div key={method} className="rounded-xl bg-sage p-3 text-sm"><p className="flex items-start gap-2 font-medium text-heading">{delivery?<Bike aria-hidden className="mt-1 size-4 shrink-0 text-primary"/>:<ShopGlyph aria-hidden className="mt-1 size-4 shrink-0 text-primary"/>}{t(delivery ? "shop.delivery" : "shop.pickup")}</p>{note && <p className="mt-1 whitespace-pre-line">{note}</p>}</div>;
              })}<ShopLocation key={s.id} shop={s} /></div>
            </div>
          </details>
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
        />
      </Section>
    </div>
  );
}
