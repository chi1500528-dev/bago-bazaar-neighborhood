import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronRight, Minus, Plus, ShoppingCart } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { discountPercent, effectivePrice, formatMMK } from "@/lib/domain/rules";
import { productQuery, type Product } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorBox, MediaImg } from "./bits";
import { useAddToCart } from "./cards";

/**
 * Product details opened over a public shop page: a bottom sheet on phones, a centred dialog
 * from `md`. The page owns open/close (it lives in the address so phone Back closes it first).
 */
export function ProductQuickView({
  id,
  shopId,
  home = false,
  preview,
  onClose,
}: {
  id: string | undefined;
  shopId: string;
  home?: boolean;
  /** The card that was tapped, shown at once while the current product is re-read. */
  preview?: Product | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      {id && (
        <DialogContent
          onCloseAutoFocus={home ? (e) => e.preventDefault() : undefined}
          aria-describedby={undefined}
          className="bottom-0 left-0 top-auto flex max-h-[88dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-b-none p-0 max-md:data-[state=closed]:zoom-out-100 max-md:data-[state=closed]:slide-out-to-bottom max-md:data-[state=open]:zoom-in-100 max-md:data-[state=open]:slide-in-from-bottom md:bottom-auto md:left-[50%] md:top-[50%] md:max-h-[85dvh] md:w-[calc(100%-2rem)] md:max-w-3xl md:translate-x-[-50%] md:translate-y-[-50%] md:rounded-2xl"
        >
          <QuickViewBody
            home={home}
            key={id}
            id={id}
            shopId={shopId}
            preview={preview?.id === id ? preview : null}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

function QuickViewBody({
  id,
  shopId,
  home = false,
  preview,
}: {
  id: string;
  shopId: string;
  home?: boolean;
  preview: Product | null;
}) {
  const { t, lang } = useApp();
  const { add, dialog } = useAddToCart();
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const q = useQuery({ ...productQuery(id), ...(preview ? { placeholderData: preview } : {}) });
  const p = q.data && q.data.shop_id === shopId ? q.data : null;

  if (!p)
    return (
      <div className="p-5 pt-14">
        <DialogTitle className="sr-only">{t("product.details")}</DialogTitle>
        {q.isLoading ? (
          <p role="status" className="py-10 text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : q.isError ? (
          <ErrorBox onRetry={() => q.refetch()} />
        ) : (
          <EmptyState text={t("product.not_found")} />
        )}
      </div>
    );

  const off = discountPercent(p);
  const out = p.stock <= 0;
  const count = Math.min(qty, Math.max(1, p.stock));

  return (
    <>
      {dialog}
      {home && <div className="mx-auto my-3 h-1.5 w-12 rounded-full bg-muted-foreground/50" />}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
        {!home && (
          <DialogTitle className="mb-3 break-words pr-10 text-lg font-bold text-heading md:text-xl">
            {p.name}
          </DialogTitle>
        )}
        <div
          className={cn(
            home && "grid-cols-[42%_minmax(0,1fr)]",
            "grid min-w-0 gap-4 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:gap-6",
          )}
        >
          <div className="min-w-0 space-y-2">
            <div
              className={cn(
                home ? "aspect-square" : "h-44",
                "w-full overflow-hidden rounded-2xl border border-hairline bg-surface p-2 md:aspect-square md:h-auto",
              )}
            >
              <MediaImg
                path={p.images[img]}
                alt={p.name}
                className="size-full bg-surface object-contain"
                eager
              />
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
                      "size-12 shrink-0 overflow-hidden rounded-xl border-2 p-1",
                      i === img ? "border-primary" : "border-transparent",
                    )}
                  >
                    <MediaImg path={im} alt="" className="size-full object-contain" />
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-3">
            {home && (
              <>
                <DialogTitle className="wrap-anywhere text-lg leading-snug">{p.name}</DialogTitle>
                <p className="wrap-anywhere text-sm text-muted-foreground">{p.shops.name}</p>
              </>
            )}
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-2xl font-bold tabular-nums text-price">
                {formatMMK(effectivePrice(p), lang)}
              </span>
              {off > 0 && (
                <>
                  <span className="text-sm text-muted-foreground tabular-nums line-through">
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
            {!home && p.description && (
              <p className="line-clamp-4 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">
                {p.description}
              </p>
            )}
            {!out && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm">{t("product.quantity")}</span>
                <div className="flex items-center rounded-xl border bg-surface">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={count <= 1}
                    onClick={() => setQty(Math.max(1, count - 1))}
                    aria-label={t("pos.decrease")}
                  >
                    <Minus className="size-4" />
                  </Button>
                  <span aria-live="polite" className="w-10 text-center font-medium tabular-nums">
                    {count}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={count >= p.stock}
                    onClick={() => setQty(Math.min(p.stock, count + 1))}
                    aria-label={t("pos.increase")}
                  >
                    <Plus className="size-4" />
                  </Button>
                </div>
              </div>
            )}
            {!home && (
              <Link
                to="/p/$id"
                params={{ id: p.id }}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                {t("product.full_details")}
                <ChevronRight aria-hidden className="size-4 shrink-0" />
              </Link>
            )}
          </div>
        </div>
      </div>
      <div className="shrink-0 border-t bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:rounded-b-2xl md:px-5 md:pb-4">
        <Button
          size="lg"
          variant={out ? "secondary" : "default"}
          className={cn("min-h-12 w-full", home && "rounded-full")}
          disabled={out}
          onClick={() => add(p, count)}
        >
          {!out && <ShoppingCart aria-hidden className="size-5" />}
          {out ? t("product.out_of_stock") : t("product.add_to_cart")}
        </Button>
        {home && (
          <Button
            variant="outline"
            asChild
            className="mt-2 min-h-11 w-full rounded-full border-primary text-primary"
          >
            <Link to="/p/$id" params={{ id: p.id }}>
              {t("product.full_details")}
            </Link>
          </Button>
        )}
      </div>
    </>
  );
}
