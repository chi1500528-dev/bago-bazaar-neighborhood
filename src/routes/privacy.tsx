import { siteUrl } from "@/lib/site";
import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/info-page";
import { privacy } from "@/lib/i18n/legal";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/privacy") },
      { title: "Privacy \u00b7 Bago Market" },
      { name: "description", content: "How Bago Market handles your personal information." },
      { property: "og:title", content: "Privacy \u00b7 Bago Market" },
      { property: "og:description", content: "How Bago Market handles your personal information." },
    ],
    links: [{ rel: "canonical", href: siteUrl("/privacy") }],
  }),
  component: () => <LegalPage copy={privacy} draft />,
});
