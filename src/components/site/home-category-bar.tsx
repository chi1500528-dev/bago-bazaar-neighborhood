import { Link } from "@tanstack/react-router";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useApp } from "@/lib/app-state";
import type { MarketCategory } from "@/lib/domain/category-select";
import { cn } from "@/lib/utils";
import { CategoryArtwork } from "./artwork";
import { CategoryTurn } from "./category-turn";
import { ScrollRail } from "./scroll-rail";
import { ShoppingIcon } from "./shopping-icon";

export type HomeCategory = MarketCategory & { icon: string | null; image_url: string | null };

const pill =
  "relative inline-flex h-8 shrink-0 snap-start items-center whitespace-nowrap rounded-full border px-3 text-xs font-semibold leading-relaxed after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring data-[on=true]:border-primary data-[on=true]:bg-primary data-[on=true]:text-primary-foreground";

/**
 * Home's own category filter: round Marketplace category tiles and, for a category that really
 * has Marketplace subcategories, a row of text chips. Both only change Home's address.
 */
export function HomeCategoryBar({
  top,
  main,
  sub,
  subs,
}: {
  top: HomeCategory[];
  main?: HomeCategory | undefined;
  sub?: HomeCategory | undefined;
  subs: HomeCategory[];
}) {
  const { t, pick } = useApp();
  const motion = useMediaQuery(
    "(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  const tile = (category?: HomeCategory) => {
    const on = category ? category.id === main?.id : !main;
    const slug = category?.slug ?? "all-categories";
    const name = category ? pick(category.name_my, category.name_en) : t("shop.all");
    return (
      <Link
        key={slug}
        to="/"
        search={category ? { category: category.slug } : {}}
        replace
        resetScroll={false}
        aria-current={on ? "true" : undefined}
        data-on={on ? "true" : undefined}
        title={name}
        className="group/tile flex w-max min-w-16 shrink-0 snap-start flex-col items-center gap-1 rounded-xl pt-1 text-center text-[13px] font-semibold leading-relaxed text-heading focus-visible:outline-2 focus-visible:outline-ring data-[on=true]:text-primary desk:min-w-20 desk:text-sm"
      >
        <span
          className={cn(
            "block size-12 rounded-full ring-2 ring-offset-2 ring-offset-[var(--page-canvas)] desk:size-14",
            on ? "ring-primary" : "ring-transparent group-hover/tile:ring-primary/30",
          )}
        >
          <CategoryTurn
            key={slug}
            slug={slug}
            motion={motion}
            fallback={
              category ? (
                <CategoryArtwork slug={slug} icon={category.icon} customPath={category.image_url} />
              ) : (
                <ShoppingIcon name="categories" />
              )
            }
          />
        </span>
        <span className="whitespace-nowrap leading-relaxed [&:lang(my)]:leading-[2.2]">{name}</span>
      </Link>
    );
  };
  return (
    <div className="grid min-w-0 gap-1.5">
      <nav aria-label={t("nav.categories")} className="min-w-0">
        <ScrollRail restorationId="home-categories" className="scroll-px-1 gap-3 px-1 pb-0 pt-1 desk:gap-5">
          {tile()}
          {top.map((category) => tile(category))}
        </ScrollRail>
      </nav>
      {main && subs.length > 0 && (
        <nav
          aria-label={t("categories.subcategories")}
          data-scroll-restoration-id="home-subcategories"
          className="storefront-scroll flex min-w-0 snap-x gap-2 overflow-x-auto overscroll-x-contain py-1.5"
        >
          <Link
            to="/"
            search={{ category: main.slug }}
            replace
            resetScroll={false}
            aria-current={sub ? undefined : "true"}
            data-on={sub ? undefined : "true"}
            className={cn(pill, "border-hairline bg-card text-heading")}
          >
            {t("shop.all")}
          </Link>
          {subs.map((child) => (
            <Link
              key={child.id}
              to="/"
              search={{ category: main.slug, sub: child.slug }}
              replace
              resetScroll={false}
              aria-current={sub?.id === child.id ? "true" : undefined}
        data-on={sub?.id === child.id ? "true" : undefined}
              className={cn(pill, "border-hairline bg-card text-heading")}
            >
              {pick(child.name_my, child.name_en)}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
