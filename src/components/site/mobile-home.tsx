import { useLayoutEffect, useRef } from "react";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useInfiniteQuery, useQueryClient, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { effectivePrice, formatMMK } from "@/lib/domain/rules";
import { HeartButton } from "@/lib/wishlist";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBox, MediaImg } from "./bits";
import { ProductQuickView } from "./product-quick-view";
import { WishlistContent } from "./wishlist-content";
import { RequireAuth } from "./shell";
import { HomeBanner } from "./home-banner";

import { isDirectoryTab, type Search, type Tab } from "@/lib/domain/mobile-home";
import { feedBatch, bannerQuery, shopFeedQuery, type Open, type Shop } from "@/lib/home-feed";
import { DirectoryHeading, DesktopPromotions, CategoryRail } from "./desktop-discovery";
import { ScrollRail } from "./scroll-rail";
function BannerSlot({ desktop }: { desktop: boolean }) {
  const q = useQuery(bannerQuery);
  return q.data ? <HomeBanner desktop={desktop} banner={q.data} /> : null;
}
function Follow({ shop, user, tab }: { shop: Shop; user: string | undefined; tab: Tab }) {
  const { t } = useApp();
  const qc = useQueryClient();
  const active = !!shop.shop_follows?.length;
  const m = useMutation({
    mutationFn: async () => {
      if (!user) throw Error();
      const table = supabase.from("shop_follows");
      const request = active
        ? table.delete().eq("user_id", user).eq("shop_id", shop.id)
        : table.insert({ user_id: user, shop_id: shop.id });
      const { error } = await request.select("shop_id").single();
      if (error) throw error;
    },
    onError: () => toast.error(t("err.generic")),
    onSettled: () => qc.invalidateQueries({ queryKey: ["feed", user] }),
  });
  const style =
    "inline-flex min-h-11 shrink-0 items-center rounded-full border border-primary px-3 text-sm font-semibold text-primary aria-pressed:bg-primary-soft";
  return user ? (
    <button
      className={style}
      aria-pressed={active}
      disabled={m.isPending}
      onClick={() => m.mutate()}
    >
      {m.isPending ? "…" : t(active ? "feed.following" : "feed.follow")}
    </button>
  ) : (
    <Link
      className={style}
      to="/auth"
      search={{ returnTo: tab === "discover" ? "/" : "/?tab=" + tab }}
    >
      {t("feed.follow")}
    </Link>
  );
}

function ProductStrip({
  desktop,
  id,
  children,
}: {
  desktop: boolean;
  id: string;
  children: React.ReactNode;
}) {
  if (desktop)
    return (
      <ScrollRail restorationId={id} className="gap-3 pb-2">
        {children}
      </ScrollRail>
    );
  return (
    <div
      className="storefront-scroll flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain pb-1.5"
      data-scroll-restoration-id={id}
    >
      {children}
    </div>
  );
}
function ShopList({ tab, open, desktop }: { tab: Tab; open: Open; desktop: boolean }) {
  const { session, lang, t, authReady } = useApp();
  const user = session?.user.id;
  const q = useInfiniteQuery({
    ...shopFeedQuery(tab, user),
    enabled: authReady && (tab !== "following" || !!user),
  });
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
    <article
      key={shop.id}
      className="min-w-0 rounded-2xl border border-hairline bg-card px-2.5 md:px-5 md:py-1 shadow-marketplace"
    >
      <div className="flex items-center gap-2 py-2.5">
        <MediaImg
          path={shop.logo_url}
          alt=""
          className="size-11 md:size-14 shrink-0 rounded-full object-contain shadow-soft"
          fallback={<Store className="size-10 shrink-0 text-primary" />}
        />
        <h2 className="min-w-0 flex-1 wrap-anywhere text-base md:text-xl font-bold leading-snug text-heading">
          {shop.name}
        </h2>
        <Follow user={user} shop={shop} tab={tab} />
      </div>
      {shop.products.length > 0 && (
        <ProductStrip desktop={desktop} id={"strip-" + tab + "-" + shop.id}>
          {shop.products.map((p) => (
            <div
              key={p.id}
              className="relative md:w-[calc((100%-1.5rem)/3)] md:min-w-0 md:max-w-none w-[36%] min-w-28 max-w-44 shrink-0 snap-start rounded-xl bg-muted/40"
            >
              <button
                className="block w-full rounded-xl pb-1 text-center text-[13px] md:text-base font-bold text-price"
                aria-label={p.name + " · " + formatMMK(effectivePrice(p), lang)}
                onClick={() => open(p)}
              >
                <MediaImg
                  path={p.images[0]}
                  alt={p.name}
                  className="mb-1 aspect-[1.42] md:aspect-[1.6] w-full rounded-xl object-cover"
                />
                {formatMMK(effectivePrice(p), lang)}
              </button>
              <HeartButton productId={p.id} className="absolute top-0 right-0 size-9" />
            </div>
          ))}
        </ProductStrip>
      )}
      <Link
        className="flex min-h-11 items-center justify-between border-t border-hairline py-1.5 pl-1 md:text-lg font-bold text-heading"
        to="/shops/$slug"
        params={{ slug: shop.slug }}
      >
        {t("feed.visit")}
        <span className="grid size-7 place-items-center rounded-full bg-primary-soft">
          <ArrowRight className="size-5" />
        </span>
      </Link>
    </article>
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
  const { t, session } = useApp();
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
      {isDirectoryTab(tab) ? (
        <DirectoryHeading selected={tab} />
      ) : desktop ? (
        tab === "discover" ? (
          <CategoryRail />
        ) : null
      ) : (
        <nav className="home-sticky-row home-feed-tabs flex items-center justify-between gap-0.5">
          {(["discover", "shops", "categories", "saved"] as const).map((key) => (
            <Link
              key={key}
              {...(key === "categories"
                ? { to: "/categories" as const }
                : { to: "/" as const, search: key === "discover" ? {} : { tab: key } })}
              activeOptions={{ exact: true }}
              aria-current={key === tab ? "page" : undefined}
              className="flex min-h-10 flex-auto items-center justify-center rounded-full px-1 text-center text-sm font-semibold aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
            >
              {key === "categories" ? t("nav.categories") : t(`feed.${key}`)}
            </Link>
          ))}
        </nav>
      )}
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
