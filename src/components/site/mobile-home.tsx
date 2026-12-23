import { CatalogLoading } from "@/components/site/catalog-loading";
import { useLayoutEffect, useRef } from "react";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBox } from "./bits";
import { ProductQuickView } from "./product-quick-view";
import { WishlistContent } from "./wishlist-content";
import { RequireAuth } from "./shell";
import { HomeBanner } from "./home-banner";

import { isDirectoryTab, type Search, type Tab } from "@/lib/domain/mobile-home";
import { feedBatch, bannerQuery, shopFeedQuery, type Open } from "@/lib/home-feed";
import { DirectoryHeading, DesktopPromotions } from "./desktop-discovery";
import { HomeCategoryBar } from "./home-category-bar";
import { ProductCard, useAddToCart } from "./cards";
import { categoriesQuery } from "@/lib/queries";
import { catalogQuery, CATALOG_WIDE_PAGE_SIZE, uniqueCatalogProducts } from "@/lib/catalog";
import { selectCategory } from "@/lib/domain/category-select";
import { ShopFeedCard } from "./shop-feed-card";
import { ShopDirectory } from "./shop-directory";

function BannerSlot({ desktop }: { desktop: boolean }) {
  const q = useQuery(bannerQuery);
  if (q.isPending) return null;
  return <HomeBanner desktop={desktop} banner={q.data ?? undefined} />;
}

function ShopList({ tab, open, desktop }: { tab: Tab; open: Open; desktop: boolean }) {
  const { session, t, authReady } = useApp();
  const user = session?.user.id;
  const q = useInfiniteQuery({
    ...shopFeedQuery(tab, user),
    enabled: authReady && (tab !== "following" || !!user),
  });
  if (q.isPending) return <CatalogLoading kind="feed" desktop={desktop} />;
  if (q.isError && !q.data?.pages[0]?.length) return <ErrorBox onRetry={() => q.refetch()} />;
  const shops = q.data?.pages.flatMap((rows) => rows.slice(0, feedBatch)) ?? [];
  if (!shops.length)
    return (
      <EmptyState
        text={t(
          tab === "featured"
            ? "feed.no_featured"
            : tab === "following"
              ? "feed.empty"
              : "common.none_yet",
        )}
      />
    );
  const cards = shops.map((shop) => (
    <ShopFeedCard
      key={shop.id}
      shop={shop}
      desktop={desktop}
      open={open}
      user={user}
      returnTo={tab === "discover" ? "/" : "/?tab=" + tab}
      stripId={"strip-" + tab + "-" + shop.id}
    />
  ));
  return (
    <>
      {desktop ? (
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2">{cards}</div>
      ) : (
        cards
      )}
      {q.isError && !q.isFetchNextPageError && <ErrorBox onRetry={() => q.refetch()} />}
      {q.isFetchNextPageError ? (
        <ErrorBox onRetry={() => q.fetchNextPage()} />
      ) : (
        q.hasNextPage && (
          <Button variant="outline" disabled={q.isFetching} onClick={() => q.fetchNextPage()}>
            {t(q.isFetchingNextPage ? "common.loading" : "common.more")}
          </Button>
        )
      )}
    </>
  );
}
/** Home: banner, Marketplace category bar, real subcategory chips and the public product grid. */
function ProductHome({
  category,
  sub,
  desktop,
}: {
  category?: string | undefined;
  sub?: string | undefined;
  desktop: boolean;
}) {
  const { t } = useApp();
  const { add } = useAddToCart();
  const cats = useQuery(categoriesQuery);
  const all = cats.data ?? [];
  const picked = selectCategory(all, category, sub);
  const products = useInfiniteQuery({
    ...catalogQuery(
      picked.ids.length ? { categoryIds: picked.ids } : {},
      undefined,
      "relevance",
      CATALOG_WIDE_PAGE_SIZE,
    ),
    // A category in the address waits for the category list, so All is never loaded by mistake.
    enabled: !category || !cats.isPending,
  });
  const items = uniqueCatalogProducts(products.data?.pages ?? []);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2.5 pb-2 desk:gap-4">
      <BannerSlot desktop={desktop} />
      {cats.isError ? (
        <ErrorBox onRetry={() => cats.refetch()} />
      ) : cats.isPending ? (
        <div
          className="h-20 animate-pulse rounded-xl bg-muted"
          role="status"
          aria-label={t("common.loading")}
        />
      ) : (
        <HomeCategoryBar
          top={all.filter((c) => !c.parent_id)}
          main={picked.main}
          sub={picked.sub}
          subs={picked.children}
        />
      )}
      <section aria-labelledby="home-products" className="min-w-0">
        <h1 id="home-products" className="mb-2 text-base font-bold text-heading desk:text-xl">
          {t("search.products")}
        </h1>
        {products.isPending ? (
          <CatalogLoading kind="products" />
        ) : products.isError && !items.length ? (
          <ErrorBox onRetry={() => products.refetch()} />
        ) : !items.length ? (
          <EmptyState text={t(picked.main ? "categories.empty_products" : "common.none_yet")} />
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
              <div className="mt-4 text-center">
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
      </section>
    </div>
  );
}
export function MobileHome(props: Search) {
  return <HomeFeed {...props} desktop={false} />;
}
export function DesktopHome(props: Search) {
  return <HomeFeed {...props} desktop />;
}
function HomeFeed({
  tab = "discover",
  view,
  shop,
  category,
  sub,
  desktop,
}: Search & { desktop: boolean }) {
  const { session } = useApp();
  const navigate = useNavigate();
  const router = useRouter();
  const pushed = useRouterState({
    select: (s) => (s.location.state as { quickView?: boolean }).quickView,
  });
  const search = tab === "discover" ? {} : { tab };
  // The router can have an older restored offset after a reload. Preserve the
  // actual viewport and strips from this tap, including a zero scroll position.
  const feed = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const position = useRef<{
    tab: Tab;
    user?: string | undefined;
    y: number;
    strips: [HTMLElement, number][];
  } | null>(null);
  useLayoutEffect(() => {
    if (view || !position.current) return;
    const snapshot = position.current;
    if (snapshot.tab !== tab || snapshot.user !== session?.user.id) {
      position.current = null;
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (desktop) trigger.current?.focus({ preventScroll: true });
      window.scrollTo({ top: snapshot.y, behavior: "instant" });
      for (const [el, x] of snapshot.strips) if (el.isConnected) el.scrollLeft = x;
      position.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [view, tab, session?.user.id, desktop]);
  const open: Open = (p) => {
    if (desktop && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement;
    position.current = {
      tab,
      user: session?.user.id,
      y: window.scrollY,
      strips: Array.from(
        feed.current?.querySelectorAll<HTMLElement>("[data-scroll-restoration-id]") ?? [],
        (el) => [el, el.scrollLeft],
      ),
    };
    void navigate({
      to: "/",
      search: { ...search, view: p.id, shop: p.shop_id },
      state: { quickView: true } as never,
      resetScroll: false,
    });
  };
  if (isDirectoryTab(tab)) return <div className="py-3"><ShopDirectory /></div>;
  const content =
    tab === "discover" ? null : tab === "saved" ? (
      <WishlistContent onOpen={open} />
    ) : (
      <ShopList desktop={desktop} tab={tab} open={open} />
    );
  return (
    <div
      ref={feed}
      className={
        desktop
          ? "hidden min-w-0 grid-cols-1 gap-5 md:grid"
          : "grid min-w-0 grid-cols-1 gap-2.5 pb-4 md:hidden"
      }
    >
      {isDirectoryTab(tab) && <DirectoryHeading selected={tab} />}
      {tab === "discover" ? (
        <ProductHome category={category} sub={sub} desktop={desktop} />
      ) : (
        <div key={session?.user.id ?? "guest"} className="grid min-w-0 grid-cols-1 gap-3">
          {tab === "saved" ? <RequireAuth>{content}</RequireAuth> : content}
        </div>
      )}
      {desktop && tab === "discover" && <DesktopPromotions />}
      <ProductQuickView
        home={!desktop}
        id={view}
        shopId={shop ?? ""}
        onClose={() =>
          pushed
            ? router.history.back()
            : navigate({ to: "/", search, replace: true, resetScroll: false })
        }
      />
    </div>
  );
}
