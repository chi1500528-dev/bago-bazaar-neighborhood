import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { ErrorBox } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { useAddToCart } from "@/components/site/cards";
import { ScrollRail } from "@/components/site/scroll-rail";
import { CategoryProductRail, ExpandMark, SeeAllLink } from "@/components/site/category-rails";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/categories")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/categories") },
      { title: "Categories · Bago Market" },
      { name: "description", content: "Browse all product categories on Bago Market." },
      { property: "og:title", content: "Categories · Bago Market" },
      {
        property: "og:description",
        content: "Food, groceries, fashion, electronics and more from Bago shops.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/categories") }],
  }),
  component: Categories,
});

/** Grid columns in use, so the open panel can sit right under the selected row. */
function useColumns() {
  const [columns, setColumns] = useState(2);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const medium = window.matchMedia("(min-width: 768px)");
    const update = () => setColumns(wide.matches ? 4 : medium.matches ? 3 : 2);
    update();
    wide.addEventListener("change", update);
    medium.addEventListener("change", update);
    return () => {
      wide.removeEventListener("change", update);
      medium.removeEventListener("change", update);
    };
  }, []);
  return columns;
}

function Categories() {
  const { t, pick } = useApp();
  const q = useQuery(categoriesQuery);
  const columns = useColumns();
  const { add, dialog } = useAddToCart();
  const [openMain, setOpenMain] = useState<string | null>(null);
  const [openSub, setOpenSub] = useState<string | null>(null);
  if (q.isError)
    return (
      <div className="py-8">
        <ErrorBox onRetry={() => q.refetch()} />
      </div>
    );
  const all = q.data ?? [];
  const top = all.filter((c) => !c.parent_id);
  const selectedIndex = top.findIndex((c) => c.id === openMain);
  const selected = top[selectedIndex];
  // The panel follows the last card of the selected card's row.
  const panelAfter =
    selectedIndex < 0
      ? -1
      : Math.min(top.length - 1, (Math.floor(selectedIndex / columns) + 1) * columns - 1);
  const subs = selected ? all.filter((s) => s.parent_id === selected.id) : [];
  const sub = subs.find((s) => s.id === openSub);
  return (
    <div className="py-3 md:py-4">
      {dialog}
      <h1 className="mb-3 text-xl font-bold text-heading max-md:sr-only md:text-2xl">{t("nav.categories")}</h1>
      {q.isLoading && (
        <div
          className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4"
          aria-busy="true"
        >
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
        {top.map((c, index) => {
          const on = c.id === openMain;
          return (
            <Fragment key={c.id}>
              <button
                type="button"
                aria-expanded={on}
                aria-controls="category-panel"
                onClick={() => {
                  setOpenMain(on ? null : c.id);
                  setOpenSub(null);
                }}
                className={cn(
                  "flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-surface text-left shadow-marketplace transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  on
                    ? "border-primary ring-2 ring-primary"
                    : "border-hairline hover:border-primary/40",
                )}
              >
                <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden bg-surface text-primary">
                  <CategoryArtwork
                    key={c.slug}
                    slug={c.slug}
                    icon={c.icon}
                    customPath={c.image_url}
                    variant="square"
                  />
                </span>
                <span className="flex min-h-11 w-full min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 md:px-3">
                  <span className="min-w-0 flex-1 break-words text-sm font-bold leading-relaxed text-heading md:text-base">
                    {pick(c.name_my, c.name_en)}
                  </span>
                  <ExpandMark open={on} />
                </span>
              </button>
              {index === panelAfter && selected && (
                <section
                  id="category-panel"
                  aria-label={pick(selected.name_my, selected.name_en)}
                  className="col-span-full min-w-0 rounded-2xl border border-hairline bg-surface p-3 shadow-marketplace md:p-4"
                >
                  <div className="mb-2 flex min-w-0 items-center justify-between gap-3">
                    <h2 className="min-w-0 break-words text-lg font-bold leading-relaxed text-heading md:text-xl">
                      {pick(selected.name_my, selected.name_en)}
                    </h2>
                    <SeeAllLink slug={selected.slug} />
                  </div>
                  {subs.length > 0 && (
                    <ScrollRail>
                      {subs.map((s) => {
                        const open = s.id === openSub;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            aria-expanded={open}
                            onClick={() => setOpenSub(open ? null : s.id)}
                            className={cn(
                              "flex w-[calc((100%-1.5rem)/2.6)] shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-surface text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:w-40 md:w-44",
                              open
                                ? "border-primary ring-2 ring-primary"
                                : "border-hairline hover:border-primary/40",
                            )}
                          >
                            <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden bg-primary-soft text-primary">
                              <CategoryArtwork
                                key={s.slug}
                                slug={s.slug}
                                icon={s.icon}
                                customPath={s.image_url}
                                variant="square"
                              />
                            </span>
                            <span className="flex min-h-11 w-full min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5">
                              <span className="min-w-0 flex-1 break-words text-xs font-semibold leading-relaxed text-heading md:text-sm">
                                {pick(s.name_my, s.name_en)}
                              </span>
                              <ExpandMark open={open} />
                            </span>
                          </button>
                        );
                      })}
                    </ScrollRail>
                  )}
                  {sub ? (
                    <CategoryProductRail
                      key={sub.id}
                      title={pick(sub.name_my, sub.name_en)}
                      slug={sub.slug}
                      categoryIds={[sub.id]}
                      onAdd={add}
                    />
                  ) : (
                    subs.length === 0 && (
                      <CategoryProductRail
                        key={selected.id}
                        title={t("search.products")}
                        slug={selected.slug}
                        categoryIds={[selected.id]}
                        onAdd={add}
                      />
                    )
                  )}
                </section>
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
