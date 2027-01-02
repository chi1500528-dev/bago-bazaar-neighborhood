import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Trash2 } from "lucide-react";
import { useCartShop } from "@/lib/queries";
import { useApp } from "@/lib/app-state";
import { cartCounts, cartTotals, formatMMK, type CartLine } from "@/lib/domain/rules";
import { EmptyState, MediaImg } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { QtyStepper } from "@/components/site/qty-stepper";
import { ShoppingIcon } from "@/components/site/shopping-icon";

import {baseId} from "@/lib/domain/product-choices";
export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Cart · Bago Market" },
      { name: "description", content: "Review the items in your Bago Market cart." },
      { property: "og:title", content: "Cart · Bago Market" },
      { property: "og:description", content: "Your shopping cart on Bago Market." },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { t, lang, cart } = useApp();
  if (cart.length === 0)
    return (
      <div className="py-10">
        <EmptyState
          text={t("cart.empty")}
          action={
            <Button asChild>
              <Link to="/categories">{t("hero.shop")}</Link>
            </Button>
          }
        />
      </div>
    );
  const groups = new Map<string, CartLine[]>();
  for (const line of cart) {
    const lines = groups.get(line.shopId) ?? [];
    lines.push(line);
    groups.set(line.shopId, lines);
  }
  const counts = cartCounts(cart);
  const row = "flex items-baseline justify-between gap-3 text-sm";
  return (
    <div className="mx-auto max-w-5xl space-y-3 pt-3 desk:pt-5">
      <p className="text-xs leading-relaxed text-muted-foreground desk:text-sm">
        {t("cart.one_shop_hint")}
      </p>
      <div className="grid items-start gap-3 desk:grid-cols-[minmax(0,1fr)_19rem] desk:gap-5">
        <div className="min-w-0 space-y-3">
          {Array.from(groups, ([shopId, lines]) => (
            <ShopCart key={shopId} shopId={shopId} cart={lines} />
          ))}
        </div>
        {/* Information only: every shop is checked out with its own button. */}
        <aside
          aria-label={t("cart.summary")}
          className="hidden space-y-2 rounded-2xl border border-hairline bg-card p-4 desk:sticky desk:top-[calc(var(--shell-header-height)+1rem)] desk:block"
        >
          <h2 className="text-base font-bold text-heading">{t("cart.summary")}</h2>
          <p className={row}>
            <span className="text-muted-foreground">{t("cart.shop_count")}</span>
            <span className="tabular-nums">{t("cart.n_shops", { n: counts.shops })}</span>
          </p>
          <p className={row}>
            <span className="text-muted-foreground">{t("cart.unit_count")}</span>
            <span className="tabular-nums">{t("cart.n_units", { n: counts.units })}</span>
          </p>
          <p className={row + " border-t border-hairline pt-2 font-bold"}>
            <span>{t("cart.value")}</span>
            <span className="text-lg tabular-nums text-price">
              {formatMMK(cartTotals(cart).subtotal, lang)}
            </span>
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("cart.per_shop_note")}
          </p>
        </aside>
      </div>
    </div>
  );
}

function ShopCart({ shopId, cart }: { shopId: string; cart: CartLine[] }) {
  const { t, lang, setQty, removeLine } = useApp();
  const shop = useCartShop(shopId);
  const totals = cartTotals(cart);
  const units = cartCounts(cart).units;
  return (
    <section
      aria-label={shop.data?.name}
      className="overflow-hidden rounded-2xl border border-hairline bg-card"
    >
      <div className="flex min-h-12 min-w-0 items-center gap-2 border-b border-hairline px-3 desk:px-4">
        <span className="shrink-0 text-primary [&_svg]:size-[18px]">
          <ShoppingIcon name="shop" />
        </span>
        {shop.isLoading && <p className="text-sm">{t("common.loading")}</p>}
        {shop.isSuccess && !shop.data && (
          <p role="alert" className="text-sm">
            {t("checkout.shop_unavailable")}
          </p>
        )}
        {shop.isError && (
          <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
            <span className="text-destructive">{t("common.error")}</span>
            <Button variant="outline" size="sm" onClick={() => void shop.refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        )}
        {shop.data && (
          <>
            <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-heading desk:text-base">
              {shop.data.name}
            </h2>
            <Link
              to="/shops/$slug"
              params={{ slug: shop.data.slug }}
              className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-xs font-semibold text-primary hover:underline"
            >
              {t("product.visit_shop")}
              <ChevronRight aria-hidden className="size-3.5" />
            </Link>
          </>
        )}
      </div>
      <ul className="divide-y divide-hairline">
        {cart.map((l) => (
          <li
            key={l.productId}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 desk:px-4"
          >
            <Link
              to="/p/$id"
              params={{ id: baseId(l.productId) }}
              tabIndex={-1}
              aria-hidden
              className="row-span-2 desk:row-span-1"
            >
              <MediaImg
                path={l.image}
                alt=""
                className="size-14 shrink-0 rounded-xl border border-hairline bg-surface object-contain desk:size-16"
              />
            </Link>
            <div className="col-span-2 min-w-0 desk:col-span-1">
              <Link
                to="/p/$id"
                params={{ id: baseId(l.productId) }}
                title={l.name}
                className="block truncate text-sm font-medium hover:text-primary"
              >
                {l.name}
              </Link>
              <p className="hidden text-base font-bold tabular-nums text-price desk:block">
                {formatMMK(l.unitPrice, lang)}
              </p>
            </div>
            <p className="min-w-0 wrap-anywhere text-base font-bold tabular-nums text-price desk:hidden">
              {formatMMK(l.unitPrice, lang)}
            </p>
            <div className="flex items-center gap-1">
              <QtyStepper
                value={l.quantity}
                max={l.stock}
                onChange={(next) => setQty(l.productId, next)}
              />
              <button
                type="button"
                onClick={() => removeLine(l.productId)}
                aria-label={t("cart.remove") + " · " + l.name}
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex min-w-0 items-center justify-between gap-3 border-t border-hairline bg-primary-soft/50 px-3 py-2.5 desk:px-4">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t("cart.shop_subtotal")}</p>
          <p className="truncate text-base font-bold tabular-nums text-heading">
            {formatMMK(totals.subtotal, lang)}
          </p>
        </div>
        {shop.data && (
          <Button asChild className="min-h-11 shrink-0 rounded-full px-4 text-sm font-bold">
            <Link
              to="/checkout"
              search={{ shop: shopId }}
              aria-label={t("cart.checkout") + " · " + shop.data.name}
            >
              {t("cart.checkout_n", { n: units })}
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
