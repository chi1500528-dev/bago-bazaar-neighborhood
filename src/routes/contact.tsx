import { siteUrl } from "@/lib/site";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SupportEmailLink } from "@/components/site/info-page";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: siteUrl("/contact") },
      { title: "Contact \u00b7 Bago Market" },
      {
        name: "description",
        content: "Email Bago Market Support, or ask the shop about products, delivery and pickup.",
      },
      { property: "og:title", content: "Contact \u00b7 Bago Market" },
      {
        property: "og:description",
        content: "Email Bago Market Support, or ask the shop about products, delivery and pickup.",
      },
    ],
    links: [{ rel: "canonical", href: siteUrl("/contact") }],
  }),
  component: Contact,
});

function Contact() {
  const { t } = useApp();
  return (
    <article className="surface mx-auto my-6 max-w-2xl space-y-5 p-5 shadow-marketplace md:my-8 md:p-8">
      <h1 className="text-2xl font-bold text-heading">{t("footer.contact")}</h1>
      <section className="space-y-2">
        <h2 className="text-lg font-bold leading-relaxed text-heading">
          {t("contact.support_title")}
        </h2>
        <p className="leading-relaxed text-muted-foreground">{t("contact.support_body")}</p>
        <SupportEmailLink />
      </section>
      <section className="space-y-2 border-t pt-4">
        <h2 className="text-lg font-bold leading-relaxed text-heading">
          {t("contact.shop_title")}
        </h2>
        <p className="leading-relaxed text-muted-foreground">{t("contact.shop_body")}</p>
        <p className="leading-relaxed text-muted-foreground">{t("info.contact_order")}</p>
        <p className="leading-relaxed text-muted-foreground">{t("shopping.delivery_coverage")}</p>
      </section>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/orders">{t("orders.title")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/help">{t("footer.help")}</Link>
        </Button>
      </div>
    </article>
  );
}
