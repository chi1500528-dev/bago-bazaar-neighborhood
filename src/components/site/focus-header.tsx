import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { Link, useCanGoBack, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { cartCounts } from "@/lib/domain/rules";
import { productQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Logo } from "./bits";
import { ShoppingIcon } from "./shopping-icon";

/** Screens with one job get a compact title bar instead of the shopping header. */
export type FocusKind = "cart" | "checkout" | "address" | "product" | "shop" | "order";

export function focusKindFor(path: string, search: Record<string, unknown>): FocusKind | undefined {
  if (path === "/cart") return "cart";
  if (path === "/checkout") return "checkout";
  if (path === "/addresses" && typeof search["edit"] === "string") return "address";
  if (path.startsWith("/shops/")) return "shop";
  if (/^\/orders\/[^/]+$/.test(path)) return "order";
  if (path.startsWith("/p/")) return "product";
  return undefined;
}

const textLink =
  "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-semibold text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";
const title = "min-w-0 truncate text-base font-bold leading-relaxed text-heading desk:text-lg";

function ClearCart() {
  const { t, cart, clearCart } = useApp();
  const [open, setOpen] = useState(false);
  if (!cart.length) return null;
  return (
    <>
      <button type="button" className={textLink} onClick={() => setOpen(true)}>
        {t("cart.clear_all")}
      </button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("cart.clear_confirm")}</AlertDialogTitle>
            <AlertDialogDescription>{t("cart.clear_hint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                clearCart();
                setOpen(false);
              }}
            >
              {t("cart.clear_all")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Back to the list the visitor came from; a direct product link falls back to its shop. */
function ProductBack({ path }: { path: string }) {
  const { t } = useApp();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const product = useQuery({ ...productQuery(path.slice(3)), enabled: false });
  return (
    <button
      type="button"
      className={cn(textLink, "-ml-2")}
      onClick={() => {
        const slug = product.data?.shops.slug;
        if (canGoBack) router.history.back();
        else if (slug) void router.navigate({ to: "/shops/$slug", params: { slug }, search: {} });
        else void router.navigate({ to: "/" });
      }}
    >
      <ArrowLeft aria-hidden className="size-5" />
      {t("common.back")}
    </button>
  );
}

function CartCount() {
  const { t, cart } = useApp();
  const n = cartCounts(cart).lines;
  return (
    <Link
      to="/cart"
      aria-label={t("nav.cart") + (n ? " · " + n : "")}
      className="market-icon relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ShoppingIcon name="cart" />
      {n > 0 && (
        <span className="absolute right-0 top-0.5 grid min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold leading-4 tabular-nums text-gold-foreground">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </Link>
  );
}

export function FocusHeader({ kind }: { kind: FocusKind }) {
  const { t, cart } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const orderNumber = useQuery({ queryKey: ["focus-order-number", path], enabled: kind === "order", queryFn: async () => { const { data } = await supabase.from("orders").select("order_no").eq("id", path.split("/")[2] ?? "").maybeSingle(); return data?.order_no; } });
  const editing = useRouterState({
    select: (s) => String((s.location.search as Record<string, unknown>)["edit"] ?? ""),
  });
  const back = (to: "/cart" | "/addresses", label: string) => (
    <Link to={to} className={cn(textLink, "-ml-2 desk:ml-0")}>
      <ArrowLeft aria-hidden className="size-5" />
      {label}
    </Link>
  );
  return (
    <header
      className={cn(
        "site-header sticky top-0 z-40 border-b border-border/70 bg-surface print:hidden",
        // A product keeps the Marketplace header on laptop and desktop.
        (kind === "product" || kind === "shop" || kind === "order") && "desk:hidden",
      )}
      style={{ paddingTop: "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))" }}
    >
      <div className="container-page flex h-16 min-w-0 items-center gap-2 desk:gap-4">
        {kind !== "product" && kind !== "shop" && kind !== "order" && kind !== "address" && (
          <div className="hidden shrink-0 desk:block">
            <Logo />
          </div>
        )}
        {kind === "cart" && (
          <>
            <h1 className={cn(title, "flex-1")}>
              {t("cart.title")}
              {cart.length > 0 && (
                <span className="ml-1.5 tabular-nums text-primary">({cartCounts(cart).lines})</span>
              )}
            </h1>
            <Link to="/" className={cn(textLink, "hidden desk:inline-flex")}>
              {t("shopping.continue")}
            </Link>
            <ClearCart />
          </>
        )}
        {kind === "checkout" && (
          <>
            {back("/cart", t("checkout.back_cart"))}
            <h1 className={cn(title, "ml-auto")}>{t("checkout.title")}</h1>
          </>
        )}
        {kind === "address" && (
          <>
            {back("/addresses", t("addr.back_list"))}
            <h1 className={cn(title, "ml-auto")}>
              {t(editing === "new" ? "addr.add_title" : "addr.edit_title")}
            </h1>
          </>
        )}
        {kind === "shop" && <><ShopBack /><span className="ml-auto" /><CartCount /></>}
        {kind === "order" && <><ShopBack order /><h1 className={cn(title, "ml-auto")}>{orderNumber.data !== undefined ? t("orders.number", { n: orderNumber.data }) : t("orders.title")}</h1></>}
        {kind === "product" && (
          <>
            <ProductBack path={path} />
            <span className="ml-auto" />
            <CartCount />
          </>
        )}
      </div>
    </header>
  );
}

function ShopBack({ order = false }: { order?: boolean }) {
  const { t } = useApp(); const router = useRouter(); const canGoBack = useCanGoBack();
  return <button type="button" aria-label={t("common.back")} className={textLink} onClick={() => { if (canGoBack) router.history.back(); else if (order) void router.navigate({ to: "/orders", search: {} }); else void router.navigate({ to: "/", search: { tab: "shops" } }); }}><ArrowLeft className="size-5" aria-hidden />{t(order ? "orders.title" : "shop.back_shops")}</button>;
}
