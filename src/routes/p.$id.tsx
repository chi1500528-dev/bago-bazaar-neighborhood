import { categoriesQuery, productQuery, warm } from "@/lib/queries";
import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { ChevronRight, Minus, Plus, Store, ShoppingCart } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { discountPercent, effectivePrice, formatMMK } from "@/lib/domain/rules";
import {
  HistoryBackArrow,
  EmptyState,
  ErrorBox,
  MediaImg,
  StickyActionBar,
} from "@/components/site/bits";
import { CartLink } from "@/components/site/shell";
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

function ProductPage() {
  const { id } = Route.useParams();
  const { chat } = Route.useSearch();
  const navigate = Route.useNavigate();
  const chatOpened = useCallback(() => {
    void navigate({ to: "/p/$id", params: { id }, search: {}, replace: true });
  }, [navigate, id]);
  const { t, lang, pick } = useApp();
  const { add, dialog } = useAddToCart();
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const q = useQuery(productQuery(id));
  const categories = useQuery(categoriesQuery);
  if (q.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (q.isError) return <ErrorBox onRetry={() => q.refetch()} />;
  const p = q.data;
  if (!p)
    return (
      <div className="py-10">
        <EmptyState text={t("product.not_found")} />
      </div>
    );
  const category = categories.data?.find((category) => category.id === p.category_id);
  const off = discountPercent(p);
  const out = p.stock <= 0;
  const returnToShop = () =>
    void navigate({ to: "/shops/$slug", params: { slug: p.shops.slug }, search: {} });

  return (
    <div className="product-detail grid grid-cols-[minmax(0,1fr)] items-start gap-3 pb-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8 md:pt-5">
      {dialog}
      <div className="sticky-controls flex items-center justify-between gap-2 md:hidden">
        <HistoryBackArrow to="/" fallback={returnToShop} showLabel />
        {category && (
          <Link
            to="/categories"
            search={{ category: category.slug }}
            className="flex min-h-11 min-w-0 items-center break-words text-sm text-muted-foreground"
          >
            {pick(category.name_my, category.name_en)}
          </Link>
        )}
        <CartLink />
      </div>
      <div className="min-w-0 space-y-3 md:sticky md:top-[calc(var(--shell-header-height)+1rem)]">
        <div className="relative h-[clamp(12rem,28svh,18rem)] w-full max-w-full overflow-hidden rounded-2xl border border-hairline bg-surface p-2 md:aspect-square md:h-auto">
          {/* A cached image can finish before hydration. Keep the phone photo visible even then. */}
          <MediaImg
            path={p.images[img]}
            alt={p.name}
            className="size-full bg-surface object-contain max-md:opacity-100"
            eager
          />
          <HeartButton productId={p.id} className="absolute right-3 top-3 size-11" />
        </div>
        {p.images.length > 1 && (
          <div className="storefront-scroll flex gap-2 overflow-x-auto pb-1">
            {p.images.map((im, i) => (
              <Button
                variant="outline"
                key={im}
                aria-label={`${p.name} ${i + 1}`}
                aria-pressed={i === img}
                onClick={() => setImg(i)}
                className={cn(
                  "size-16 shrink-0 overflow-hidden rounded-xl border-2 p-1",
                  i === img ? "border-primary" : "border-transparent",
                )}
              >
                <MediaImg path={im} alt="" className="size-full object-contain" />
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="min-w-0 space-y-3 md:space-y-4">
        <nav
          aria-label={t("product.breadcrumb")}
          className="hidden min-w-0 flex-wrap items-center gap-1.5 text-xs leading-relaxed text-muted-foreground md:flex"
        >
          <Link to="/" className="inline-flex min-h-11 items-center hover:text-primary">
            {t("nav.home")}
          </Link>
          <ChevronRight aria-hidden className="size-3 shrink-0" />
          {category && (
            <>
              <Link
                to="/categories"
                search={{ category: category.slug }}
                className="inline-flex min-h-11 items-center hover:text-primary"
              >
                {pick(category.name_my, category.name_en)}
              </Link>
              <ChevronRight aria-hidden className="size-3 shrink-0" />
            </>
          )}
          <span aria-current="page" className="min-w-0 break-words">
            {p.name}
          </span>
        </nav>
        <div className="flex min-w-0 items-start gap-1">
          <div className="hidden md:contents">
            <HistoryBackArrow to="/" fallback={returnToShop} />
          </div>
          <h1 className="min-w-0 break-words text-xl font-bold leading-relaxed text-heading md:text-3xl">
            {p.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="text-2xl font-bold tabular-nums text-price md:text-3xl">
            {formatMMK(effectivePrice(p), lang)}
          </span>
          {off > 0 && (
            <>
              <span className="text-muted-foreground tabular-nums line-through">
                {formatMMK(p.price, lang)}
              </span>
              <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-semibold text-gold-foreground">
                -{off}%
              </span>
            </>
          )}
        </div>
        <p
          className={cn(
            "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
            out ? "bg-muted text-muted-foreground" : "bg-primary-soft text-primary",
          )}
        >
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", out ? "bg-muted-foreground" : "bg-success")}
          />
          {out ? t("product.out_of_stock") : t("product.in_stock")}
        </p>
        <Link
          to="/shops/$slug"
          params={{ slug: p.shops.slug }}
          className="surface flex min-h-14 items-center gap-3 p-3 hover:border-primary/40"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sage text-primary">
            <Store className="size-5" />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <span className="block text-xs text-muted-foreground">{t("product.sold_by")}</span>
            <span className="block break-words font-medium">{p.shops.name}</span>
          </div>
          <span className="inline-flex max-w-[35%] shrink-0 items-center gap-1 text-xs font-medium leading-relaxed text-primary">
            {t("product.visit_shop")}
            <ChevronRight className="size-4" />
          </span>
        </Link>
        {!out && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">{t("product.quantity")}</span>
            <div className="flex items-center rounded-xl border bg-surface">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setQty((x) => Math.max(1, x - 1))}
                aria-label={t("pos.decrease")}
              >
                <Minus className="size-4" />
              </Button>
              <span className="w-10 text-center font-medium tabular-nums">{qty}</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setQty((x) => Math.min(p.stock, x + 1))}
                aria-label={t("pos.increase")}
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </div>
        )}
        <Button
          size="lg"
          className="hidden min-h-12 w-full md:inline-flex"
          disabled={out}
          onClick={() => add(p, qty)}
        >
          <ShoppingCart aria-hidden className="size-5" />
          {out ? t("product.out_of_stock") : t("product.add_to_cart")}
        </Button>
        <ChatWithShop
          shopId={p.shops.id}
          shopName={p.shops.name}
          product={{ id: p.id, name: p.name }}
          autoOpen={chat === 1}
          onAutoOpened={chatOpened}
          className="hidden min-h-12 w-full rounded-xl md:inline-flex"
        />
        {p.description && (
          <section className="border-t pt-4">
            <h2 className="mb-3 text-lg font-bold text-heading md:text-2xl">
              {t("product.details")}
            </h2>
            <p className="max-w-prose whitespace-pre-line break-words text-sm leading-relaxed">
              {p.description}
            </p>
          </section>
        )}
      </div>
      <StickyActionBar>
        <ChatWithShop
          iconOnly
          shopId={p.shops.id}
          shopName={p.shops.name}
          product={{ id: p.id, name: p.name }}
          className="size-11 shrink-0 text-primary"
        />
        <span className="min-w-0 flex-1 wrap-anywhere text-base font-bold tabular-nums text-price sm:text-lg">
          {formatMMK(effectivePrice(p) * (out ? 1 : qty), lang)}
        </span>
        <Button
          size="lg"
          className="h-auto min-h-12 min-w-0 max-w-[55%] shrink whitespace-normal break-words px-4 text-sm leading-relaxed"
          disabled={out}
          onClick={() => add(p, qty)}
        >
          {out ? t("product.out_of_stock") : t("product.add_to_cart")}
        </Button>
      </StickyActionBar>
    </div>
  );
}
