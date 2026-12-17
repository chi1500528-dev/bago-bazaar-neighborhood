import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Plus, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { effectivePrice, formatMMK } from "@/lib/domain/rules";
import { productsForShopCategory, shopCategoryChips } from "@/lib/domain/shop-feed";
import { SHOP_CARD_TILES, shopCardProductsQuery, type Open, type Shop } from "@/lib/home-feed";
import { HeartButton } from "@/lib/wishlist";
import { cn } from "@/lib/utils";
import { MediaImg } from "./bits";
import { ChatWithShop } from "./chat";
import { ScrollRail } from "./scroll-rail";

function Follow({
  shop,
  user,
  returnTo,
}: {
  shop: Shop;
  user: string | undefined;
  returnTo: string;
}) {
  const { t } = useApp();
  const qc = useQueryClient();
  const saved = !!shop.shop_follows?.length;
  // The tap shows at once; `wanted` holds the choice until the saved state has caught up.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const active = wanted ?? saved;
  const latest = useRef(active);
  const savedNow = useRef(saved);
  savedNow.current = saved;
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refresh = () => qc.invalidateQueries({ queryKey: ["feed", user] });
  const toggle = async () => {
    if (!user) return;
    const next = !active;
    latest.current = next;
    setWanted(next);
    // One save runs at a time; taps made meanwhile only change the target it works towards.
    if (busy.current) return;
    busy.current = true;
    let stored = savedNow.current;
    try {
      for (;;) {
        while (stored !== latest.current) {
          const target = latest.current;
          const table = supabase.from("shop_follows");
          const request = target
            ? table.insert({ user_id: user, shop_id: shop.id })
            : table.delete().eq("user_id", user).eq("shop_id", shop.id);
          const { error } = await request.select("shop_id").single();
          if (error) throw error;
          stored = target;
        }
        await refresh();
        if (stored === latest.current) break;
      }
    } catch {
      // Roll back to what is really saved; the re-read below settles any doubt.
      latest.current = stored;
      if (mounted.current) setWanted(stored);
      toast.error(t("err.generic"));
      await refresh().catch(() => undefined);
    } finally {
      busy.current = false;
      if (mounted.current) setWanted(null);
    }
  };
  const style =
    "inline-grid min-h-11 shrink-0 place-items-center rounded-full border border-primary px-2.5 text-sm font-semibold text-primary aria-pressed:bg-primary-soft";
  // Both labels share one cell, so the button keeps the wider label's width in either state.
  const labels = (on: boolean) =>
    ([true, false] as const).map((state) => (
      <span
        key={String(state)}
        aria-hidden={state !== on || undefined}
        className={
          "col-start-1 row-start-1 inline-flex items-center justify-center gap-1 whitespace-nowrap" +
          (state !== on ? " invisible" : "")
        }
      >
        {state ? (
          <Check aria-hidden className="size-4 shrink-0" />
        ) : (
          <Plus aria-hidden className="size-4 shrink-0" />
        )}
        {t(state ? "feed.following" : "feed.follow")}
      </span>
    ));
  return user ? (
    <button className={style} aria-pressed={active} onClick={() => void toggle()}>
      {labels(active)}
    </button>
  ) : (
    <Link className={style} to="/auth" search={{ returnTo }}>
      {labels(false)}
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
  children: ReactNode;
}) {
  if (desktop)
    return (
      <ScrollRail restorationId={id} className="gap-3 pb-2">
        {children}
      </ScrollRail>
    );
  return (
    <div
      className="storefront-scroll flex snap-x snap-mandatory gap-1.5 overflow-x-auto overscroll-x-contain pb-1.5"
      data-scroll-restoration-id={id}
    >
      {children}
    </div>
  );
}

export function ShopFeedCard({
  shop,
  categoryIds,
  desktop,
  open,
  user,
  returnTo,
  stripId,
}: {
  shop: Shop;
  /** Marketplace category scope of the page (Categories); chips never leave it. */
  categoryIds?: readonly string[];
  desktop: boolean;
  open: Open;
  user: string | undefined;
  returnTo: string;
  stripId: string;
}) {
  const { t, lang } = useApp();
  const [chosen, setChosen] = useState<string | null>(null);
  // The shop's own categories that hold eligible products, not only the loaded tiles.
  const options = shopCategoryChips(shop.shop_categories, shop.products, SHOP_CARD_TILES);
  // If a new main-category scope removes the old chip, this card safely returns to its local All.
  const selected = options.some((category) => category.id === chosen) ? chosen : null;
  const own = useQuery(shopCardProductsQuery(shop.id, selected, categoryIds));
  // Matching tiles already on the card show at once; the shop's full list for the chip follows.
  const products = (selected && own.data) || productsForShopCategory(shop.products, selected);
  return (
    <article className="min-w-0 rounded-2xl border border-hairline bg-card px-2.5 shadow-marketplace md:px-5 md:py-1">
      {/* On a narrow card the two buttons drop under the name instead of squeezing it. */}
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 py-2.5">
        <Link
          to="/shops/$slug"
          params={{ slug: shop.slug }}
          className="flex min-w-0 flex-1 basis-32 items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
        >
          <MediaImg
            path={shop.logo_url}
            alt=""
            className="size-11 shrink-0 rounded-full object-contain shadow-soft md:size-14"
            fallback={<Store aria-hidden className="size-10 shrink-0 text-primary" />}
          />
          <h2 className="min-w-0 flex-1 wrap-anywhere text-base font-bold leading-snug text-heading md:text-xl">
            {shop.name}
          </h2>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          <Follow user={user} shop={shop} returnTo={returnTo} />
          <ChatWithShop
            shopId={shop.id}
            shopName={shop.name}
            returnPath={"/shops/" + shop.slug}
            iconOnly
            className="size-11 shrink-0 rounded-full border-primary text-primary hover:text-primary"
          />
        </div>
      </div>
      {shop.products.length > 0 && (
        <>
          {options.length > 0 && (
            <div
              role="group"
              aria-label={t("catalog.shop_categories")}
              className="storefront-scroll mb-1.5 flex min-w-0 max-w-full flex-nowrap gap-1.5 overflow-x-auto overscroll-x-contain"
            >
              <button
                type="button"
                aria-pressed={selected === null}
                onClick={() => setChosen(null)}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-xs font-semibold leading-relaxed focus-visible:outline-2 focus-visible:outline-ring md:min-h-10 md:text-sm",
                  selected === null
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-hairline bg-surface text-heading hover:border-primary",
                )}
              >
                {t("shop.all")}
              </button>
              {options.map((category) => {
                const on = selected === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setChosen(category.id)}
                    className={cn(
                      "inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-xs font-semibold leading-relaxed focus-visible:outline-2 focus-visible:outline-ring md:min-h-10 md:text-sm",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-hairline bg-surface text-heading hover:border-primary",
                    )}
                  >
                    {category.name}
                  </button>
                );
              })}
            </div>
          )}
          {selected && own.isError && (
            <p role="alert" className="pb-2 text-sm text-destructive">
              {t("err.generic")}
            </p>
          )}
          {selected && !products.length && own.isPending && (
            <p role="status" className="pb-2 text-sm text-muted-foreground">
              {t("common.loading")}
            </p>
          )}
          <ProductStrip desktop={desktop} id={stripId + (selected ? "-" + selected : "")}>
            {products.map((product) => (
              <div
                key={product.id}
                // Phones: three whole tiles fill the track (two 0.375rem gaps); more swipe in by snap.
                className="relative w-[calc((100%-0.75rem)/3)] min-w-0 shrink-0 snap-start rounded-xl bg-muted/40 md:w-[calc((100%-1.5rem)/3)]"
              >
                <button
                  className="block w-full rounded-xl pb-1 text-center text-[13px] font-bold text-price md:text-base"
                  aria-label={product.name + " · " + formatMMK(effectivePrice(product), lang)}
                  onClick={() => open(product)}
                >
                  <MediaImg
                    path={product.images[0]}
                    alt={product.name}
                    className="mb-1 aspect-[1.42] w-full rounded-xl object-cover md:aspect-[1.6]"
                  />
                  {formatMMK(effectivePrice(product), lang)}
                </button>
                <HeartButton productId={product.id} className="absolute right-0 top-0 size-9" />
              </div>
            ))}
          </ProductStrip>
        </>
      )}
      <Link
        className="flex min-h-11 items-center justify-between border-t border-hairline py-1.5 pl-1 font-bold text-heading md:text-lg"
        to="/shops/$slug"
        params={{ slug: shop.slug }}
      >
        {t("feed.visit")}
        <span className="grid size-7 place-items-center rounded-full bg-primary-soft">
          <ArrowRight className="size-5" />
        </span>
      </Link>
    </article>
  );
}
