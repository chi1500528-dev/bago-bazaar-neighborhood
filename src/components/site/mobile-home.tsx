import { MobileShortcuts } from "./mobile-shortcuts";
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
import { categoriesQuery } from "@/lib/queries";
import { DirectoryHeading, DesktopPromotions, CategoryRail } from "./desktop-discovery";
import { ShopFeedCard } from "./shop-feed-card";

function BannerSlot({ desktop }: { desktop: boolean }) {
  const q = useQuery(bannerQuery);
  return q.data ? <HomeBanner desktop={desktop} banner={q.data} /> : null;
}

function ShopList({ tab, open, desktop }: { tab: Tab; open: Open; desktop: boolean }) {
  const { session, t, authReady } = useApp();
  const user = session?.user.id;
  const q = useInfiniteQuery({
    ...shopFeedQuery(tab, user),
    enabled: authReady && (tab !== "following" || !!user),
  });
  const categories = useQuery(categoriesQuery);
  const categoryRows = Array.isArray(categories.data) ? categories.data : [];
  if (q.isPending)
    return (
      <p role="status" className="p-6 text-center">
        {t("common.loading")}
      </p>
    );
  if (q.isError && !q.isFetchNextPageError) return <ErrorBox onRetry={() => q.refetch()} />;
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
      categories={categoryRows}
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
export function MobileHome(props: Search) {
  return <HomeFeed {...props} desktop={false} />;
}
export function DesktopHome(props: Search) {
  return <HomeFeed {...props} desktop />;
}
function HomeFeed({ tab = "discover", view, shop, desktop }: Search & { desktop: boolean }) {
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
  const content =
    tab === "saved" ? (
      <WishlistContent onOpen={open} plainHeading={!desktop} />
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
      {!desktop && <MobileShortcuts selected={isDirectoryTab(tab) ? "shops" : tab} />}
      {isDirectoryTab(tab) && <DirectoryHeading selected={tab} />}
      {desktop && tab === "discover" && <CategoryRail />}
      {tab === "discover" && <BannerSlot desktop={desktop} />}
      <div key={session?.user.id ?? "guest"} className="grid min-w-0 grid-cols-1 gap-3">
        {tab === "following" || tab === "saved" ? <RequireAuth>{content}</RequireAuth> : content}
      </div>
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
