import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, Receipt, Store, Truck } from "lucide-react";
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
          <ul className="grid gap-2.5 md:grid-cols-2">
            {q.data.rows.map((o) => {
              const delivery = o.delivery_method === "delivery";
              const Icon = delivery ? Truck : Store;
              return (
                <li key={o.id}>
                  <Link
                    to="/orders/$id"
                    params={{ id: o.id }}
                    className={`group flex h-full flex-col gap-2.5 rounded-2xl border bg-card p-3.5 shadow-marketplace transition-colors hover:border-primary/50 ${o.status === "pending" ? "border-gold/70" : "border-hairline"}`}
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold tabular-nums text-heading">
                          {t("orders.number", { n: o.order_no })}
                        </p>
                        <p className="truncate text-sm leading-relaxed">{o.shops?.name}</p>
                      </div>
                      <StatusBadge status={o.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 font-medium text-primary">
                        <Icon className="size-3.5 shrink-0" aria-hidden />
                        {t(delivery ? "checkout.delivery" : "checkout.pickup")}
                      </span>
                      <span className="tabular-nums">
                        {new Date(o.created_at).toLocaleString(lang === "my" ? "my-MM" : "en-GB", {
                          timeZone: "Asia/Yangon",
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                      <span className="text-base font-semibold tabular-nums text-price">
                        {formatMMK(o.total, lang)}
                      </span>
                      <span className="inline-flex min-h-9 items-center gap-0.5 text-sm font-medium text-primary">
                        {t("merchant.order_open")}
                        <ChevronRight className="size-4" aria-hidden />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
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
