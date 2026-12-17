import { ShoppingIcon } from "./shopping-icon";
import { directoryTabs, type DirectoryTab } from "@/lib/domain/mobile-home";
import { CategoryTurn } from "./category-turn";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { categoriesQuery, promosQuery } from "@/lib/queries";
import { promotionDestination } from "@/lib/domain/admin-content";
import { ErrorBox, MediaImg, Section } from "./bits";
import { CategoryArtwork } from "./artwork";
import { ScrollRail } from "./scroll-rail";

export function CategoryRail() {
  const { t, pick } = useApp();
  const showObjects = useMediaQuery(
    "(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  const cats = useQuery(categoriesQuery);
  const top = cats.data?.filter((c) => !c.parent_id);
  if (cats.isError) return <ErrorBox onRetry={() => cats.refetch()} />;
  if (cats.isPending)
    return (
      <div
        className="h-14 animate-pulse rounded-xl bg-muted"
        role="status"
        aria-label={t("common.loading")}
      />
    );
  if (!top?.length) return null;
  const tileClass =
    "flex shrink-0 snap-start items-center gap-2 rounded-full text-sm font-semibold hover:text-primary focus-visible:ring-2 focus-visible:ring-inset lg:text-base";
  return (
    <div className="home-sticky-row flex min-w-0 items-center gap-5 lg:gap-8">
      <Link to="/categories" className={tileClass}>
        <span className="block size-12 lg:size-14">
          <CategoryTurn
            slug="all-categories"
            motion={showObjects}
            fallback={<ShoppingIcon name="categories" />}
          />
        </span>
        <span className="max-w-32 wrap-anywhere leading-snug">{t("nav.all_categories")}</span>
      </Link>
      <ScrollRail restorationId="home-categories" className="items-center gap-5 py-1 lg:gap-8">
        {top.map((c) => {
          const original = <CategoryArtwork slug={c.slug} icon={c.icon} customPath={c.image_url} />;
          return (
            <Link
              key={c.id}
              to="/categories"
              search={{ category: c.slug }}
              className={tileClass}
            >
              <span className="block size-12 lg:size-14">
                <CategoryTurn key={c.slug} slug={c.slug} motion={showObjects} fallback={original} />
              </span>
              <span className="max-w-32 wrap-anywhere leading-snug">
                {pick(c.name_my, c.name_en)}
              </span>
            </Link>
          );
        })}
      </ScrollRail>
    </div>
  );
}
export function DirectoryHeading({ selected }: { selected: DirectoryTab }) {
  const { t, lang } = useApp();
  return (
    <div className="flex min-w-0 flex-col gap-2 py-2 md:flex-row md:flex-wrap md:items-center md:gap-4 lg:gap-10">
      <h1
        className={
          lang === "en"
            ? "max-md:sr-only font-serif text-2xl md:text-4xl font-bold text-heading"
            : "max-md:sr-only text-2xl font-bold leading-relaxed text-heading"
        }
      >
        {t("feed.directory")}
      </h1>
      <nav
        aria-label={t("feed.directory")}
        className="flex gap-1 overflow-x-auto md:gap-2 md:overflow-visible"
      >
        {directoryTabs.map((tab) => (
          <Link
            key={tab}
            to="/"
            search={{ tab }}
            aria-current={selected === tab ? "page" : undefined}
            className="inline-flex min-h-11 shrink-0 grow items-center justify-center whitespace-nowrap rounded-full border border-hairline bg-card px-1 text-[13px] font-semibold leading-relaxed md:grow-0 md:px-5 md:text-base shadow-soft aria-[current=page]:border-primary/30 aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
          >
            {t(tab === "shops" ? "feed.all" : `feed.${tab}`)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
export function DesktopPromotions() {
  const { t, pick } = useApp();
  const promos = useQuery(promosQuery);
  return (
    <>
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
    </>
  );
}
