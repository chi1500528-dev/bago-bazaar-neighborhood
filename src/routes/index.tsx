import { siteUrl } from "@/lib/site";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { categoryImage } from "@/lib/category-images";
import { useApp } from "@/lib/app-state";
import {
  categoriesQuery,
  homeProductsQuery,
  homeShopsQuery,
  promosQuery,
  warm,
} from "@/lib/queries";
import { CategoryIcon, ErrorBox, LoadingGrid, MediaImg, Section } from "@/components/site/bits";
import { ProductCard, ShopCard, useAddToCart } from "@/components/site/cards";
import type { TKey } from "@/lib/i18n/dict";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:url", content: siteUrl("/") },
      { title: "Bago Market · ပဲခူးဈေး — ပဲခူးမြို့ရဲ့ ဈေးဆိုင်စုံ" },
      {
        name: "description",
        content:
          "Shop groceries, food, fashion and more from local shops across Bago Region, Myanmar.",
      },
      { property: "og:title", content: "Bago Market · ပဲခူးဈေး" },
      {
        property: "og:description",
        content: "Local shops, food and groceries across Bago Region — in Myanmar and English.",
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
    <Link
      to={to}
      className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {t("common.see_all")} <ArrowRight className="size-3.5" />
    </Link>
  );
}

function Home() {
  const { t, pick, roles } = useApp();
  const navigate = useNavigate();
  // Shop owners land on their shop once per visit; "Home" afterwards shows the market.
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

  const allShops = shops.data ?? [];
  // Food section follows the shop's category, not a separate switch.
  const foodId = top.find((c) => c.slug === "food")?.id;
  const isFood = (s: (typeof allShops)[number]) => !!foodId && s.category_id === foodId;
  const featured = allShops.filter((s) => !isFood(s)).slice(0, 8);
  const food = allShops.filter(isFood).slice(0, 4);

  return (
    <>
      {dialog}
      <section className="min-w-0 border-b py-6 md:py-8">
        <span className="eyebrow text-primary">{t("brand.name")}</span>
        <h1 className="mt-2 max-w-3xl text-2xl font-semibold leading-relaxed md:text-4xl">
          {t("hero.title")}
        </h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground md:text-base">
          {t("hero.sub")}
        </p>
      </section>
      {(top.length > 0 || cats.isLoading || cats.isError) && (
        <Section title={t("home.categories")} action={<SeeAll to="/categories" />}>
          {cats.isError ? (
            <ErrorBox onRetry={() => cats.refetch()} />
          ) : cats.isLoading ? (
            <div className="flex gap-4 overflow-x-auto" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="size-20 shrink-0 animate-pulse rounded-2xl bg-muted" />
              ))}
            </div>
          ) : (
            <div className="flex min-w-0 max-w-full gap-4 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin]">
              {top.map((c) => {
                const image = categoryImage(c.slug);
                const key = SHORT_CATEGORIES[c.slug];
                return (
                  <Link
                    key={c.id}
                    to="/c/$slug"
                    params={{ slug: c.slug }}
                    className="group flex w-24 shrink-0 flex-col items-center gap-2 text-center"
                  >
                    <span className="grid size-20 place-items-center overflow-hidden rounded-2xl border border-hairline bg-surface text-primary">
                      {image ? (
                        <img src={image} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <CategoryIcon name={c.icon} className="size-8" />
                      )}
                    </span>
                    <span className="w-full text-sm font-medium leading-relaxed group-hover:text-primary">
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
          <div className="flex snap-x gap-3 overflow-x-auto pb-1">
            {(promos.data ?? []).map((p) => (
              <a
                key={p.id}
                href={p.link || "#"}
                className="zoom-img lift relative flex aspect-[2.2/1] rounded-2xl w-[85%] shrink-0 snap-start overflow-hidden sm:w-[48%] lg:w-[32%]"
              >
                <MediaImg
                  path={p.image_url}
                  alt={pick(p.title_my, p.title_en)}
                  className="absolute inset-0 size-full"
                />
                <div className="relative mt-auto w-full bg-gradient-to-t from-foreground/75 to-transparent p-4 text-primary-foreground">
                  <p className="font-semibold">{pick(p.title_my, p.title_en)}</p>
                  {(p.subtitle_my || p.subtitle_en) && (
                    <p className="text-xs opacity-90">{pick(p.subtitle_my, p.subtitle_en)}</p>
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
                featured.length === 1
                  ? "grid grid-cols-1"
                  : featured.length === 2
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
      {((products.data ?? []).length > 0 || products.isLoading || products.isError) && (
        <Section title={t("home.popular")}>
          {products.isLoading ? (
            <LoadingGrid />
          ) : products.isError ? (
            <ErrorBox onRetry={() => products.refetch()} />
          ) : (
            <div
              className={`grid grid-cols-2 gap-3 ${products.data?.length === 1 ? "md:max-w-sm md:grid-cols-1" : products.data?.length === 2 ? "md:max-w-3xl md:grid-cols-2" : products.data?.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-3 lg:grid-cols-4"}`}
            >
              {(products.data ?? []).map((p) => (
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
            <Link
              to="/c/$slug"
              params={{ slug: "food" }}
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
            >
              {t("common.see_all")}
            </Link>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {food.map((shop) => (
              <ShopCard key={shop.id} s={shop} />
            ))}
          </div>
        </Section>
      )}
    </>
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
