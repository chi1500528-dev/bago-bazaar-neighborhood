import { CalendarDays } from "lucide-react";
import { useApp } from "@/lib/app-state";
import type { HistoryStatus, MerchantOrderTab } from "@/lib/domain/rules";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorBox, StatusBadge } from "./bits";
import {
  OrderTabs,
  HistoryStatusFilter,
  OrderCardBody,
  orderCardClass,
  orderPaneClass,
  OrderPager,
} from "./order-list";
export function ShopOrdersScreen({
  active,
  today,
  setToday,
  only,
  show,
  page,
  totalPages,
  counts,
  q,
  rows,
  wide,
  picked,
  setPicked,
  detail,
  canView = true,
}: {
  active: MerchantOrderTab;
  today: boolean;
  setToday: (v: boolean) => void;
  only: HistoryStatus | null;
  show: (v: { tab?: MerchantOrderTab; only?: HistoryStatus | null; page?: number }) => void;
  page: number;
  totalPages: number | undefined;
  counts: Partial<Record<MerchantOrderTab, number>> | undefined;
  q: { isPending: boolean; isFetching: boolean; isError: boolean; refetch: () => unknown };
  rows: {
    id: string;
    order_no: number;
    recipient_name?: string | null;
    customer_id?: string | null;
    guest?: boolean;
    status: string;
    delivery_method: string;
    created_at?: string;
    total?: number;
  }[];
  wide: boolean;
  picked: string | null;
  setPicked: (s: string | null) => void;
  detail: (id: string, embedded: boolean) => React.ReactNode;
  canView?: boolean;
}) {
  const { t } = useApp();
  const emptyText = t(
    active === "new"
      ? "orders.none_new"
      : active === "progress"
        ? "orders.none_progress"
        : today
          ? "orders.empty_today"
          : "orders.no_history",
  );
  const settling = totalPages !== undefined && page >= Math.max(totalPages, 1);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 md:gap-3">
        <h2 className="hidden min-w-0 text-xl font-bold text-heading md:block md:text-2xl">
          {t("merchant.orders")}
        </h2>
        {canView && (
          <button
            type="button"
            aria-pressed={today}
            aria-label={t("orders.today_only")}
            onClick={() => {
              setToday(!today);
              show({});
            }}
            className={`inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 rounded-xl border md:px-3 text-sm ${today ? "border-primary bg-primary text-primary-foreground md:bg-primary/10 md:text-primary" : "border-hairline bg-card"}`}
          >
            <CalendarDays aria-hidden className="size-4" />
            <span className="hidden md:inline">{t("rep.today")}</span>
          </button>
        )}
        <div className="order-first min-w-0 md:order-last md:col-span-2 max-md:[&_button]:px-0.5 max-md:[&_button]:text-xs max-md:[&_button]:flex-wrap max-md:[&_button]:gap-0.5">
          <OrderTabs
            variant="underline"
            label={t("orders.tabs")}
            value={active}
            onChange={(id) => show({ tab: id })}
            tabs={[
              { id: "new", label: t("orders.tab_new"), count: counts?.new },
              {
                id: "progress",
                label: t("orders.progress"),
                count: today ? counts?.progress : undefined,
              },
              ...(canView
                ? [
                    {
                      id: "history" as const,
                      label: t("orders.tab_history"),
                      count: today ? counts?.history : undefined,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>
      {active === "history" && (
        <HistoryStatusFilter value={only} onChange={(status) => show({ only: status })} />
      )}
      {q.isPending || settling ? (
        <p className="py-8 text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : q.isError ? (
        <ErrorBox onRetry={() => q.refetch()} />
      ) : !rows.length && !(wide && picked) ? (
        <EmptyState text={emptyText} />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start lg:gap-4">
          <div className="min-w-0">
            {rows.length ? (
              <ul className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                {rows.map((o) => (
                  <li key={o.id} className="min-w-0">
                    <button
                      type="button"
                      aria-current={wide && picked === o.id ? "true" : undefined}
                      onClick={() => setPicked(o.id)}
                      className={orderCardClass(wide && picked === o.id)}
                    >
                      {(o.guest || o.customer_id === null) && (
                        <span className="text-xs font-semibold text-primary">
                          {t("guest.label")}
                        </span>
                      )}
                      {o.created_at != null && o.total != null ? (
                        <OrderCardBody
                          orderNo={o.order_no}
                          name={o.recipient_name}
                          status={o.status}
                          delivery={o.delivery_method === "delivery"}
                          createdAt={o.created_at}
                          total={o.total}
                        />
                      ) : (
                        <>
                          <b>{t("orders.number", { n: o.order_no })}</b>
                          <StatusBadge status={o.status} />
                        </>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState text={emptyText} />
            )}
            {!!totalPages && (
              <OrderPager
                page={page}
                totalPages={totalPages}
                busy={q.isFetching}
                onPage={(n) => show({ page: n })}
              />
            )}
          </div>
          {wide && (
            <div className={orderPaneClass}>
              {picked ? (
                detail(picked, true)
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {t("orders.pick")}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      <Dialog open={!wide && !!picked} onOpenChange={(o) => !o && setPicked(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="sr-only">{t("merchant.orders")}</DialogTitle>
          </DialogHeader>
          {!wide && picked && detail(picked, false)}
        </DialogContent>
      </Dialog>
    </div>
  );
}
