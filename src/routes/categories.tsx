import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { EmptyState, ErrorBox } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { CategoryTurn } from "@/components/site/category-turn";
import { ShoppingIcon } from "@/components/site/shopping-icon";
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ShopFeedCard } from "@/components/site/shop-feed-card";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { categoryShopFeedQuery, feedBatch, type Open } from "@/lib/home-feed";
import { categoryScopeIds, type ShopFeedCategory } from "@/lib/domain/shop-feed";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/categories")({
  // `category` is a marketplace category slug; an old /c/<slug> link lands here with it.
  validateSearch: (search: Record<string, unknown>): { category?: string } => {
    const category = search["category"];
    return typeof category === "string" && /^[a-z0-9][a-z0-9-]{0,199}$/i.test(category)
      ? { category }
      : {};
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
  const { category: chosen } = Route.useSearch();
  const all = q.data ?? [];
  const top = all.filter((category) => !category.parent_id);
  const linked = chosen ? all.find((category) => category.slug === chosen) : undefined;
  const selected = top.find((category) => category.id === (linked?.parent_id ?? linked?.id));
  // A subcategory from an older link narrows the results inside its main category.
  const sub = linked?.parent_id && linked.parent_id === selected?.id ? linked : undefined;
  const scope = sub ?? selected;
  const scopeIds = scope ? categoryScopeIds(scope.id, all) : [];
  const user = session?.user.id;
  const feed = useInfiniteQuery({
    ...categoryShopFeedQuery(scopeIds, user),
    enabled: authReady && q.isSuccess && (!chosen || !!scope),
  });
  const shops = feed.data?.pages.flatMap((rows) => rows.slice(0, feedBatch)) ?? [];
  const open: Open = (product) => void navigate({ to: "/p/$id", params: { id: product.id } });

  const [expanded, setExpanded] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const update = () => {
      const box = el.getBoundingClientRect();
      const ids = Array.from(el.children)
        .filter((child) => {
          const rect = child.getBoundingClientRect();
          return rect.right <= box.left + 1 || rect.left >= box.right - 1;
        })
        .map((child) => child.id);
      setHidden((prev) => (prev.join(",") === ids.join(",") ? prev : ids));
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    for (const tile of el.children) observer.observe(tile);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [q.data]);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const target = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!target) {
      el.scrollLeft = 0;
      return;
    }
    const box = el.getBoundingClientRect(),
      tile = target.getBoundingClientRect();
    if (tile.left < box.left || tile.right > box.right) el.scrollLeft += tile.left - box.left;
  }, [selected?.id, q.data]);
  const categoryButton = (category?: MarketplaceCategory, extra = false) => {
    const on = category ? category.id === selected?.id : !chosen;
    const slug = category?.slug ?? "all-categories";
    return (
      <button
        key={slug}
        id={extra ? undefined : "tile-" + slug}
        type="button"
        aria-pressed={on}
        aria-controls="category-results"
        onClick={() => {
          setExpanded(false);
          if (extra) {
            const target = document.getElementById("tile-" + slug);
            target?.focus({ preventScroll: true });
            if (target && rail.current)
              rail.current.scrollLeft +=
                target.getBoundingClientRect().left - rail.current.getBoundingClientRect().left;
          }
          void navigate({
            to: ".",
            search: category ? { category: slug } : {},
            replace: true,
            resetScroll: false,
          });
        }}
        className={cn(
          "flex min-w-0 shrink-0 snap-start flex-col items-center gap-1 rounded-xl border px-0.5 py-2 text-center text-xs max-[350px]:text-[11px] font-semibold leading-relaxed focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:text-sm",
          extra && "max-sm:gap-0.5 max-sm:px-0 max-sm:py-1.5",
          !category && "w-20 md:w-28",
          on
            ? "border-primary bg-primary-soft text-primary"
            : "border-transparent text-heading hover:border-primary/40 hover:text-primary",
        )}
      >
        <span className={cn("block size-11 shrink-0 md:size-14", extra && "max-sm:size-10")}>
          <CategoryTurn
            key={slug}
            slug={slug}
            motion={showObjects}
            fallback={
              category ? (
                <CategoryArtwork slug={slug} icon={category.icon} customPath={category.image_url} />
              ) : (
                <ShoppingIcon name="categories" />
              )
            }
          />
        </span>
        <span className="w-full wrap-anywhere">
          {category ? pick(category.name_my, category.name_en) : t("nav.all_categories")}
        </span>
      </button>
    );
  };
  const title = scope ? pick(scope.name_my, scope.name_en) : t("categories.all_products");
  const results = (
    <section id="category-results" aria-label={title} className="min-w-0 flex-1">
      <h2 className="mb-2 min-w-0 break-words text-base font-bold leading-relaxed text-heading md:mb-3 md:text-xl">
        {title}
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
              key={(scope?.id ?? "all") + "-" + shop.id}
              shop={shop}
              categoryIds={scopeIds}
              desktop={desktop}
              open={open}
              user={user}
              returnTo={chosen ? "/categories?category=" + chosen : "/categories"}
              stripId={"strip-categories-" + (scope?.id ?? "all") + "-" + shop.id}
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
        <div
          className="h-14 animate-pulse rounded-xl bg-muted"
          role="status"
          aria-label={t("common.loading")}
        />
      ) : q.isError ? (
        <ErrorBox onRetry={() => q.refetch()} />
      ) : (
        <>
          <div
            role="group"
            aria-label={t("nav.categories")}
            className="mb-3 flex min-w-0 items-start gap-1"
          >
            {categoryButton()}
            <div
              ref={rail}
              data-scroll-restoration-id="categories-rail"
              className="storefront-scroll grid min-w-0 flex-1 snap-x snap-mandatory auto-cols-[50%] grid-flow-col overflow-x-auto overscroll-x-contain min-[430px]:auto-cols-[33.3333%] min-[540px]:auto-cols-[25%] sm:auto-cols-[20%] md:auto-cols-[16.6667%] lg:auto-cols-[12.5%] xl:auto-cols-[10%]"
            >
              {top.map((c) => categoryButton(c))}
            </div>
            <button
              type="button"
              aria-label={t("home.more_categories")}
              aria-expanded={expanded}
              aria-controls="extra-categories"
              disabled={!hidden.length && !expanded}
              onClick={() => setExpanded(!expanded)}
              className="mt-2 grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40 md:mt-3"
            >
              <ChevronDown aria-hidden className={cn("size-5", expanded && "rotate-180")} />
            </button>
          </div>
          <div
            id="extra-categories"
            hidden={!expanded}
            className="mb-4 grid grid-cols-3 gap-0.5 rounded-2xl bg-card p-1 min-[360px]:grid-cols-4 sm:grid-cols-6 sm:gap-1 sm:p-2 lg:grid-cols-9 xl:grid-cols-11"
          >
            {expanded &&
              top
                .filter((c) => hidden.includes("tile-" + c.slug))
                .map((c) => categoryButton(c, true))}
          </div>
          {chosen && !scope ? <EmptyState text={t("categories.unavailable")} /> : results}
        </>
      )}
    </div>
  );
}
