import { categoryShopsQuery, warm } from "@/lib/queries";
import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { catalogQuery } from "@/lib/catalog";
import { ScrollRail } from "@/components/site/scroll-rail";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { EmptyState, ErrorBox, Section } from "@/components/site/bits";
import { CategoryArtwork } from "@/components/site/artwork";
import { ShopCard } from "@/components/site/cards";
import { ProductBrowser } from "@/components/site/browser";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/c/$slug")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl(`/c/${params.slug}`) },
      { title: "Shop by category · Bago Market" },
      { name: "description", content: "Products and shops in this category on Bago Market." },
      { property: "og:title", content: "Shop by category · Bago Market" },
      {
        property: "og:description",
        content: "Browse products and shops by category across Bago Region.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl(`/c/${params.slug}`) }],
  }),
  loader: ({ params, context: { queryClient: qc } }) =>
    warm([
      qc.fetchQuery(categoriesQuery).then((all) => {
        const cat = all.find((c) => c.slug === params.slug);
        const parentId = cat?.parent_id ?? cat?.id;
        return parentId ? qc.prefetchQuery(categoryShopsQuery(parentId)) : undefined;
      }),
    ]),
  component: CategoryPage,
});

function CategoryPage() {
  const { slug } = Route.useParams();
  const { t, pick } = useApp();
  const cats = useQuery(categoriesQuery);
  const all = cats.data ?? [];
  const cat = all.find((c) => c.slug === slug);
  const parent = cat?.parent_id ? all.find((c) => c.id === cat.parent_id) : cat;
  const subs = parent ? all.filter((c) => c.parent_id === parent.id) : [];
  const ids = cat ? [cat.id, ...all.filter((c) => c.parent_id === cat.id).map((c) => c.id)] : [];

  const shops = useQuery(categoryShopsQuery(parent?.id));
  // Same first page ProductBrowser reads; tells "no products at all" from "filtered to none".
  const probe = useInfiniteQuery({
    ...catalogQuery({ categoryIds: ids }),
    enabled: ids.length > 0,
  });
  const noProducts = probe.isSuccess && (probe.data.pages[0]?.length ?? 0) === 0;
  const browseCategories = (
    <Button variant="outline" asChild>
      <Link to="/categories">{t("nav.categories")}</Link>
    </Button>
  );

  if (cats.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (cats.isError) return <ErrorBox onRetry={() => cats.refetch()} />;
  if (!cat)
    return (
      <div className="py-10">
        <EmptyState text={t("categories.unavailable")} action={browseCategories} />
      </div>
    );

  return (
    <div className="py-6">
      <nav className="mb-2 text-xs text-muted-foreground">
        <Link to="/categories" className="hover:underline">
          {t("nav.categories")}
        </Link>
        {cat.parent_id && parent && (
          <>
            {" "}
            /{" "}
            <Link to="/c/$slug" params={{ slug: parent.slug }} className="hover:underline">
              {pick(parent.name_my, parent.name_en)}
            </Link>
          </>
        )}
      </nav>
      <header className="min-w-0 overflow-hidden rounded-2xl border border-hairline bg-surface shadow-marketplace">
        <span className="grid h-36 w-full place-items-center overflow-hidden bg-primary-soft text-primary sm:h-44 md:h-56">
          <CategoryArtwork
            slug={parent?.slug ?? cat.slug}
            icon={cat.icon}
            customPath={cat.image_url ?? parent?.image_url ?? null}
            variant="square"
          />
        </span>
        <h1 className="min-w-0 break-words border-t border-hairline px-4 py-2.5 text-xl font-bold leading-relaxed text-heading md:px-5 md:text-2xl">
          {pick(cat.name_my, cat.name_en)}
        </h1>
      </header>
      {subs.length > 0 && parent && (
        <div className="mt-3">
          <ScrollRail>
            {[parent, ...subs].map((s) => {
              const on = s.id === cat.id;
              return (
                <Link
                  key={s.id}
                  to="/c/$slug"
                  params={{ slug: s.slug }}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex w-[calc((100%-1.5rem)/3.3)] shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-surface transition-colors sm:w-32 md:w-40",
                    on
                      ? "border-primary ring-2 ring-primary"
                      : "border-hairline hover:border-primary/40",
                  )}
                >
                  <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden bg-primary-soft text-primary">
                    <CategoryArtwork
                      slug={s.slug}
                      icon={s.icon}
                      customPath={s.image_url}
                      variant="square"
                    />
                  </span>
                  <span className="flex min-h-11 items-center justify-center px-2 py-1.5 text-center text-xs font-semibold leading-relaxed text-heading md:text-sm">
                    <span className="min-w-0 break-words">
                      {s.id === parent.id ? t("filter.all") : pick(s.name_my, s.name_en)}
                    </span>
                  </span>
                </Link>
              );
            })}
          </ScrollRail>
        </div>
      )}
      {(shops.isError || (shops.data?.length ?? 0) > 0) && (
        <Section variant="marketplace" title={t("search.shops")}>
          {shops.isError && <ErrorBox onRetry={() => shops.refetch()} />}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(shops.data ?? []).map((s) => (
              <ShopCard key={s.id} s={s} />
            ))}
          </div>
        </Section>
      )}
      <Section variant="marketplace" title={t("search.products")}>
        {noProducts ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-hairline bg-surface px-4 py-6 text-center text-sm text-muted-foreground">
            <p>{t("categories.empty_products")}</p>
            {browseCategories}
          </div>
        ) : (
          <ProductBrowser key={cat.id} categoryIds={ids} emptyAction={browseCategories} />
        )}
      </Section>
    </div>
  );
}
