import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/site/shell";
import { AccountLayout } from "@/components/site/account-layout";
import { OrderDetail } from "@/components/site/order-detail";

export const Route = createFileRoute("/orders/$id")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Order status · Bago Market" },
      { name: "description", content: "Live status of your Bago Market order." },
      { property: "og:title", content: "Order status · Bago Market" },
      { property: "og:description", content: "Track your order." },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { back?: "list" } =>
    s["back"] === "list" ? { back: "list" } : {},
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  const { back } = Route.useSearch();
  return (
    <RequireAuth>
      <AccountLayout>
        <OrderDetail key={id} id={id} as="customer" backToList={back === "list"} />
      </AccountLayout>
    </RequireAuth>
  );
}
