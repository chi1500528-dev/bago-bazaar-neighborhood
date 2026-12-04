import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { InfoPage } from "@/components/site/info-page";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/about") },
      { title: "About Bago Market" },
      {
        name: "description",
        content: "Learn about Bago Market and its shops in Bago City.",
      },
      { property: "og:title", content: "About Bago Market" },
      {
        property: "og:description",
        content: "Learn about Bago Market and its shops in Bago City.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/about") }],
  }),
  component: () => (
    <InfoPage
      title="info.about_title"
      body={["info.about_shops", "info.shop_approval", "shopping.delivery_coverage"]}
    />
  ),
});
