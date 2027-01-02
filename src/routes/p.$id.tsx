import { ShopGlyph } from "@/components/site/shopping-icon";
import { productQuery, warm } from "@/lib/queries";
import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { discountPercent, effectivePrice, formatMMK } from "@/lib/domain/rules";
import { EmptyState, ErrorBox, MediaImg, StickyActionBar } from "@/components/site/bits";
import { QtyStepper } from "@/components/site/qty-stepper";
import { useAddToCart } from "@/components/site/cards";
import { ChatWithShop } from "@/components/site/chat";
import { HeartButton } from "@/lib/wishlist";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/p/$id")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl(`/p/${params.id}`) },
      { title: "Product · Bago Market" },
      { name: "description", content: "Product details, price and availability on Bago Market." },
      { property: "og:title", content: "Product · Bago Market" },
      {
        property: "og:description",
        content: "See price, stock and the shop selling this product.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl(`/p/${params.id}`) }],
  }),
  // `chat=1` is set only by the sign-in return for "Chat with shop".
  validateSearch: (search: Record<string, unknown>): { chat?: number } =>
    search["chat"] === 1 || search["chat"] === "1" ? { chat: 1 } : {},
  loader: ({ params, context }) =>
    warm([context.queryClient.prefetchQuery(productQuery(params.id))]),
  component: ProductPage,
});

import {useProductChoices} from "@/components/site/product-choices"
function ProductPage() {
  const { id } = Route.useParams();
  const { chat } = Route.useSearch();
  const navigate = Route.useNavigate();
  const chatOpened = useCallback(() => {
    void navigate({ to: "/p/$id", params: { id }, search: {}, replace: true });
  }, [navigate, id]);
  const { t, lang } = useApp();
  const { add } = useAddToCart();
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const q = useQuery(productQuery(id));
  const {view,valid,controls}=useProductChoices(q.data??undefined)
  if (q.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (q.isError) return <ErrorBox onRetry={() => q.refetch()} />;
  const p = q.data;
  if (!p||!view)
    return (
      <div className="py-10">
        <EmptyState text={t("product.not_found")} />
      </div>
    );
  const off = discountPercent(view);
  const out = view.stock <= 0;
 const units=Math.min(qty,Math.max(1,view.stock));
  const card = "rounded-2xl border border-hairline bg-card";
  const addLabel = out ? t("product.out_of_stock") : !valid?t("choice.select"):t("product.add_to_cart");

  return (
    <div className="product-detail mx-auto max-w-6xl pt-3 desk:pt-4">
      <nav
        aria-label={t("product.breadcrumb")}
        className="mb-3 hidden min-w-0 items-center gap-1.5 text-xs leading-relaxed text-muted-foreground desk:flex"
      >
        <Link to="/" className="shrink-0 hover:text-primary">
          {t("nav.home")}
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="min-w-0 truncate font-semibold text-foreground">
          {p.name}
        </span>
      </nav>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-5 desk:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] desk:gap-6">
        <div className="min-w-0 space-y-2 md:sticky md:top-[calc(var(--shell-header-height)+1rem)]">
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-hairline bg-surface p-2">
            {/* A cached image can finish before hydration. Keep the phone photo visible even then. */}
            <MediaImg
              path={view.images[img]??view.images[0]}
              alt={p.name}
              className="size-full bg-surface object-contain max-md:opacity-100"
              eager
            />
            {off > 0 && (
              <span className="absolute left-3 top-3 rounded-full bg-gold px-2.5 py-0.5 text-xs font-bold leading-relaxed text-gold-foreground">
                -{off}%
              </span>
            )}
            <HeartButton plain productId={p.id} className="absolute right-1.5 top-1.5 size-11" />
          </div>
          {view.images.length > 1 && (
            <div className="storefront-scroll flex gap-2 overflow-x-auto pb-1">
              {view.images.map((im, i) => (
                <Button
                  variant="outline"
                  key={im}
                  aria-label={`${p.name} ${i + 1}`}
                  aria-pressed={i === img}
                  onClick={() => setImg(i)}
                  className={cn(
                    "size-14 shrink-0 overflow-hidden rounded-xl border-2 p-1",
                    i === img ? "border-primary" : "border-transparent",
                  )}
                >
                  <MediaImg path={im} alt="" className="size-full object-contain" />
                </Button>
              ))}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2.5 desk:gap-3">
          <h1 className="min-w-0 break-words text-lg font-bold leading-relaxed text-heading desk:order-2 desk:text-2xl">
            {p.name}
          </h1>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 desk:order-3">
            <span className="text-xl font-bold tabular-nums text-price desk:text-2xl">
              {formatMMK(effectivePrice(view), lang)}
            </span>
            {off > 0 && (
              <span className="text-sm tabular-nums text-muted-foreground line-through">
                {formatMMK(p.price, lang)}
              </span>
            )}
          </div>
          <p
            className={cn(
              "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold leading-relaxed desk:order-1",
              out ? "bg-muted text-muted-foreground" : "bg-primary-soft text-primary",
            )}
          >
            <span
              aria-hidden
              className={cn("size-1.5 rounded-full", out ? "bg-muted-foreground" : "bg-success")}
            />
            {out ? t("product.out_of_stock") : t("product.in_stock")}{p.has_choices&&valid?" · "+view.stock:""}
          </p>
          {controls&&<div className="desk:order-4" onClick={()=>{setImg(0);setQty(1)}}>{controls}</div>}
          <Link
            to="/shops/$slug"
            params={{ slug: p.shops.slug }}
            className={cn(card, "flex min-h-14 items-center gap-3 px-3 py-2 hover:border-primary/40 desk:order-5")}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
              <ShopGlyph aria-hidden className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs leading-relaxed text-muted-foreground">
                {t("product.sold_by")}
              </span>
              <span className="block truncate text-sm font-bold text-heading" title={p.shops.name}>
                {p.shops.name}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-primary">
              {t("product.visit_shop")}
              <ChevronRight aria-hidden className="size-4" />
            </span>
          </Link>
          {/* Quantity on its own on phones and tablets; with Chat and Add to Cart on desktop. */}
          <div
            className={cn(
              card,
              "min-h-14 flex-wrap items-center gap-3 px-3 py-2 desk:order-6",
              out ? "hidden desk:flex" : "flex",
            )}
          >
            {!out && (
              <>
                <span id="product-quantity" className="text-sm font-medium">
                  {t("product.quantity")}
                </span>
                <span role="group" aria-labelledby="product-quantity" className="ml-auto desk:ml-0">
                  <QtyStepper value={units} max={view.stock} onChange={setQty} />
                </span>
              </>
            )}
            <span className="ml-auto hidden items-center gap-2 desk:flex">
              <ChatWithShop
                shopId={p.shops.id}
                shopName={p.shops.name}
                product={{ id: p.id, name: p.name }}
                autoOpen={chat === 1}
                onAutoOpened={chatOpened}
                className="h-10 rounded-full px-4 text-sm"
              />
              <Button
                className="h-10 rounded-full px-5 text-sm font-bold"
                disabled={out||!valid}
                onClick={() => add(view, units)}
              >
                {addLabel}
              </Button>
            </span>
          </div>
          {p.description && (
            <section className="border-t border-hairline pt-2.5 desk:order-4 desk:rounded-2xl desk:border desk:bg-card desk:px-4 desk:py-3">
              <h2 className="mb-1 text-sm font-bold text-heading desk:text-base">
                {t("product.details")}
              </h2>
              <p className="max-w-prose whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">
                {p.description}
              </p>
            </section>
          )}
        </div>
      </div>
      <StickyActionBar>
        <span className="min-w-0 flex-1 wrap-anywhere text-base font-bold tabular-nums text-price sm:text-lg">
          {formatMMK(effectivePrice(view) * (out ? 1 : units), lang)}
        </span>
        <ChatWithShop
          iconOnly
          shopId={p.shops.id}
          shopName={p.shops.name}
          product={{ id: p.id, name: p.name }}
          className="size-11 shrink-0 text-primary"
        />
        <Button
          className="h-11 min-w-0 max-w-[50%] shrink rounded-full px-3 text-sm font-bold"
          disabled={out||!valid}
          onClick={() => add(view, units)}
        >
          <span className="truncate">{addLabel}</span>
        </Button>
      </StickyActionBar>
    </div>
  );
}
