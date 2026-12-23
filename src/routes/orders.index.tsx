import { GuestOrders, useGuestMode } from "@/components/site/guest-order";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Receipt } from "lucide-react";
import { customerOrders, customerOrderCounts, ORDER_PAGE_SIZE } from "@/lib/customer-shopping";
import { AccountLayout } from "@/components/site/account-layout";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/app-state";
import type { CustomerOrderTab, CustomerOrderChip } from "@/lib/domain/rules";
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

type OrdersSearch = { tab?: "history"; status?: CustomerOrderChip | undefined; page?: number | undefined; q?: string | undefined };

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
      ...((history ? s["status"] === "completed" || s["status"] === "cancelled" : s["status"] === "pending" || s["status"] === "progress")
        ? { status: s["status"] }
        : {}),
      ...(typeof s["q"] === "string" && s["q"].trim() ? { q: s["q"].trim().slice(0, 100) } : {}),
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
  const wide = false;
  const [text, setText] = useState(search.q ?? "");
  useEffect(() => setText(search.q ?? ""), [search.q]);
  const counts = useQuery({ queryKey: ["my-order-counts", session?.user.id, search.tab], enabled: !!session, queryFn: () => customerOrderCounts(session!.user.id, search.tab ?? "active") });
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
    queryKey: ["my-orders", session?.user.id, tab, only, search.q, page, ORDER_PAGE_SIZE],
    enabled: !!session,
    queryFn: ({ signal }) =>
      session ? customerOrders(session.user.id, tab, null, page, signal, { chip: only ?? undefined, q: search.q }) : { rows: [], count: 0 },
  });
  const rows = q.data?.rows ?? [];
  const totalPages = q.data ? Math.ceil(q.data.count / ORDER_PAGE_SIZE) : 0;
  const toPage = (n: number) =>
    show({
      ...(search.tab ? { tab: search.tab } : {}),
      ...(search.status ? { status: search.status } : {}),
      ...(search.q ? { q: search.q } : {}),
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
    <ul className="grid min-w-0 gap-2.5 sm:grid-cols-2 min-[1600px]:grid-cols-3">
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
              total={o.subtotal}
            />
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <AccountLayout>
      <div className="-mt-2 space-y-3">
        <form onSubmit={e => { e.preventDefault(); show({ ...search, q: text.trim() || undefined, page: undefined }); }}><input type="search" aria-label={t("orders.search")} placeholder={t("orders.search")} value={text} onChange={e => setText(e.target.value)} className="h-11 w-full rounded-full border border-hairline bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring" /></form>
        <h1 className="flex items-center gap-2 text-xl font-bold md:text-2xl">
          <Receipt className="size-5 text-primary md:size-6" />
          {t("orders.title")}
        </h1>
        <OrderTabs
          variant="segmented"
          label={t("orders.tabs")}
          value={tab}
          onChange={(id) => show({ ...(id === "history" ? { tab: "history" } : {}), ...(search.q ? { q: search.q } : {}) })}
          tabs={[
            { id: "active", label: t("orders.tab_active") },
            { id: "history", label: t("orders.tab_history") },
          ]}
        />
        <div role="group" aria-label={t("orders.tabs")} className="flex flex-wrap gap-2">{([undefined, ...(tab === "active" ? ["pending", "progress"] : ["completed", "cancelled"])] as (CustomerOrderChip | undefined)[]).map(chip => <button type="button" key={chip ?? "all"} aria-pressed={only === (chip ?? null)} onClick={() => show({ ...search, status: chip, page: undefined })} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${only === (chip ?? null) ? "border-primary bg-primary text-primary-foreground" : "border-hairline bg-card text-heading"}`}>{t(chip === "progress" ? "orders.progress" : chip ? `status.${chip}` : "orders.all")}{counts.isSuccess ? ` (${counts.data[chip ?? "all"] ?? 0})` : ""}</button>)}</div>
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
          <div className="min-w-0">{list}<OrderPager page={page} totalPages={totalPages} busy={q.isFetching} onPage={toPage} />          </div>
        )}
      </div>
    </AccountLayout>
  );
}
