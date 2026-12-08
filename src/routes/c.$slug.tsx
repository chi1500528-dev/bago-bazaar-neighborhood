import { categoryShopsQuery, warm } from "@/lib/queries";
import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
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
      <header className="flex min-w-0 items-center justify-between gap-4 overflow-hidden rounded-2xl border border-hairline bg-primary-soft px-4 py-4 shadow-marketplace md:px-6">
        <h1 className="min-w-0 break-words text-2xl font-bold text-heading md:text-3xl">
          {pick(cat.name_my, cat.name_en)}
        </h1>
        <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl md:h-28 md:w-44">
          <CategoryArtwork
            slug={parent?.slug ?? cat.slug}
            icon={cat.icon}
            customPath={cat.image_url}
          />
        </span>
      </header>
      {subs.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {parent && (
            <Link
              to="/c/$slug"
              params={{ slug: parent.slug }}
              className={cn(
                "inline-flex min-h-11 max-w-full items-center rounded-full border px-4 py-2 text-sm leading-relaxed",
                cat.id === parent.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-hairline bg-surface hover:border-primary",
              )}
            >
              {t("filter.all")}
            </Link>
          )}
          {subs.map((s) => (
            <Link
              key={s.id}
              to="/c/$slug"
              params={{ slug: s.slug }}
              className={cn(
                "inline-flex min-h-11 max-w-full items-center rounded-full border px-4 py-2 text-sm leading-relaxed",
                s.id === cat.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-hairline bg-surface hover:border-primary",
              )}
            >
              {pick(s.name_my, s.name_en)}
            </Link>
          ))}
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
        <ProductBrowser key={cat.id} categoryIds={ids} emptyAction={browseCategories} />
      </Section>
    </div>
  );
}
