import { shopCategoriesQuery, shopQuery, warm } from "@/lib/queries";
import { catalogQuery } from "@/lib/catalog";
import { ProductBrowser } from "@/components/site/browser";
import { useEffect } from "react";
import { siteUrl } from "@/lib/site";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bike, Clock, MapPin, Phone, Store } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { EmptyState, ErrorBox, MediaImg, Section } from "@/components/site/bits";
import { ChatWithShop } from "@/components/site/chat";
import { addressLabel } from "@/components/site/address-label";
import { useTownshipName } from "@/components/site/cards";

export const Route = createFileRoute("/shops/$slug")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl(`/shops/${params.slug}`) },
      { title: "Shop · Bago Market" },
      {
        name: "description",
        content: "A local shop on Bago Market — browse products, delivery and pickup options.",
      },
      { property: "og:title", content: "Shop · Bago Market" },
      { property: "og:description", content: "Browse this shop's products on Bago Market." },
    ],
    links: [{ rel: "canonical", href: siteUrl(`/shops/${params.slug}`) }],
  }),
  loader: ({ params, context: { queryClient: qc } }) =>
    warm([
      qc
        .fetchQuery(shopQuery(params.slug))
        .then((s) => s && qc.prefetchInfiniteQuery(catalogQuery({ shopId: s.id }))),
    ]),
  component: ShopPage,
});

function ShopPage() {
  const { slug } = Route.useParams();
  const { t } = useApp();
  const tw = useTownshipName();
  const shop = useQuery(shopQuery(slug));
  const cats = useQuery(shopCategoriesQuery(shop.data?.id));
  const navigate = useNavigate();
  useEffect(() => {
    if (shop.data && shop.data.slug !== slug)
      navigate({ to: "/shops/$slug", params: { slug: shop.data.slug }, replace: true });
  }, [shop.data, slug, navigate]);

  if (shop.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (shop.isError) return <ErrorBox onRetry={() => shop.refetch()} />;
  const s = shop.data;
  if (!s)
    return (
      <div className="py-10">
        <EmptyState text={t("search.none")} />
      </div>
    );

  return (
    <div className="py-5">
      <div className="surface min-w-0 overflow-hidden shadow-marketplace">
        <div className="relative aspect-[3/1] max-h-64 w-full overflow-hidden bg-muted md:aspect-[4/1]">
          <MediaImg
            path={s.cover_url}
            alt={s.name}
            className="size-full"
            eager
            fallback={
              <div
                aria-hidden
                className="grid size-full place-items-center bg-linear-to-br from-primary-soft to-surface text-primary"
              >
                <Store className="size-10 md:size-14" strokeWidth={1.5} />
              </div>
            }
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-linear-to-t from-scrim/25 to-transparent"
          />
        </div>
        <div className="flex min-w-0 items-start gap-4 px-4 pb-5 pt-4 md:px-5">
          <div className="relative -mt-10 size-20 shrink-0 overflow-hidden rounded-full border-4 border-card bg-card">
            <MediaImg path={s.logo_url} alt="" className="size-full" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <h1 className="break-words font-display text-2xl font-bold leading-relaxed text-heading md:text-3xl">
              {s.name}
            </h1>
            <div className="flex flex-wrap gap-2 text-xs leading-relaxed">
              {s.township_id && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                  <MapPin className="size-3.5 shrink-0" />
                  {tw(s.township_id)}
                </span>
              )}
              {s.offers_delivery && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-primary">
                  <Bike className="size-3.5 shrink-0" />
                  {t("shop.delivery")}
                </span>
              )}
              {s.offers_pickup && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-primary">
                  <Store className="size-3.5 shrink-0" />
                  {t("shop.pickup")}
                </span>
              )}
            </div>
            <ChatWithShop shopId={s.id} shopName={s.name} className="rounded-xl" />
          </div>
        </div>
        {(s.township_id || s.address || s.opening_hours || s.phone || s.delivery_note) && (
          <dl className="grid min-w-0 gap-3 border-t px-4 py-3 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3 md:px-5">
            {(s.township_id || s.address) && (
              <div className="flex min-w-0 gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <dt className="sr-only">{t("shop.address")}</dt>
                  <dd className="break-words">{addressLabel(s.address, tw(s.township_id))}</dd>
                </div>
              </div>
            )}
            {s.opening_hours && (
              <div className="flex min-w-0 gap-2">
                <Clock className="mt-0.5 size-4 shrink-0 text-primary" />
                <dt className="sr-only">{t("shop.hours")}</dt>
                <dd className="min-w-0 break-words">{s.opening_hours}</dd>
              </div>
            )}
            {s.phone && (
              <div className="flex min-w-0 gap-2">
                <Phone className="mt-0.5 size-4 shrink-0 text-primary" />
                <dt className="sr-only">{t("shop.phone")}</dt>
                <dd>
                  <a
                    href={`tel:${s.phone}`}
                    className="inline-flex min-h-11 items-center tabular-nums hover:underline"
                  >
                    {s.phone}
                  </a>
                </dd>
              </div>
            )}
            {s.delivery_note && (
              <div className="text-xs leading-relaxed text-muted-foreground">{s.delivery_note}</div>
            )}
          </dl>
        )}
        {s.description && (
          <details className="border-t px-4 py-3 md:px-5">
            <summary className="min-h-11 cursor-pointer text-sm font-semibold text-primary">
              {t("shop.about")}
            </summary>
            <p className="max-w-prose whitespace-pre-line break-words pb-3 text-sm text-muted-foreground">
              {s.description}
            </p>
          </details>
        )}
      </div>
      <Section variant="marketplace" title={t("shop.products")}>
        <ProductBrowser key={s.id} shopId={s.id} shopCategories={cats.data ?? []} />
      </Section>
    </div>
  );
}
