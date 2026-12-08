import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { ErrorBox } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { LayoutGrid } from "lucide-react";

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
          <h1 className="text-2xl font-bold text-heading md:text-3xl">{t("nav.categories")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("categories.browse")}</p>
        </div>
      </header>
      {q.isLoading && (
        <div
          className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4"
          aria-busy="true"
        >
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
        {top.map((c) => {
          const subs = all.filter((s) => s.parent_id === c.id);
          return (
            <div
              key={c.id}
              className="min-w-0 overflow-hidden rounded-2xl border border-hairline bg-surface shadow-marketplace"
            >
              <Link
                to="/c/$slug"
                params={{ slug: c.slug }}
                className="group flex min-w-0 flex-col hover:text-primary"
              >
                <span className="flex min-h-[3lh] min-w-0 items-start px-3 pb-2 pt-3 md:min-h-[2lh] text-sm font-bold leading-relaxed text-heading group-hover:text-primary md:px-4 md:pt-4 md:text-base">
                  <span className="min-w-0 break-words">{pick(c.name_my, c.name_en)}</span>
                </span>
                <span className="grid aspect-square w-full place-items-center overflow-hidden bg-surface text-primary">
                  <CategoryArtwork
                    key={c.slug}
                    slug={c.slug}
                    icon={c.icon}
                    customPath={c.image_url}
                    variant="square"
                  />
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
