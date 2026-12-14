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

import { tabs, type Search, type Tab } from "@/lib/domain/mobile-home";
function BannerSlot() {
  const q = useQuery({
    queryKey: ["promos", "home"],
    queryFn: async ({ signal }) => {
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from("promotions")
        .select("*")
        .eq("is_home_banner", true)
        .eq("is_active", true)
        .lte("starts_at", now)
        .or("ends_at.is.null,ends_at.gt." + now)
        .order("sort")
        .order("id")
        .limit(1)
        .abortSignal(signal)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  return q.data ? <HomeBanner banner={q.data} /> : null;
}

type Tile = {
  id: string;
  shop_id: string;
  name: string;
  images: string[];
  price: number;
  sale_price: number | null;
  stock: number;
};
type Shop = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  products: Tile[];
  shop_follows?: { shop_id: string }[];
};
type Open = (item: Pick<Tile, "id" | "shop_id">) => void;
const batch = 6;
async function fetchShops(tab: Tab, user: string | undefined, start: number, signal: AbortSignal) {
  const follows = user
    ? tab === "following"
      ? ",shop_follows!inner(shop_id)"
      : ",shop_follows(shop_id)"
    : "";
  const query = supabase
    .from("shops")
    .select(
      "id,slug,name,logo_url,products(id,shop_id,name,images,price,sale_price,stock)" + follows,
    )
    .eq("status", "approved")
    .eq("is_active", true)
    .eq("products.is_active", true)
    .order("created_at", { referencedTable: "products", ascending: false })
    .order("id", { referencedTable: "products" })
    .limit(6, { referencedTable: "products" });
  if (user) query.eq("shop_follows.user_id", user);
  if (tab === "discover")
    query.order("is_featured", { ascending: false }).order("created_at", { ascending: false });
  else query.order("name");
  const { data, error } = await query
    .order("id")
    .range(start, start + batch)
    .abortSignal(signal);
  if (error) throw error;
  return (data ?? []) as unknown as Shop[];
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

function ShopList({ tab, open }: { tab: Tab; open: Open }) {
  const { session, lang, t, authReady } = useApp();
  const user = session?.user.id;
  const q = useInfiniteQuery({
    queryKey: ["feed", user, tab],
    enabled: authReady && (tab !== "following" || !!user),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => fetchShops(tab, user, pageParam, signal),
    getNextPageParam: (last, _, offset) => (last.length > batch ? offset + batch : undefined),
  });
  if (q.isPending)
    return (
      <p role="status" className="p-6 text-center">
        {t("common.loading")}
      </p>
    );
  if (q.isError && !q.isFetchNextPageError) return <ErrorBox onRetry={() => q.refetch()} />;
  const shops = q.data?.pages.flatMap((rows) => rows.slice(0, batch)) ?? [];
  if (!shops.length)
    return <EmptyState text={t(tab === "following" ? "feed.empty" : "common.none_yet")} />;
  return (
    <>
      {shops.map((shop) => (
        <article
          key={shop.id}
          className="min-w-0 rounded-2xl border border-hairline bg-card px-2.5 shadow-marketplace"
        >
          <div className="flex items-center gap-2 py-2.5">
            <MediaImg
              path={shop.logo_url}
              alt=""
              className="size-11 shrink-0 rounded-full object-contain shadow-soft"
              fallback={<Store className="size-10 shrink-0 text-primary" />}
            />
            <h2 className="min-w-0 flex-1 wrap-anywhere text-base font-bold leading-snug text-heading">
              {shop.name}
            </h2>
            <Follow user={user} shop={shop} tab={tab} />
          </div>
          {shop.products.length > 0 && (
            <div
              className="storefront-scroll flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain pb-1.5"
              data-scroll-restoration-id={"strip-" + tab + "-" + shop.id}
            >
              {shop.products.map((p) => (
                <div
                  key={p.id}
                  className="relative w-[36%] min-w-28 max-w-44 shrink-0 snap-start rounded-xl bg-muted/40"
                >
                  <button
                    className="block w-full rounded-xl pb-1 text-center text-[13px] font-bold text-price"
                    aria-label={p.name + " · " + formatMMK(effectivePrice(p), lang)}
                    onClick={() => open(p)}
                  >
                    <MediaImg
                      path={p.images[0]}
                      alt={p.name}
                      className="mb-1 aspect-[1.42] w-full rounded-xl object-cover"
                    />
                    {formatMMK(effectivePrice(p), lang)}
                  </button>
                  <HeartButton productId={p.id} className="absolute top-0 right-0 size-9" />
                </div>
              ))}
            </div>
          )}
          <Link
            className="flex min-h-11 items-center justify-between border-t border-hairline py-1.5 pl-1 font-bold text-heading"
            to="/shops/$slug"
            params={{ slug: shop.slug }}
          >
            {t("feed.visit")}
            <span className="grid size-7 place-items-center rounded-full bg-primary-soft">
              <ArrowRight className="size-5" />
            </span>
          </Link>
        </article>
      ))}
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

export function MobileHome({ tab = "discover", view, shop }: Search) {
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
      window.scrollTo({ top: snapshot.y, behavior: "instant" });
      for (const [el, x] of snapshot.strips) if (el.isConnected) el.scrollLeft = x;
      position.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [view, tab, session?.user.id]);
  const open: Open = (p) => {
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
    tab === "saved" ? <WishlistContent onOpen={open} /> : <ShopList tab={tab} open={open} />;
  return (
    <div ref={feed} className="grid min-w-0 grid-cols-1 gap-2.5 pb-4 md:hidden">
      <nav className="home-feed-tabs flex items-center justify-between gap-0.5">
        {tabs.map((key) => (
          <Link
            key={key}
            to="/"
            search={key === "discover" ? {} : { tab: key }}
            activeOptions={{ exact: true }}
            aria-current={key === tab ? "page" : undefined}
            className="flex min-h-10 flex-auto items-center justify-center rounded-full px-1 text-center text-sm font-semibold aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
          >
            {t(`feed.${key}`)}
          </Link>
        ))}
      </nav>
      {tab === "discover" && <BannerSlot />}
      <div key={session?.user.id ?? "guest"} className="grid min-w-0 grid-cols-1 gap-3">
        {tab === "following" || tab === "saved" ? <RequireAuth>{content}</RequireAuth> : content}
      </div>
      <ProductQuickView
        home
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
