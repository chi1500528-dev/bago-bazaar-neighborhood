import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ShoppingIcon } from "./shopping-icon";
import { useQuery } from "@tanstack/react-query";
import { MediaImg } from "./bits";
import { HeartButton } from "@/lib/wishlist";
import { useApp } from "@/lib/app-state";
import { discountPercent, effectivePrice, formatMMK } from "@/lib/domain/rules";
import { townshipsQuery, type Product, type Shop } from "@/lib/queries";
import { Button } from "@/components/ui/button";

export function useTownshipName() {
  const { pick } = useApp();
  const { data } = useQuery(townshipsQuery);
  return (id: string | null | undefined) => {
    const tw = data?.find((x) => x.id === id);
    return tw ? pick(tw.name_my, tw.name_en) : "";
  };
}

export function useAddToCart() {
  const app = useApp();const navigate=useNavigate();
  const add = (p: Product, qty = 1) => {
    if(p.has_choices){void navigate({to:"/p/$id",params:{id:p.id},search:{}});return}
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
    else toast.error(app.t("product.out_of_stock"));
  };
  return { add };
}

export function ProductCard({
  p,
  onAdd,
  hideShop = false,
}: {
  p: Product;
  onAdd: (p: Product) => void;
  /** Inside one shop's own grid the shop name is repeated on every card. */
  hideShop?: boolean;
}) {
  const { t, lang } = useApp();
  const off = discountPercent(p);
  const out = p.stock <= 0;
  const price = formatMMK(effectivePrice(p), lang);
  return (
    <article
      aria-label={hideShop ? p.name : `${p.name} · ${p.shops.name}`}
      className="product-card @container relative isolate flex h-full min-w-0 flex-col rounded-2xl border border-hairline bg-card p-1.5 transition-colors hover:border-primary/30 sm:p-2"
    >
      {!hideShop && (
        <Link
          to="/shops/$slug"
          params={{ slug: p.shops.slug }}
          title={p.shops.name}
          className="relative z-10 mb-1 flex min-w-0 items-center gap-1.5 rounded-lg bg-sage px-1 py-1 text-[13px] font-medium leading-relaxed text-heading"
        >
          <MediaImg
            path={p.shops.logo_url ?? undefined}
            alt=""
            className="size-6 shrink-0 rounded-full object-contain"
            fallback={<ShoppingIcon name="shop" />}
          />
          <span className="truncate">{p.shops.name}</span>
        </Link>
      )}
      <div className="relative block aspect-square shrink-0 overflow-hidden rounded-xl bg-surface">
        <MediaImg path={p.images[0]} alt="" className="size-full bg-surface object-contain" />
        <HeartButton plain productId={p.id} className="absolute z-10 right-0.5 top-0.5" />
        {(out || off > 0) && (
          <span className="absolute left-1.5 top-1.5 flex max-w-[calc(100%-3rem)] flex-col items-start gap-1">
            {out && (
              <span
                title={t("product.out_of_stock")}
                className="max-w-full rounded-full border border-hairline bg-card px-1.5 py-0.5 text-center text-xs font-semibold leading-6 text-muted-foreground"
              >
                {t("product.sold_out")}
              </span>
            )}
            {off > 0 && (
              <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-bold leading-relaxed text-gold-foreground">
                -{off}%
              </span>
            )}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-0.5 pt-1.5">
        <Link
          to="/p/$id"
          params={{ id: p.id }}
          title={p.name}
          className="block truncate text-sm sm:text-[15px] after:absolute after:inset-0 leading-relaxed text-foreground hover:text-primary"
        >
          {p.name}
        </Link>
        <p className="mb-2 mt-1.5 flex min-w-0 flex-col items-baseline gap-x-1.5 leading-relaxed wrap-anywhere @[12rem]:flex-row @[12rem]:flex-wrap">
          <span className="min-w-0 text-base font-bold tabular-nums text-price sm:text-lg">
            {price}
          </span>
          {off > 0 && (
            <span className="min-w-0 text-xs tabular-nums text-muted-foreground line-through">
              {formatMMK(p.price, lang)}
            </span>
          )}
        </p>
        <Button
          size="sm"
          variant={out ? "secondary" : "default"}
          disabled={out}
          onClick={() => onAdd(p)}
          aria-label={`${out ? t("product.out_of_stock") : t("product.add_to_cart")}: ${p.name}`}
          className="relative z-10 mt-auto h-auto min-h-11 w-full rounded-full px-1 py-1 text-xs font-bold after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
        >
          <span className="whitespace-normal leading-relaxed">
            {out ? t("product.out_of_stock") : t("product.add_to_cart")}
          </span>
        </Button>
      </div>
    </article>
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
