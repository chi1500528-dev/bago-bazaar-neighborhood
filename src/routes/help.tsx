import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { InfoPage } from "@/components/site/info-page";

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/help") },
      { title: "Help & FAQ \u00b7 Bago Market" },
      {
        name: "description",
        content: "Answers to common questions about shopping and selling on Bago Market.",
      },
      { property: "og:title", content: "Help & FAQ \u00b7 Bago Market" },
      {
        property: "og:description",
        content: "Answers to common questions about shopping and selling on Bago Market.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/help") }],
  }),
  component: () => (
    <InfoPage
      title="info.help_title"
      body={[
        "info.one_shop",
        "shopping.delivery_coverage",
        "cart.delivery_fee_note",
        "checkout.payment_cod",
        "info.pickup_help",
        "info.contact_order",
        "info.account_help",
        "info.open_shop",
      ]}
    />
  ),
});
