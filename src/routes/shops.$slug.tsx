import { shopCategoriesQuery, shopQuery, shopProductsQuery, warm } from "@/lib/queries";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { siteUrl } from "@/lib/site";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bike, Clock, MapPin, Phone, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { PRODUCT_FIELDS, SHOP_FIELDS, type Product, type Shop } from "@/lib/queries";
import { formatMMK } from "@/lib/domain/rules";
import { EmptyState, LoadingGrid, MediaImg, Section } from "@/components/site/bits";
import { ChatWithShop } from "@/components/site/chat";
import { Button } from "@/components/ui/button";
import { addressLabel } from "@/components/site/address-label";
import { ProductCard, useAddToCart, useTownshipName } from "@/components/site/cards";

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
        .then((s) => s && qc.prefetchQuery(shopProductsQuery(s.id))),
    ]),
  component: ShopPage,
});

function ShopPage() {
  const { slug } = Route.useParams();
  const { t, lang } = useApp();
  const tw = useTownshipName();
  const { add, dialog } = useAddToCart();
  const shop = useQuery(shopQuery(slug));
  const products = useQuery(shopProductsQuery(shop.data?.id));
  const cats = useQuery(shopCategoriesQuery(shop.data?.id));
  const [cat, setCat] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (shop.data && shop.data.slug !== slug)
      navigate({ to: "/shops/$slug", params: { slug: shop.data.slug }, replace: true });
  }, [shop.data, slug, navigate]);

  if (shop.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  const s = shop.data;
  if (!s)
    return (
      <div className="py-10">
        <EmptyState text={t("search.none")} />
      </div>
    );

  return (
    <div className="py-5">
      {dialog}
      <div className="min-w-0 border-b bg-surface">
        <div className="relative aspect-[3/1] max-h-64 w-full overflow-hidden rounded-2xl bg-muted md:aspect-[4/1]">
          <MediaImg path={s.cover_url} alt={s.name} className="size-full" eager />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-linear-to-t from-scrim/25 to-transparent"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4 px-4 pb-5 pt-4 md:flex-row md:items-start md:px-5">
          <div className="relative -mt-10 size-20 shrink-0 overflow-hidden rounded-full border-4 border-card bg-card">
            <MediaImg path={s.logo_url} alt="" className="size-full" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <h1 className="break-words font-display text-xl font-semibold leading-relaxed md:text-2xl">
              {s.name}
            </h1>
            {s.description && (
              <p className="max-w-prose whitespace-pre-line break-words text-sm text-muted-foreground">
                {s.description}
              </p>
            )}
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
        <dl className="grid min-w-0 gap-3 border-t px-4 py-4 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3 md:px-5">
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
              <dd>{s.opening_hours}</dd>
            </div>
          )}
          {s.phone && (
            <div className="flex min-w-0 gap-2">
              <Phone className="mt-0.5 size-4 shrink-0 text-primary" />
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
      </div>
      <Section title={t("shop.products")}>
        {(cats.data ?? []).length > 0 && (
          <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
            {[{ id: null as string | null, name: t("shop.all") }, ...(cats.data ?? [])].map((c) => (
              <Button
                variant="ghost"
                key={c.id ?? "all"}
                onClick={() => setCat(c.id)}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-xl border px-4 text-sm",
                  cat === c.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card hover:border-primary/40",
                )}
              >
                {c.name}
              </Button>
            ))}
          </div>
        )}
        {products.isLoading ? (
          <LoadingGrid />
        ) : (products.data ?? []).filter((p) => !cat || p.shop_category_id === cat).length === 0 ? (
          <EmptyState text={t("shop.no_products")} />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {(products.data ?? [])
              .filter((p) => !cat || p.shop_category_id === cat)
              .map((p) => (
                <ProductCard key={p.id} p={p} onAdd={add} />
              ))}
          </div>
        )}
      </Section>
    </div>
  );
}
