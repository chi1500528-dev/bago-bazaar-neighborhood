import { CategoryTurn } from "./category-turn";
import { useMediaQuery } from "@/hooks/use-media-query";
import { CategoryObject, ObjectPaints } from "./category-object";
import "./category-motion.css";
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
  return (
    <>
      {showObjects && <ObjectPaints />}
      <ScrollRail restorationId="home-categories" className="items-center gap-5 py-1 lg:gap-8">
        {top.map((c) => {
          const pilot = c.slug === "food" || c.slug === "baby" || c.slug === "beauty";
          const original = <CategoryArtwork slug={c.slug} icon={c.icon} customPath={c.image_url} />;
          return (
            <Link
              key={c.id}
              onPointerEnter={(e) => {
                if (showObjects && e.pointerType === "mouse")
                  e.currentTarget.dataset["playing"] = "true";
              }}
              onPointerLeave={(e) => {
                delete e.currentTarget.dataset["playing"];
              }}
              onPointerCancel={(e) => {
                delete e.currentTarget.dataset["playing"];
              }}
              to="/c/$slug"
              params={{ slug: c.slug }}
              className="flex shrink-0 snap-start items-center gap-2 rounded-full text-sm font-semibold hover:text-primary focus-visible:ring-2 focus-visible:ring-inset lg:text-base"
            >
              {pilot ? (
                <span className="block size-12 lg:size-14">
                  <CategoryTurn slug={c.slug} motion={showObjects} />
                </span>
              ) : (
                <span className="grid size-12 place-items-center overflow-hidden rounded-full bg-card text-primary lg:size-14">
                  {showObjects ? (
                    <CategoryObject slug={c.slug}>{original}</CategoryObject>
                  ) : (
                    original
                  )}
                </span>
              )}
              <span className="max-w-32 wrap-anywhere leading-snug">
                {pick(c.name_my, c.name_en)}
              </span>
            </Link>
          );
        })}
      </ScrollRail>
    </>
  );
}
export function DirectoryHeading({ following }: { following: boolean }) {
  const { t, lang } = useApp();
  return (
    <div className="flex flex-wrap items-center gap-4 py-2 lg:gap-10">
      <h1
        className={
          lang === "en"
            ? "font-serif text-4xl font-bold text-heading"
            : "text-2xl font-bold leading-relaxed text-heading"
        }
      >
        {t("feed.directory")}
      </h1>
      <nav className="flex gap-2">
        {(["shops", "following"] as const).map((tab) => (
          <Link
            key={tab}
            to="/"
            search={{ tab }}
            aria-current={following === (tab === "following") ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-full border border-hairline bg-card px-5 font-semibold shadow-soft aria-[current=page]:border-primary/30 aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
          >
            {t(tab === "shops" ? "feed.all" : "feed.following")}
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
