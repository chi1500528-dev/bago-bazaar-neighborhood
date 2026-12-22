import { GuestOrders, useGuestMode } from "@/components/site/guest-order";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Receipt } from "lucide-react";
import { customerOrders, ORDER_PAGE_SIZE } from "@/lib/customer-shopping";
import { AccountLayout } from "@/components/site/account-layout";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/app-state";
import type { CustomerOrderTab, HistoryStatus } from "@/lib/domain/rules";
import { EmptyState } from "@/components/site/bits";
import { RequireAuth } from "@/components/site/shell";
import { OrderDetail } from "@/components/site/order-detail";
import {
  HistoryStatusFilter,
  ORDER_SPLIT_QUERY,
  OrderCardBody,
  OrderPager,
  OrderTabs,
  orderCardClass,
  orderPaneClass,
} from "@/components/site/order-list";
import { useMediaQuery } from "@/hooks/use-media-query";

type OrdersSearch = { tab?: "history"; status?: HistoryStatus; page?: number };

export const Route = createFileRoute("/orders/")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "My orders · Bago Market" },
      { name: "description", content: "Track your Bago Market orders." },
      { property: "og:title", content: "My orders · Bago Market" },
      { property: "og:description", content: "See the status of your orders." },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): OrdersSearch => {
    const history = s["tab"] === "history";
    const page = Number(s["page"]);
    return {
      ...(history ? { tab: "history" as const } : {}),
      ...(history && (s["status"] === "completed" || s["status"] === "cancelled")
        ? { status: s["status"] }
        : {}),
      ...(Number.isInteger(page) && page > 1 ? { page } : {}),
    };
  },
  component: Entry,
});
function Entry() {
  const { session, authReady } = useApp();
  const guest = authReady && !session;
  const mode = useGuestMode(guest);
  if (guest && mode === null) return null;
  if (guest && (mode === "open" || mode === "tracking")) return <GuestOrders />;
  return (
    <RequireAuth>
      <Orders />
    </RequireAuth>
  );
}

function Orders() {
  const { t, session } = useApp();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const wide = useMediaQuery(ORDER_SPLIT_QUERY);
  const tab: CustomerOrderTab = search.tab ?? "active";
  const only = search.status ?? null;
  const page = (search.page ?? 1) - 1;
  // The open order belongs to the list it was picked from, so changing the tab, filter or
  // page can never leave another list's order beside the new one.
  const listKey = `${tab}|${only ?? ""}|${page}`;
  const [pick, setPick] = useState<{ list: string; id: string } | null>(null);
  const picked = pick?.list === listKey ? pick.id : null;
  const setPicked = (id: string) => setPick({ list: listKey, id });
  // Tabs, the History filter and the page live in the address so Back restores them.
  const show = (next: OrdersSearch) => void navigate({ to: ".", search: next, replace: true });
  const q = useQuery({
    queryKey: ["my-orders", session?.user.id, tab, only, page, ORDER_PAGE_SIZE],
    enabled: !!session,
    queryFn: ({ signal }) =>
      session ? customerOrders(session.user.id, tab, only, page, signal) : { rows: [], count: 0 },
  });
  const rows = q.data?.rows ?? [];
  const totalPages = q.data ? Math.ceil(q.data.count / ORDER_PAGE_SIZE) : 0;
  const toPage = (n: number) =>
    show({
      ...(search.tab ? { tab: search.tab } : {}),
      ...(search.status ? { status: search.status } : {}),
      ...(n > 0 ? { page: n + 1 } : {}),
    });
  const overshoot = !!q.data && page > 0 && page >= Math.max(totalPages, 1);
  useEffect(() => {
    if (overshoot) toPage(Math.max(totalPages - 1, 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overshoot, totalPages]);
  const first = rows[0]?.id;
  useEffect(() => {
    if (wide && !picked && first) setPick({ list: listKey, id: first });
  }, [wide, picked, first, listKey]);
  const list = (
    <ul className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
      {rows.map((o) => (
        <li key={o.id} className="min-w-0">
          <Link
            to="/orders/$id"
            params={{ id: o.id }}
            search={{ back: "list", ...search }}
            aria-current={wide && picked === o.id ? "true" : undefined}
            onClick={(e) => {
              if (!wide || e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              setPicked(o.id);
            }}
            className={orderCardClass(wide && picked === o.id)}
          >
            <OrderCardBody
              orderNo={o.order_no}
              name={o.shops?.name}
              status={o.status}
              delivery={o.delivery_method === "delivery"}
              createdAt={o.created_at}
              total={o.total}
            />
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <AccountLayout>
      <div className="-mt-2 space-y-3">
        <h1 className="flex items-center gap-2 text-xl font-bold md:text-2xl">
          <Receipt className="size-5 text-primary md:size-6" />
          {t("orders.title")}
        </h1>
        <OrderTabs
          variant="segmented"
          label={t("orders.tabs")}
          value={tab}
          onChange={(id) => show(id === "history" ? { tab: "history" } : {})}
          tabs={[
            { id: "active", label: t("orders.tab_active") },
            { id: "history", label: t("orders.tab_history") },
          ]}
        />
        {tab === "history" && (
          <HistoryStatusFilter
            value={only}
            onChange={(status) => show({ tab: "history", ...(status ? { status } : {}) })}
          />
        )}
        {q.isLoading || overshoot ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : q.isError ? (
          <div role="alert">
            <p>{t("err.generic")}</p>
            <Button variant="outline" onClick={() => q.refetch()}>
              {t("shopping.retry")}
            </Button>
          </div>
        ) : !rows.length && !(wide && picked) ? (
          tab === "active" ? (
            <EmptyState
              text={t("orders.no_active")}
              action={
                <Button variant="outline" onClick={() => show({ tab: "history" })}>
                  {t("orders.open_history")}
                </Button>
              }
            />
          ) : (
            <EmptyState text={t("orders.no_history")} />
          )
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-4">
            <div className="min-w-0">
              {rows.length ? (
                list
              ) : (
                <EmptyState text={t(tab === "active" ? "orders.no_active" : "orders.no_history")} />
              )}
              <OrderPager page={page} totalPages={totalPages} busy={q.isFetching} onPage={toPage} />
            </div>
            {wide && (
              <div className={orderPaneClass}>
                {picked ? (
                  <OrderDetail key={picked} id={picked} as="customer" embedded />
                ) : (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("orders.pick")}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </AccountLayout>
  );
}
