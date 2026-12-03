import { siteUrl } from "@/lib/site";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useApp } from "@/lib/app-state";
import {
  categoriesQuery,
  homeProductsQuery,
  homeShopsQuery,
  promosQuery,
  warm,
} from "@/lib/queries";
import { homeShopSections, uniqueArrivals } from "@/lib/domain/home";
import { ErrorBox, LoadingGrid, MediaImg, Section } from "@/components/site/bits";
import { CategoryArtwork, HomepageHeroArt, MarketplaceBackground } from "@/components/site/artwork";
import { ProductCard, ShopCard, useAddToCart } from "@/components/site/cards";
import { Button } from "@/components/ui/button";
import type { TKey } from "@/lib/i18n/dict";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:url", content: siteUrl("/") },
      { title: "Bago Market · ပဲခူးဈေး — ပဲခူးမြို့ရဲ့ ဈေးဆိုင်စုံ" },
      {
        name: "description",
        content: "Shop food, groceries, fashion and more from local shops in Bago City, Myanmar.",
      },
      { property: "og:title", content: "Bago Market · ပဲခူးဈေး" },
      {
        property: "og:description",
        content: "Every shop in Bago, every product you need — in Myanmar and English.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: siteUrl("/") }],
  }),
  loader: ({ context: { queryClient: qc } }) =>
    warm([
      qc.prefetchQuery(categoriesQuery),
      qc.prefetchQuery(promosQuery),
      qc.prefetchQuery(homeShopsQuery),
      qc.prefetchQuery(homeProductsQuery),
    ]),
  component: Home,
});

function SeeAll({ to }: { to: "/categories" | "/search" }) {
  const { t } = useApp();
  return (
    <Button variant="link" asChild className="shrink-0 px-0">
      <Link to={to}>
        {t("common.see_all")} <ArrowRight />
      </Link>
    </Button>
  );
}

function Home() {
  const { t, pick, roles } = useApp();
  const navigate = useNavigate();
  useEffect(() => {
    if (!roles.includes("merchant") || sessionStorage.getItem("bm-owner-landed")) return;
    sessionStorage.setItem("bm-owner-landed", "1");
    navigate({ to: "/merchant", search: {}, replace: true });
  }, [roles, navigate]);
  const { add, dialog } = useAddToCart();
  const cats = useQuery(categoriesQuery);
  const top = (cats.data ?? []).filter((c) => !c.parent_id);
  const promos = useQuery(promosQuery);
  const shops = useQuery(homeShopsQuery);
  const products = useQuery(homeProductsQuery);
  const { featured, food } = homeShopSections(
    shops.data ?? [],
    top.find((c) => c.slug === "food")?.id,
  );
  const arrivals = uniqueArrivals(products.data ?? []);

  return (
    <div className="relative isolate min-w-0">
      {dialog}
      <MarketplaceBackground />
      <section className="min-w-0 pt-5 md:pt-7">
        <div className="mb-4 flex min-w-0 flex-col gap-3 md:mb-5 md:flex-row md:items-end md:justify-between md:gap-6">
          <div className="min-w-0">
            <h1 className="max-w-3xl text-2xl font-semibold leading-relaxed md:text-3xl">
              {t("hero.title")}
            </h1>
            <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
              {t("hero.sub")}
            </p>
          </div>
          <Button asChild className="w-fit shrink-0">
            <Link to="/search">
              {t("hero.shop")} <ArrowRight />
            </Link>
          </Button>
        </div>
        <HomepageHeroArt alt={t("hero.art_alt")} />
      </section>

      {(top.length > 0 || cats.isLoading || cats.isError) && (
        <Section title={t("home.categories")} action={<SeeAll to="/categories" />}>
          {cats.isError ? (
            <ErrorBox onRetry={() => cats.refetch()} />
          ) : cats.isLoading ? (
            <div className="flex gap-3" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="size-20 shrink-0 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : (
            <div className="flex min-w-0 max-w-full gap-3 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin] md:grid md:grid-cols-6 lg:gap-2 xl:grid-cols-12">
              {top.map((c) => {
                const key = SHORT_CATEGORIES[c.slug];
                return (
                  <Link
                    key={c.id}
                    to="/c/$slug"
                    params={{ slug: c.slug }}
                    className="group flex w-24 shrink-0 flex-col gap-2 text-center md:w-auto md:min-w-0"
                  >
                    <span className="grid aspect-square w-full place-items-center overflow-hidden rounded-lg border border-hairline bg-surface text-primary">
                      <CategoryArtwork
                        slug={c.slug}
                        icon={c.icon}
                        customPath={c.image_url}
                        variant="small"
                      />
                    </span>
                    <span className="min-w-0 break-words text-xs font-medium leading-relaxed group-hover:text-primary">
                      {key ? t(key) : pick(c.name_my, c.name_en)}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </Section>
      )}

      {(promos.data ?? []).length > 0 && (
        <Section title={t("home.promos")}>
          <div className="flex min-w-0 snap-x gap-3 overflow-x-auto pb-1">
            {(promos.data ?? []).map((p) => (
              <a
                key={p.id}
                href={p.link || "#"}
                className="flex w-[85%] shrink-0 snap-start flex-col overflow-hidden rounded-lg border border-hairline bg-surface sm:w-[48%] lg:w-[32%]"
              >
                <MediaImg
                  path={p.image_url}
                  alt={pick(p.title_my, p.title_en)}
                  className="aspect-[2.2/1] w-full object-contain"
                />
                <div className="p-4">
                  <p className="font-semibold">{pick(p.title_my, p.title_en)}</p>
                  {(p.subtitle_my || p.subtitle_en) && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {pick(p.subtitle_my, p.subtitle_en)}
                    </p>
                  )}
                </div>
              </a>
            ))}
          </div>
        </Section>
      )}

      {(featured.length > 0 || shops.isLoading || shops.isError) && (
        <Section title={t("home.featured_shops")}>
          {shops.isLoading ? (
            <LoadingGrid />
          ) : shops.isError ? (
            <ErrorBox onRetry={() => shops.refetch()} />
          ) : (
            <div
              className={
                featured.length <= 2
                  ? "grid grid-cols-1 gap-4 md:grid-cols-2"
                  : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
              }
            >
              {featured.map((shop) => (
                <ShopCard key={shop.id} s={shop} spotlight={featured.length <= 2} />
              ))}
            </div>
          )}
        </Section>
      )}

      {(arrivals.length > 0 || products.isLoading || products.isError) && (
        <Section title={t("home.new_arrivals")}>
          {products.isLoading ? (
            <LoadingGrid />
          ) : products.isError ? (
            <ErrorBox onRetry={() => products.refetch()} />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {arrivals.map((p) => (
                <ProductCard key={p.id} p={p} onAdd={add} />
              ))}
            </div>
          )}
        </Section>
      )}

      {food.length > 0 && (
        <Section
          title={t("home.food")}
          action={
            <Button variant="link" asChild className="shrink-0 px-0">
              <Link to="/c/$slug" params={{ slug: "food" }}>
                {t("common.see_all")} <ArrowRight />
              </Link>
            </Button>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {food.map((shop) => (
              <ShopCard key={shop.id} s={shop} />
            ))}
          </div>
        </Section>
      )}

      <div className="flex justify-center border-t py-6 md:py-8">
        {/* Opens the existing ProductBrowser, retaining its filters, pagination and actions. */}
        <Button variant="outline" asChild>
          <Link to="/search">
            {t("home.discover")} <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}

const SHORT_CATEGORIES: Record<string, TKey> = {
  food: "home.cat.food",
  groceries: "home.cat.groceries",
  fashion: "home.cat.fashion",
  beauty: "home.cat.beauty",
  electronics: "home.cat.electronics",
  phones: "home.cat.phones",
  home: "home.cat.home",
  kitchen: "home.cat.kitchen",
  health: "home.cat.health",
  baby: "home.cat.baby",
  stationery: "home.cat.stationery",
  other: "home.cat.other",
};
