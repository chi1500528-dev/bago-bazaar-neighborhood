import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/info-page";
import { terms } from "@/lib/i18n/legal";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/terms") },
      { title: "Terms \u00b7 Bago Market" },
      { name: "description", content: "Terms of use for Bago Market." },
      { property: "og:title", content: "Terms \u00b7 Bago Market" },
      { property: "og:description", content: "Terms of use for Bago Market." },
    ],
    links: [{ rel: "canonical", href: siteUrl("/terms") }],
  }),
  component: () => <LegalPage copy={terms} draft />,
});
