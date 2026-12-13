import { Link } from "@tanstack/react-router";
import { useState, type MouseEvent } from "react";
import { toast } from "sonner";
import { ShoppingCart, Store } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { MediaImg } from "./bits";
import { HeartButton } from "@/lib/wishlist";
import { useApp } from "@/lib/app-state";
import { cn } from "@/lib/utils";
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

export function ProductCard({
  p,
  onAdd,
  hideShop = false,
  onOpen,
}: {
  p: Product;
  onAdd: (p: Product) => void;
  /** Opt-in: a plain tap opens the page's Quick View; the link itself still points at the product page. */
  onOpen?: (p: Product) => void;
  /** Inside one shop's own grid the shop name is repeated on every card. */
  hideShop?: boolean;
}) {
  const { t, lang } = useApp();
  const off = discountPercent(p);
  const out = p.stock <= 0;
  const open = onOpen
    ? (e: MouseEvent) => {
        // New-tab and modified clicks keep the normal link behaviour.
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey
        )
          return;
        e.preventDefault();
        onOpen(p);
      }
    : undefined;
  return (
    <div className="marketplace-product group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-marketplace transition-colors hover:border-primary/30">
      <Link
        to="/p/$id"
        params={{ id: p.id }}
        {...(open ? { onClick: open } : {})}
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
          {...(open ? { onClick: open } : {})}
          className={cn(
            "product-card-title text-sm font-bold text-foreground md:text-base hover:text-primary",
            hideShop ? "wrap-anywhere" : "line-clamp-2 break-words",
          )}
        >
          {p.name}
        </Link>
        {!hideShop && (
          <Link
            to="/shops/$slug"
            params={{ slug: p.shops.slug }}
            className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground hover:underline"
          >
            <Store aria-hidden className="size-3 shrink-0" />
            <span className="truncate">{p.shops.name}</span>
          </Link>
        )}
        <div className="marketplace-product-prices mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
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
  variant = "default",
}: {
  s: Shop;
  variant?: "default" | "homepage";
}) {
  const homepage = variant === "homepage";
  return (
    <Link
      to="/shops/$slug"
      params={{ slug: s.slug }}
      className={
        homepage
          ? "homepage-shop group flex w-60 shrink-0 snap-start items-center gap-3 rounded-2xl border border-hairline bg-surface p-3 text-left shadow-marketplace md:w-72 md:gap-3 md:p-4"
          : "group flex h-full min-w-0 items-center gap-3 rounded-2xl border border-hairline bg-surface p-3 text-left shadow-marketplace transition-colors hover:border-primary/30 md:p-4"
      }
    >
      <div
        className={`${homepage ? "homepage-shop-image " : ""}size-16 shrink-0 overflow-hidden rounded-xl border border-hairline bg-surface`}
      >
        <MediaImg
          path={s.logo_url || s.cover_url}
          alt=""
          className="size-full bg-surface object-contain"
        />
      </div>
      <div
        className={`${homepage ? "homepage-shop-details " : ""}flex min-w-0 flex-1 flex-col gap-1`}
      >
        <h3 className="break-words text-sm font-bold leading-relaxed md:text-base group-hover:text-primary">
          {s.name}
        </h3>
      </div>
    </Link>
  );
}
