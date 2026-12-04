import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Bike, ShoppingCart, Store } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { MediaImg } from "./bits";
import { HeartButton } from "@/lib/wishlist";
import { useApp } from "@/lib/app-state";
import { discountPercent, effectivePrice, formatMMK } from "@/lib/domain/rules";
import { townshipsQuery, type Product, type Shop } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function useTownshipName() {
  const { pick } = useApp();
  const { data } = useQuery(townshipsQuery);
  return (id: string | null | undefined) => {
    const tw = data?.find((x) => x.id === id);
    return tw ? pick(tw.name_my, tw.name_en) : "";
  };
}

export function useAddToCart() {
  const app = useApp();
  const [pending, setPending] = useState<Parameters<typeof app.addToCart>[0] | null>(null);
  const add = (p: Product, qty = 1) => {
    const line = {
      productId: p.id,
      shopId: p.shop_id,
      name: p.name,
      image: p.images[0] ?? null,
      unitPrice: effectivePrice(p),
      quantity: qty,
      stock: p.stock,
    };
    const r = app.addToCart(line);
    if (r === "ok") toast.success(app.t("product.added"));
    else if (r === "other_shop") setPending(line);
    else toast.error(app.t("product.out_of_stock"));
  };
  const dialog = (
    <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{app.t("cart.other_shop_title")}</AlertDialogTitle>
          <AlertDialogDescription>{app.t("cart.other_shop_body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{app.t("cart.keep")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (pending && app.addToCart(pending, { replace: true }) === "ok")
                toast.success(app.t("product.added"));
              setPending(null);
            }}
          >
            {app.t("cart.replace")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { add, dialog };
}

export function ProductCard({ p, onAdd }: { p: Product; onAdd: (p: Product) => void }) {
  const { t, lang } = useApp();
  const off = discountPercent(p);
  const out = p.stock <= 0;
  return (
    <div className="marketplace-product group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-marketplace transition-colors hover:border-primary/30">
      <Link
        to="/p/$id"
        params={{ id: p.id }}
        className="marketplace-product-image relative block aspect-square shrink-0 overflow-hidden bg-surface"
      >
        <MediaImg path={p.images[0]} alt={p.name} className="size-full bg-surface object-contain" />
        <HeartButton productId={p.id} className="absolute right-2 top-2" />
        <span
          className={`absolute left-2 top-2 inline-flex max-w-[calc(100%-3.5rem)] items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold leading-relaxed ${out ? "bg-muted text-muted-foreground" : "bg-primary-soft text-primary"}`}
        >
          <span
            aria-hidden
            className={`size-1.5 shrink-0 rounded-full ${out ? "bg-muted-foreground" : "bg-success"}`}
          />
          {out ? t("product.out_of_stock") : t("product.in_stock")}
        </span>
        {off > 0 && (
          <span className="absolute bottom-2 left-2 rounded-full bg-gold px-2 py-0.5 text-xs font-semibold text-gold-foreground">
            -{off}%
          </span>
        )}
      </Link>
      <div className="marketplace-product-details flex flex-1 flex-col gap-1.5 p-3">
        <Link
          to="/p/$id"
          params={{ id: p.id }}
          className="product-card-title line-clamp-2 break-words text-sm font-bold text-foreground md:text-base hover:text-primary"
        >
          {p.name}
        </Link>
        <Link
          to="/shops/$slug"
          params={{ slug: p.shops.slug }}
          className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground hover:underline"
        >
          <Store aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{p.shops.name}</span>
        </Link>
        <div className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
          <span className="marketplace-product-price text-lg font-bold tabular-nums text-price md:text-xl">
            {formatMMK(effectivePrice(p), lang)}
          </span>
          {off > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums line-through">
              {formatMMK(p.price, lang)}
            </span>
          )}
        </div>
        <Button
          size="sm"
          variant={out ? "secondary" : "default"}
          disabled={out}
          onClick={() => onAdd(p)}
          className="mt-1 h-auto min-h-11 whitespace-normal rounded-xl px-2 py-2 text-xs transition-colors sm:text-sm"
        >
          {!out && <ShoppingCart aria-hidden className="size-4 shrink-0" />}
          {out ? t("product.out_of_stock") : t("product.add_to_cart")}
        </Button>
      </div>
    </div>
  );
}

export function ShopCard({
  s,
  spotlight = false,
  variant = "default",
}: {
  s: Shop;
  spotlight?: boolean;
  variant?: "default" | "homepage";
}) {
  const { t } = useApp();
  const tw = useTownshipName();
  if (variant === "homepage")
    return (
      <Link
        to="/shops/$slug"
        params={{ slug: s.slug }}
        className="homepage-shop group flex w-60 shrink-0 snap-start items-center gap-3 rounded-2xl border border-hairline bg-surface p-3 text-left shadow-marketplace md:w-72 md:gap-3 md:p-4"
      >
        <div className="homepage-shop-image size-16 shrink-0 overflow-hidden rounded-xl border border-hairline bg-surface md:size-16">
          <MediaImg
            path={s.logo_url || s.cover_url}
            alt=""
            className="size-full bg-surface object-contain"
          />
        </div>
        <div className="homepage-shop-details flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="break-words text-sm font-bold leading-relaxed md:text-base group-hover:text-primary">
            {s.name}
          </h3>
          {s.township_id && (
            <p className="truncate text-xs text-muted-foreground">{tw(s.township_id)}</p>
          )}
          <div className="homepage-shop-services flex flex-wrap gap-x-2 gap-y-1 text-xs text-primary">
            {s.offers_delivery && (
              <span
                title={t("shop.delivery")}
                aria-label={t("shop.delivery")}
                className="inline-flex items-center gap-1"
              >
                <Bike className="size-4" />
              </span>
            )}
            {s.offers_pickup && (
              <span
                title={t("shop.pickup")}
                aria-label={t("shop.pickup")}
                className="inline-flex items-center gap-1"
              >
                <Store className="size-4" />
              </span>
            )}
          </div>
        </div>
      </Link>
    );
  return (
    <Link
      to="/shops/$slug"
      params={{ slug: s.slug }}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-lg border border-hairline bg-surface transition-colors hover:border-primary/30 ${spotlight ? "sm:flex-row" : ""}`}
    >
      <div
        className={`relative aspect-[2.5/1] bg-muted ${spotlight ? "sm:aspect-auto sm:w-1/3 sm:min-h-44 sm:shrink-0" : ""}`}
      >
        <div className="size-full overflow-hidden">
          <MediaImg path={s.cover_url} alt={s.name} className="size-full" />
        </div>
        <div
          className={`absolute -bottom-7 left-4 size-14 overflow-hidden rounded-full border-[3px] border-card bg-card ${spotlight ? "sm:bottom-3" : ""}`}
        >
          <MediaImg path={s.logo_url} alt="" className="size-full" />
        </div>
      </div>
      <div
        className={`flex min-w-0 flex-1 flex-col gap-1 px-3 pb-3 pt-8 ${spotlight ? "sm:py-4" : ""}`}
      >
        <h3 className="line-clamp-2 font-display text-base font-semibold group-hover:text-primary">
          {s.name}
        </h3>
        {s.township_id && <p className="text-xs text-muted-foreground">{tw(s.township_id)}</p>}
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
          {s.offers_delivery && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-primary">
              <Bike className="size-3" />
              {t("shop.delivery")}
            </span>
          )}
          {s.offers_pickup && (
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">
              <Store className="size-3" />
              {t("shop.pickup")}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
