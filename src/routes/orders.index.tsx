import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Receipt, Store, Truck } from "lucide-react";
import { customerOrders, ORDER_PAGE_SIZE, type OrderFilter } from "@/lib/customer-shopping";
import { AccountLayout } from "@/components/site/account-layout";
import { Button } from "@/components/ui/button";
import type { TKey } from "@/lib/i18n/dict";
import { useApp } from "@/lib/app-state";
import { formatMMK } from "@/lib/domain/rules";
import { EmptyState, StatusBadge } from "@/components/site/bits";
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/orders/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "My orders · Bago Market" },
      { name: "description", content: "Track your Bago Market orders." },
      { property: "og:title", content: "My orders · Bago Market" },
      { property: "og:description", content: "See the status of your orders." },
    ],
  }),
  component: () => (
    <RequireAuth>
      <Orders />
    </RequireAuth>
  ),
});

function Orders() {
  const { t, lang, session } = useApp();
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["my-orders", session?.user.id, filter, page, ORDER_PAGE_SIZE],
    enabled: !!session,
    queryFn: ({ signal }) =>
      session ? customerOrders(session.user.id, filter, page, signal) : { rows: [], count: 0 },
  });
  const filters: [OrderFilter, TKey][] = [
    ["all", "orders.all"],
    ["pending", "status.pending"],
    ["confirmed", "status.confirmed"],
    ["progress", "orders.progress"],
    ["completed", "status.completed"],
    ["cancelled", "status.cancelled"],
  ];
  return (
    <AccountLayout>
      <div className="space-y-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Receipt className="size-6 text-primary" />
          {t("orders.title")}
        </h1>
        <div className="flex flex-wrap gap-2">
          {filters.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "default" : "outline"}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setPage(0);
              }}
            >
              {t(label)}
            </Button>
          ))}
        </div>
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : q.isError ? (
          <div role="alert">
            <p>{t("err.generic")}</p>
            <Button variant="outline" onClick={() => q.refetch()}>
              {t("shopping.retry")}
            </Button>
          </div>
        ) : !q.data?.rows.length ? (
          <EmptyState text={t("orders.empty")} />
        ) : (
          <ul className="space-y-3">
            {q.data.rows.map((o) => (
              <li key={o.id} className="rounded-lg border bg-card">
                <Link
                  to="/orders/$id"
                  params={{ id: o.id }}
                  className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-muted/50"
                >
                  <div>
                    <p className="font-bold">{t("orders.number", { n: o.order_no })}</p>
                    <p className="text-sm text-muted-foreground">{o.shops?.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(o.created_at).toLocaleDateString(lang === "my" ? "my-MM" : "en-GB")}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      {o.delivery_method === "delivery" ? (
                        <Truck className="size-3" />
                      ) : (
                        <Store className="size-3" />
                      )}
                      {t(
                        o.delivery_method === "delivery" ? "checkout.delivery" : "checkout.pickup",
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-bold text-price">{formatMMK(o.total, lang)}</span>
                    <StatusBadge status={o.status} />
                    <ArrowRight className="size-4 text-primary" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {!!q.data?.count && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label={t("shopping.previous")}
              disabled={page === 0 || q.isFetching}
              onClick={() => setPage(page - 1)}
            >
              <ArrowLeft className="size-4" />
            </Button>
            <span className="text-sm">
              {t("orders.page", { n: page + 1, total: Math.ceil(q.data.count / ORDER_PAGE_SIZE) })}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("shopping.next")}
              disabled={(page + 1) * ORDER_PAGE_SIZE >= q.data.count || q.isFetching}
              onClick={() => setPage(page + 1)}
            >
              <ArrowRight className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </AccountLayout>
  );
}
