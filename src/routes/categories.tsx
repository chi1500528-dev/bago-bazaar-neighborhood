import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { EmptyState, ErrorBox } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { CategoryTurn } from "@/components/site/category-turn";
import { ScrollRail } from "@/components/site/scroll-rail";
import { ShopFeedCard } from "@/components/site/shop-feed-card";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { categoryShopFeedQuery, feedBatch, type Open } from "@/lib/home-feed";
import {
  categoryScopeIds,
  type ShopFeedCategory,
} from "@/lib/domain/shop-feed";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/categories")({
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

type MarketplaceCategory = ShopFeedCategory & {
  slug: string;
  icon: string | null;
  image_url: string | null;
};

function Categories() {
  const { t, pick, session, authReady } = useApp();
  const navigate = Route.useNavigate();
  const desktop = useMediaQuery("(min-width: 768px)");
  const showObjects = useMediaQuery(
    "(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  const q = useQuery(categoriesQuery);
  const [chosen, setChosen] = useState<string | null>(null);
  const all = q.data ?? [];
  const top = all.filter((category) => !category.parent_id);
  const selected = top.find((category) => category.id === chosen) ?? top[0];
  const scopeIds = selected ? categoryScopeIds(selected.id, all) : [];
  const user = session?.user.id;
  const feed = useInfiniteQuery({
    ...categoryShopFeedQuery(scopeIds, user),
    enabled: authReady && scopeIds.length > 0,
  });
  const shops = feed.data?.pages.flatMap((rows) => rows.slice(0, feedBatch)) ?? [];
  const open: Open = (product) =>
    void navigate({ to: "/p/$id", params: { id: product.id } });

  const categoryButton = (category: MarketplaceCategory, mobile: boolean) => {
    const on = selected?.id === category.id;
    const original = (
      <CategoryArtwork slug={category.slug} icon={category.icon} customPath={category.image_url} />
    );
    return (
      <button
        key={category.id}
        type="button"
        aria-pressed={on}
        aria-controls="category-results"
        onClick={() => setChosen(category.id)}
        className={cn(
          "shrink-0 snap-start rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring",
          mobile
            ? "flex w-full flex-col items-center gap-1 px-1.5 py-2 text-center"
            : "flex w-40 items-center gap-2 px-2 py-1.5 lg:w-44",
          on
            ? "border-primary bg-primary-soft text-primary"
            : "border-transparent text-heading hover:border-primary/40 hover:text-primary",
        )}
      >
        <span className="block size-12 shrink-0 lg:size-14">
          <CategoryTurn
            key={category.slug}
            slug={category.slug}
            motion={mobile ? false : showObjects}
            fallback={original}
          />
        </span>
        <span
          className={cn(
            "min-w-0 break-words font-semibold leading-relaxed",
            mobile ? "text-[11px]" : "text-sm lg:text-base",
          )}
        >
          {pick(category.name_my, category.name_en)}
        </span>
      </button>
    );
  };

  const results = selected && (
    <section
      id="category-results"
      aria-label={pick(selected.name_my, selected.name_en)}
      className="min-w-0 flex-1"
    >
      <h2 className="mb-2 min-w-0 break-words text-base font-bold leading-relaxed text-heading md:mb-3 md:text-xl">
        {pick(selected.name_my, selected.name_en)}
      </h2>
      {feed.isPending ? (
        <p role="status" className="p-6 text-center text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : feed.isError && !feed.isFetchNextPageError ? (
        <ErrorBox onRetry={() => feed.refetch()} />
      ) : shops.length === 0 ? (
        <EmptyState text={t("categories.empty_products")} />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-5">
          {shops.map((shop) => (
            <ShopFeedCard
              key={selected.id + "-" + shop.id}
              shop={shop}
              categories={all}
              desktop={desktop}
              open={open}
              user={user}
              returnTo="/categories"
              stripId={"strip-categories-" + selected.id + "-" + shop.id}
            />
          ))}
        </div>
      )}
      {feed.isFetchNextPageError ? (
        <ErrorBox onRetry={() => feed.fetchNextPage()} />
      ) : (
        feed.hasNextPage && (
          <Button
            variant="outline"
            className="mt-3"
            disabled={feed.isFetching}
            onClick={() => feed.fetchNextPage()}
          >
            {t(feed.isFetchingNextPage ? "common.loading" : "common.more")}
          </Button>
        )
      )}
    </section>
  );

  return (
    <div className="py-3 md:py-4">
      <h1 className="mb-3 text-xl font-bold text-heading max-md:sr-only md:text-2xl">
        {t("nav.categories")}
      </h1>
      {q.isLoading ? (
        <div className="h-14 animate-pulse rounded-xl bg-muted" role="status" aria-label={t("common.loading")} />
      ) : q.isError ? (
        <ErrorBox onRetry={() => q.refetch()} />
      ) : !selected ? (
        <EmptyState text={t("common.none_yet")} />
      ) : desktop ? (
        <>
          <ScrollRail restorationId="categories-rail" className="mb-4 items-center gap-3 py-1">
            {top.map((category) => categoryButton(category, false))}
          </ScrollRail>
          {results}
        </>
      ) : (
        <div className="flex min-w-0 items-start gap-2.5">
          <div
            role="group"
            aria-label={t("nav.categories")}
            className="storefront-scroll flex max-h-[70dvh] w-24 shrink-0 flex-col gap-1.5 overflow-y-auto overscroll-y-contain pr-1"
          >
            {top.map((category) => categoryButton(category, true))}
          </div>
          {results}
        </div>
      )}
    </div>
  );
}
