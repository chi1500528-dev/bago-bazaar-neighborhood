import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { CategoryIcon, ErrorBox } from "@/components/site/bits";
import { categoryImage } from "@/lib/category-images";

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
      <h1 className="mb-5 text-xl font-bold">{t("nav.categories")}</h1>
      <div className="grid grid-cols-2 items-stretch gap-3 md:grid-cols-3 lg:grid-cols-4">
        {top.map((c) => {
          const image = categoryImage(c.slug);
          const subs = all.filter((s) => s.parent_id === c.id);
          return (
            <div
              key={c.id}
              className="flex h-full min-w-0 flex-col rounded-2xl border border-hairline bg-surface p-3"
            >
              <Link
                to="/c/$slug"
                params={{ slug: c.slug }}
                className="flex min-h-48 min-w-0 flex-col items-center gap-3 text-center hover:text-primary"
              >
                <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-sage text-primary">
                  {image ? (
                    <img src={image} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <CategoryIcon name={c.icon} className="size-5" />
                  )}
                </span>
                <span className="min-h-14 w-full min-w-0 break-words text-sm font-semibold leading-relaxed [text-wrap:balance]">
                  {pick(c.name_my, c.name_en)}
                </span>
              </Link>
              {subs.length > 0 ? (
                <details className="mt-auto min-w-0 border-t">
                  <summary className="flex min-h-11 cursor-pointer items-center justify-center text-center text-xs font-medium leading-relaxed text-primary">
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
              ) : (
                <div className="mt-auto h-11" aria-hidden />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
