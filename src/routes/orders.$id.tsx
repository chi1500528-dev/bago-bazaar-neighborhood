import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/site/shell";
import { AccountLayout } from "@/components/site/account-layout";
import { OrderDetail } from "@/components/site/order-detail";
import type { CustomerOrderChip } from "@/lib/domain/rules";

/** `back=list` carries the list's tab, History filter and page so Back can always restore them. */
type DetailSearch = { back?: "list"; tab?: "history"; status?: CustomerOrderChip | undefined; page?: number | undefined; q?: string | undefined };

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
  validateSearch: (s: Record<string, unknown>): DetailSearch => {
    if (s["back"] !== "list") return {};
    const history = s["tab"] === "history";
    const page = Number(s["page"]);
    return {
      back: "list",
      ...(history ? { tab: "history" as const } : {}),
      ...((history ? s["status"] === "completed" || s["status"] === "cancelled" : s["status"] === "pending" || s["status"] === "progress")
        ? { status: s["status"] as CustomerOrderChip }
        : {}),
      ...(typeof s["q"] === "string" && s["q"].trim() ? { q: s["q"].trim().slice(0, 100) } : {}),
      ...(Number.isInteger(page) && page > 1 ? { page } : {}),
    };
  },
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  const { back, ...list } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RequireAuth>
      <AccountLayout>
        <OrderDetail
          key={id}
          id={id}
          as="customer"
          backToList={back === "list"}
          backFallback={() => void navigate({ to: "/orders", search: list, replace: true })}
        />
      </AccountLayout>
    </RequireAuth>
  );
}
