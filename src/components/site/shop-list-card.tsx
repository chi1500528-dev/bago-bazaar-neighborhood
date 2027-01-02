import { ScrollRail } from "./scroll-rail";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app-state";
import type { Shop } from "@/lib/queries";
import { shopPreviewQuery } from "@/lib/shop-directory";
import { effectivePrice, formatMMK } from "@/lib/domain/rules";
import { ShopIdentity } from "./shop-identity";
import { useTownshipName } from "./cards";
import { MediaImg, ErrorBox } from "./bits";

export function ShopListCard({ shop }: { shop: Shop }) {
  const { t, lang } = useApp();
  const tw = useTownshipName();
  const preview = useQuery(shopPreviewQuery(shop.id));
  return (
    <article className="grid min-w-0 grid-rows-[1fr_auto] overflow-hidden rounded-2xl border border-hairline bg-card p-3 shadow-marketplace">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <Link
          to="/shops/$slug"
          params={{ slug: shop.slug }}
          className="min-w-0 self-stretch rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ShopIdentity
            listing
            shop={shop}
            name={shop.name}
            logo={shop.logo_url}
            categoryId={shop.category_id}
            township={tw(shop.township_id)}
            count={preview.data?.count}
          />
        </Link>
        <Link
          to="/shops/$slug"
          params={{ slug: shop.slug }}
          className="inline-flex min-h-11 items-center rounded-full px-2 text-xs font-semibold text-primary hover:bg-primary-soft"
        >
          {t("feed.visit_short")}
        </Link>
      </div>
      <div className="@container mt-2 rounded-xl bg-sage p-2">
        <div className="mb-1 flex min-h-9 items-center justify-between gap-2 text-xs font-semibold text-primary">
          <span>{t("feed.preview")}</span>
          {preview.data && preview.data.count > 3 && (
            <Link
              className="inline-flex min-h-9 items-center"
              to="/shops/$slug"
              params={{ slug: shop.slug }}
            >
              {t("feed.more_n", { n: preview.data.count - 3 })}
            </Link>
          )}
        </div>
        {/* Reserve one square + the price row even when there are no products.
            Two 6px gaps leave three 126px tiles at 390px, each with 120px of content. */}
        <div className="grid min-h-[calc((100cqw_-_0.75rem)/3_+_var(--price-row))] min-w-0 text-[13px] [--price-row:calc(1lh+0.5rem)] @max-[390px]:[--price-row:calc(2lh+0.5rem)] min-[390px]:text-sm lg:text-base">
          {preview.isError ? (
            <ErrorBox onRetry={() => preview.refetch()} />
          ) : preview.isPending ? (
            <div
              className="h-24 animate-pulse rounded-lg bg-muted"
              aria-label={t("common.loading")}
              role="status"
            />
          ) : !preview.data.products.length ? (
            <p className="self-center py-3 text-xs text-muted-foreground">{t("common.none_yet")}</p>
          ) : (
            <ScrollRail restorationId={"shop-list-" + shop.id} className="gap-1.5 pb-0">
              {preview.data.products.map((p) => (
                <Link
                  key={p.id}
                  to="/p/$id"
                  params={{ id: p.id }}
                  aria-label={p.name}
                  className="w-[calc((100%_-_0.75rem)/3)] min-w-0 shrink-0 snap-start overflow-hidden rounded-lg border border-hairline bg-card p-0.5 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <MediaImg
                    path={p.images[0]}
                    alt={p.name}
                    className="aspect-square w-full rounded-md object-cover opacity-100"
                  />
                  <p className="min-h-[var(--price-row)] wrap-anywhere px-0.5 py-1 text-[13px] font-bold tabular-nums text-price min-[390px]:text-sm lg:text-base">
                    {formatMMK(effectivePrice(p), lang)}
                  </p>
                </Link>
              ))}
            </ScrollRail>
          )}
        </div>
      </div>
    </article>
  );
}
