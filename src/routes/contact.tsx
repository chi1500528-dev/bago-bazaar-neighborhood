import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { InfoPage } from "@/components/site/info-page";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/contact") },
      { title: "Contact \u00b7 Bago Market" },
      { name: "description", content: "Find help with Bago Market orders and contact your shop." },
      { property: "og:title", content: "Contact \u00b7 Bago Market" },
      {
        property: "og:description",
        content: "Find help with Bago Market orders and contact your shop.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/contact") }],
  }),
  component: Contact,
});

function Contact() {
  const { t } = useApp();
  return (
    <InfoPage
      title="footer.contact"
      body={["info.contact_order", "shopping.delivery_coverage", "info.support_unavailable"]}
    >
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/orders">{t("orders.title")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/help">{t("footer.help")}</Link>
        </Button>
      </div>
    </InfoPage>
  );
}
