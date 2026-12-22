import { feedSearch } from "@/lib/domain/mobile-home";
import { bannerQuery } from "@/lib/home-feed";
import { catalogQuery, CATALOG_WIDE_PAGE_SIZE } from "@/lib/catalog";
import { MobileHome, DesktopHome } from "@/components/site/mobile-home";
import { useMediaQuery } from "@/hooks/use-media-query";
import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { categoriesQuery, promosQuery, warm } from "@/lib/queries";

export const Route = createFileRoute("/")({
  validateSearch: feedSearch,
  head: () => ({
    meta: [
      { property: "og:url", content: siteUrl("/") },
      { title: "Bago Market · ပဲခူးဈေး — ပဲခူးမြို့ရဲ့ ဈေးဆိုင်စုံ" },
      {
        name: "description",
        content: "Shop food, groceries, fashion and more from local shops in Bago City, Myanmar.",
      },
      { property: "og:title", content: "Bago Market · ပဲခူးဈေး" },
      {
        property: "og:description",
        content: "Every shop in Bago, every product you need — in Myanmar and English.",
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
      qc.prefetchQuery(bannerQuery),
      qc.prefetchInfiniteQuery(catalogQuery({}, undefined, "relevance", CATALOG_WIDE_PAGE_SIZE)),
    ]),
  component: Home,
});

function Home() {
  const mobile = useMediaQuery("(max-width: 767px)");
  const search = Route.useSearch();
  return mobile ? <MobileHome {...search} /> : <DesktopHome {...search} />;
}
