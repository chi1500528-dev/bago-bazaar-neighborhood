import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { ErrorBox } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { ChevronRight, LayoutGrid } from "lucide-react";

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

function Categories() {
  const { t, pick } = useApp();
  const q = useQuery(categoriesQuery);
  if (q.isError)
    return (
      <div className="py-8">
        <ErrorBox onRetry={() => q.refetch()} />
      </div>
    );
  const all = q.data ?? [];
  const top = all.filter((c) => !c.parent_id);
  return (
    <div className="py-6">
      <header className="mb-5 flex items-center gap-4 border-b border-hairline bg-primary-soft px-4 py-5 md:px-6 md:py-6">
        <LayoutGrid aria-hidden className="size-8 shrink-0 text-primary" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-primary md:text-3xl">{t("nav.categories")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("categories.browse")}</p>
        </div>
      </header>
      {q.isLoading && (
        <div className="grid gap-3 md:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-muted md:h-48" />
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-3 lg:grid-cols-4">
        {top.map((c) => {
          const subs = all.filter((s) => s.parent_id === c.id);
          return (
            <div
              key={c.id}
              className="min-w-0 overflow-hidden rounded-xl border border-hairline bg-surface shadow-soft"
            >
              <Link
                to="/c/$slug"
                params={{ slug: c.slug }}
                className="group flex min-w-0 items-center gap-3 p-3 hover:text-primary md:flex-col md:items-stretch md:gap-0 md:p-0"
              >
                <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-sage text-primary md:hidden">
                  <CategoryArtwork
                    key={c.slug}
                    slug={c.slug}
                    icon={c.icon}
                    customPath={c.image_url}
                  />
                </span>
                <span className="hidden aspect-[3/2] w-full place-items-center overflow-hidden bg-surface text-primary md:grid">
                  <CategoryArtwork
                    slug={c.slug}
                    icon={c.icon}
                    customPath={c.image_url}
                    variant="small"
                  />
                </span>
                <span className="flex min-w-0 flex-1 items-center justify-between gap-2 md:p-4">
                  <span className="min-w-0 break-words text-sm font-semibold leading-relaxed md:text-base">
                    {pick(c.name_my, c.name_en)}
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-primary" />
                </span>
              </Link>
              {subs.length > 0 ? (
                <details className="min-w-0 border-t">
                  <summary className="min-h-11 cursor-pointer px-4 py-2 text-xs font-medium leading-relaxed text-primary">
                    {t("categories.subcategories")}
                  </summary>
                  <div className="flex min-w-0 flex-col">
                    {subs.map((sub) => (
                      <Link
                        key={sub.id}
                        to="/c/$slug"
                        params={{ slug: sub.slug }}
                        className="flex min-h-11 min-w-0 items-center justify-center border-t py-2 text-center text-xs leading-relaxed hover:text-primary"
                      >
                        {pick(sub.name_my, sub.name_en)}
                      </Link>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
