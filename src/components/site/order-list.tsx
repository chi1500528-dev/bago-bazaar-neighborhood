import { ShopGlyph } from "@/components/site/shopping-icon";
import { orderTime } from "@/lib/order-events";
import { ArrowLeft, ArrowRight, ChevronRight, Truck } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { formatMMK, HISTORY_STATUSES, type HistoryStatus, customerStatus, customerProgress } from "@/lib/domain/rules";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "./bits";

/** Width from which an order list shows the selected order beside it. */
export const ORDER_SPLIT_QUERY = "(min-width: 1024px)";

export function OrderTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  variant,
}: {
  label: string;
  tabs: { id: T; label: string; count?: number | undefined }[];
  value: T;
  onChange: (id: T) => void;
  variant: "underline" | "segmented";
}) {
  const underline = variant === "underline";
  return (
    <div
      role="group"
      aria-label={label}
      className={
        underline
          ? "flex min-w-0 border-b border-hairline"
          : "grid min-w-0 auto-cols-fr grid-flow-col overflow-hidden rounded-xl border border-hairline bg-card sm:w-80"
      }
    >
      {tabs.map((x) => {
        const on = x.id === value;
        return (
          <button
            key={x.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(x.id)}
            className={
              underline
                ? `-mb-px inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 px-2 text-sm leading-snug sm:flex-none sm:px-5 ${on ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`
                : `inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 px-3 text-sm font-medium leading-snug ${on ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`
            }
          >
            <span className="min-w-0 wrap-anywhere">{x.label}</span>
            {!!x.count && (
              <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold tabular-nums text-primary-foreground">
                {x.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Narrows History to completed or cancelled orders. */
export function HistoryStatusFilter({
  value,
  onChange,
}: {
  value: HistoryStatus | null;
  onChange: (value: HistoryStatus | null) => void;
}) {
  const { t } = useApp();
  return (
    <div role="group" aria-label={t("orders.tab_history")} className="flex flex-wrap gap-2">
      {[null, ...HISTORY_STATUSES].map((s) => (
        <button
          key={s ?? "all"}
          type="button"
          aria-pressed={value === s}
          onClick={() => onChange(s)}
          className={`min-h-9 rounded-full border px-3 text-sm ${value === s ? "border-primary bg-primary/10 font-medium text-primary" : "border-hairline bg-card"}`}
        >
          {t(s ? `status.${s}` : "orders.all")}
        </button>
      ))}
    </div>
  );
}

export function orderCardClass(selected: boolean) {
  return `group flex h-full w-full flex-col gap-2 rounded-2xl border bg-card p-3.5 text-left shadow-marketplace transition-colors hover:border-primary/50 focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring ${selected ? "border-primary ring-1 ring-primary" : "border-hairline"}`;
}

export function OrderCardBody({
  expanded = false,
  customer = false,
  orderNo,
  name,
  status,
  delivery,
  createdAt,
  total,
}: {
  expanded?: boolean;
  customer?: boolean;
  orderNo: number;
  name: string | null | undefined;
  status: string;
  delivery: boolean;
  createdAt: string;
  total: number;
}) {
  const { t, lang } = useApp();
  const Icon = delivery ? Truck : ShopGlyph;
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold tabular-nums text-heading">
            {t("orders.number", { n: orderNo })}
          </p>
          {name && <p className="truncate text-sm leading-relaxed">{name}</p>}
        </div>
        <StatusBadge status={customer ? customerStatus(status) : status} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 font-medium text-primary">
          <Icon className="size-3.5 shrink-0" aria-hidden />
          {t(delivery ? "orders.delivery" : "orders.pickup")}
        </span>
        <span className="tabular-nums">{orderTime(createdAt, lang)}</span>
      </div>
      {customer && !expanded && status !== "completed" && status !== "cancelled" && <ol aria-label={t("orders.steps")} className="grid grid-cols-3 gap-1 text-xs leading-relaxed wrap-anywhere">{(["placed", "accepted", "fulfil"] as const).map((step, i) => <li key={step} aria-current={customerProgress(status) === i ? "step" : undefined} className={`border-t-2 pt-1 ${customerProgress(status) >= i ? "border-primary text-primary" : "border-hairline text-muted-foreground"}`}>{t(`orders.step_${step}`)}</li>)}</ol>}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-2">
        <span className="text-base font-semibold tabular-nums text-price">
          {formatMMK(total, lang)}
        </span>
        {!expanded && (
          <span className="inline-flex min-h-9 items-center gap-0.5 text-sm font-medium text-primary">
            {t("merchant.order_open")}
            <ChevronRight className="size-4 shrink-0" aria-hidden />
          </span>
        )}
      </div>
    </>
  );
}

/** Previous / next page; renders nothing when everything fits on one page. */
export function OrderPager({
  page,
  totalPages,
  busy,
  onPage,
}: {
  page: number;
  totalPages: number;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useApp();
  if (totalPages <= 1 || page >= totalPages) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <Button
        variant="outline"
        size="icon"
        aria-label={t("shopping.previous")}
        disabled={page === 0 || busy}
        onClick={() => onPage(page - 1)}
      >
        <ArrowLeft aria-hidden />
      </Button>
      <span aria-live="polite" className="text-sm">
        {t("orders.page", { n: page + 1, total: totalPages })}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={t("shopping.next")}
        disabled={page + 1 >= totalPages || busy}
        onClick={() => onPage(page + 1)}
      >
        <ArrowRight aria-hidden />
      </Button>
    </div>
  );
}

/** Desktop detail column: stays in view while the list scrolls. */
export const orderPaneClass =
  "surface min-w-0 p-4 shadow-marketplace lg:sticky lg:top-[calc(var(--shell-header-height)+1rem)] lg:max-h-[calc(100dvh-var(--shell-header-height)-2rem)] lg:overflow-y-auto";
