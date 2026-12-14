import { feedSearch } from "@/lib/domain/mobile-home";
import { MobileHome } from "@/components/site/mobile-home";
import { useMediaQuery } from "@/hooks/use-media-query";
import { siteUrl } from "@/lib/site";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LayoutGrid, ShoppingBag, Sparkles, Store, Utensils } from "lucide-react";
import { useApp } from "@/lib/app-state";
import {
  categoriesQuery,
  homeProductsQuery,
  homeShopsQuery,
  promosQuery,
  warm,
} from "@/lib/queries";
import { homeShopSections, uniqueArrivals } from "@/lib/domain/home";
import { promotionDestination } from "@/lib/domain/admin-content";
import { ErrorBox, LoadingGrid, MediaImg, Section } from "@/components/site/bits";
import { CategoryArtwork, HomepageHeroArt } from "@/components/site/artwork";
import { ProductCard, ShopCard, useAddToCart } from "@/components/site/cards";
import { Button } from "@/components/ui/button";
import { ScrollRail } from "@/components/site/scroll-rail";
import type { TKey } from "@/lib/i18n/dict";

export const Route = createFileRoute("/")({
  validateSearch: feedSearch,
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
  const { roles } = useApp();
  const navigate = useNavigate();
  useEffect(() => {
    if (!roles.includes("merchant") || sessionStorage.getItem("bm-owner-landed")) return;
    sessionStorage.setItem("bm-owner-landed", "1");
    navigate({ to: "/merchant", search: {}, replace: true });
  }, [roles, navigate]);
  const mobile = useMediaQuery("(max-width: 767px)");
  const search = Route.useSearch();
  return mobile ? <MobileHome {...search} /> : <DesktopHome />;
}
function DesktopHome() {
  const { t, pick } = useApp();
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
    <div className="home-content max-md:hidden relative isolate min-w-0">
      {dialog}
      <section className="pb-1">
        <div className="homepage-hero overflow-hidden rounded-2xl border border-hairline shadow-marketplace">
          <HomepageHeroArt alt={t("hero.art_alt")} />
          <div className="homepage-hero-copy">
            <h1 className="font-bold text-heading">{t("hero.title")}</h1>
            <p className="homepage-hero-description mt-2 text-sm leading-relaxed text-foreground md:text-base">
              <span className="md:hidden">{t("hero.sub_mobile")}</span>
              <span className="hidden md:inline">{t("hero.sub")}</span>
            </p>
            <Button
              asChild
              className="homepage-hero-action mt-3 h-auto min-h-11 w-fit max-w-full whitespace-normal rounded-full px-3 py-2 text-sm font-bold md:mt-4 md:px-5 md:text-base"
            >
              <Link to="/search">
                {t("hero.shop")} <ArrowRight className="shrink-0" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {(top.length > 0 || cats.isLoading || cats.isError) && (
        <Section
          variant="marketplace"
          className="home-section"
          icon={LayoutGrid}
          title={
            <>
              <span className="md:hidden">{t("home.categories_mobile")}</span>
              <span className="hidden md:inline">{t("home.categories")}</span>
            </>
          }
          action={<SeeAll to="/categories" />}
        >
          {cats.isError ? (
            <ErrorBox onRetry={() => cats.refetch()} />
          ) : cats.isLoading ? (
            <div className="home-category-rail flex gap-3" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="home-category-card size-20 shrink-0 animate-pulse rounded-lg bg-muted"
                />
              ))}
            </div>
          ) : (
            <ScrollRail className="home-category-rail">
              {top.map((c) => {
                const key = SHORT_CATEGORIES[c.slug];
                return (
                  <Link
                    key={c.id}
                    to="/c/$slug"
                    params={{ slug: c.slug }}
                    className="home-category-card group flex w-[calc((100%-2rem)/3.5)] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-hairline bg-surface p-1 text-center shadow-marketplace sm:w-32 md:w-40 lg:w-44"
                  >
                    <span className="home-category-image grid aspect-square w-full place-items-center overflow-hidden rounded-xl bg-surface text-primary">
                      <CategoryArtwork
                        slug={c.slug}
                        icon={c.icon}
                        customPath={c.image_url}
                        variant="square"
                      />
                    </span>
                    <span className="home-category-label min-w-0 break-words px-0.5 py-1 text-xs font-semibold leading-relaxed md:text-sm group-hover:text-primary">
                      {c.slug === "fashion" ? (
                        <>
                          <span className="md:hidden">{t("home.cat.fashion_mobile")}</span>
                          <span className="hidden md:inline">{t("home.cat.fashion")}</span>
                        </>
                      ) : key ? (
                        t(key)
                      ) : (
                        pick(c.name_my, c.name_en)
                      )}
                    </span>
                  </Link>
                );
              })}
            </ScrollRail>
          )}
        </Section>
      )}

      {(promos.data ?? []).length > 0 && (
        <Section
          variant="marketplace"
          className="home-section"
          icon={Sparkles}
          title={t("home.promos")}
        >
          <div className="storefront-scroll flex min-w-0 snap-x gap-3 overflow-x-auto pb-1">
            {(promos.data ?? []).map((p) => (
              <a
                key={p.id}
                href={promotionDestination(p.link ?? "") ?? "#"}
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
        <Section
          variant="marketplace"
          className="home-section home-featured"
          icon={Store}
          title={t("home.featured_shops")}
        >
          {shops.isLoading ? (
            <LoadingGrid />
          ) : shops.isError ? (
            <ErrorBox onRetry={() => shops.refetch()} />
          ) : (
            <ScrollRail className="home-shop-rail home-featured-rail">
              {featured.map((shop) => (
                <ShopCard key={shop.id} s={shop} variant="homepage" />
              ))}
            </ScrollRail>
          )}
        </Section>
      )}

      {(arrivals.length > 0 || products.isLoading || products.isError) && (
        <Section
          variant="marketplace"
          className="home-section"
          icon={ShoppingBag}
          title={t("home.new_arrivals")}
        >
          {products.isLoading ? (
            <LoadingGrid />
          ) : products.isError ? (
            <ErrorBox onRetry={() => products.refetch()} />
          ) : (
            <div className="home-product-grid grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {arrivals.map((p) => (
                <ProductCard key={p.id} p={p} onAdd={add} />
              ))}
            </div>
          )}
        </Section>
      )}

      {food.length > 0 && (
        <Section
          variant="marketplace"
          className="home-section"
          icon={Utensils}
          title={t("home.food")}
          action={
            <Button variant="link" asChild className="shrink-0 px-0">
              <Link to="/c/$slug" params={{ slug: "food" }}>
                {t("common.see_all")} <ArrowRight />
              </Link>
            </Button>
          }
        >
          <ScrollRail className="home-shop-rail">
            {food.map((shop) => (
              <ShopCard key={shop.id} s={shop} variant="homepage" />
            ))}
          </ScrollRail>
        </Section>
      )}

      <div className="flex justify-center py-4 md:py-5">
        {/* Opens the existing ProductBrowser, retaining its filters, pagination and actions. */}
        <Button variant="outline" asChild className="rounded-xl bg-surface">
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
