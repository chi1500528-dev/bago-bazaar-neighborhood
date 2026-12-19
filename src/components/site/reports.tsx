import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Info, CheckCircle2, AlertTriangle } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { formatMMK, PAY_METHODS } from "@/lib/domain/rules";
import {
  presetRange,
  validRange,
  fullByMethod,
  methodsReconcile,
  posCsv,
  ordersCsv,
  RANGE_PRESETS,
  exportLimited,
  sortTop,
  EXPORT_ROW_CAP,
  type RangePreset,
  type DayRange,
} from "@/lib/domain/reports";
import { SalesDetails } from "./sales-details";
import { merchandiseSales } from "@/lib/domain/sales";
import { reportRanking } from "@/lib/report-items";
import { reports, type TopRow } from "@/lib/reports";
import { notInstalled } from "@/lib/pos";
import { stock } from "@/lib/stock";
import { profitView } from "@/lib/domain/stock";
import type { TKey } from "@/lib/i18n/dict";
import { EmptyState, ErrorBox } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MerchantReports({
  shopId,
  initialChannel = "pos",
}: {
  shopId: string;
  initialChannel?: "pos" | "mkt";
}) {
  const { t } = useApp();
  const [channel, setChannel] = useState<string>(initialChannel);
  const [preset, setPreset] = useState<RangePreset>("today");
  const [custom, setCustom] = useState<DayRange>(presetRange("last7"));
  const range = preset === "custom" ? custom : presetRange(preset);
  const ok = validRange(range);
  return (
    <div className="space-y-4">
      <div className="surface space-y-2 p-1 md:p-3">
        <div className="grid grid-cols-[0.85fr_1.15fr_1fr_1fr_1fr] gap-0.5">
          {RANGE_PRESETS.map((p) => (
            <button
              key={p}
              aria-pressed={preset === p}
              className={
                "min-h-11 min-w-0 rounded-xl px-0.5 text-[11px] font-medium leading-relaxed wrap-anywhere sm:text-sm " +
                (preset === p
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground hover:bg-muted")
              }
              onClick={() => setPreset(p)}
            >
              {t(("rep." + p) as TKey)}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="grid grid-cols-2 gap-1 text-xs">
            {(["start", "end"] as const).map((k) => (
              <label key={k} className="grid min-w-0 gap-1">
                {t(k === "start" ? "rep.from" : "rep.to")}
                <Input
                  type="date"
                  className="h-11 min-w-0 w-full px-1 text-xs"
                  value={custom[k]}
                  onChange={(e) => setCustom({ ...custom, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
      </div>
      {!ok ? (
        <p className="text-sm text-destructive">{t("rep.bad_range")}</p>
      ) : (
        <ReportRange
          key={JSON.stringify([shopId, range])}
          shopId={shopId}
          range={range}
          channel={channel}
          setChannel={setChannel}
        />
      )}
    </div>
  );
}
function ReportRange({
  shopId,
  range,
  channel,
  setChannel,
}: {
  shopId: string;
  range: DayRange;
  channel: string;
  setChannel: (value: string) => void;
}) {
  const { t, lang } = useApp();
  const [open, setOpen] = useState(false);
  const pos = useQuery({
    queryKey: ["rep-pos", shopId, range.start, range.end],
    queryFn: () => reports.pos(shopId, range),
  });
  const online = useQuery({
    queryKey: ["rep-orders", shopId, range.start, range.end],
    queryFn: () => reports.orders(shopId, range),
  });
  const a = pos.data?.data,
    b = online.data?.data;
  const total =
    pos.isError || online.isError || pos.data?.error || online.data?.error
      ? null
      : merchandiseSales(a, b);
  const ranking = useQuery({
    queryKey: ["rep-ranking", shopId, range, pos.dataUpdatedAt, online.dataUpdatedAt],
    enabled: open && total !== null,
    queryFn: ({ signal }) => reportRanking(shopId, a!, b!, signal),
  });
  return (
    <>
      <section className="surface p-4">
        <h2 className="font-semibold">{t("rep.total")}</h2>
        {total !== null && a && b ? (
          <>
            <p className="text-2xl font-bold text-price wrap-anywhere">{formatMMK(total, lang)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-sm wrap-anywhere">
              <div>
                {t("pos.tab")}
                <b className="block">{formatMMK(a.completed_total, lang)}</b>
                <span className="text-xs text-muted-foreground">
                  {t("rep.tickets", { n: a.completed_count })}
                </span>
              </div>
              <div>
                {t("merchant.orders")}
                <b className="block">{formatMMK(b.merchandise_subtotal, lang)}</b>
                <span className="text-xs text-muted-foreground">
                  {t("rep.orders_n", { n: b.completed_count })}
                </span>
              </div>
            </div>
          </>
        ) : (
          <p role="status">
            {t(pos.isPending || online.isPending ? "common.loading" : "err.generic")}
          </p>
        )}
      </section>
      <details className="surface px-4" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer py-3 font-semibold">{t("rep.rank")}</summary>
        {open &&
          (total === null || ranking.isError || ranking.data === null ? (
            <p className="pb-3 text-sm">{t("rep.incomplete")}</p>
          ) : ranking.isPending ? (
            t("common.loading")
          ) : ranking.data.length ? (
            <Top rows={ranking.data} />
          ) : (
            <p className="pb-3">{t("rep.empty")}</p>
          ))}
      </details>
      <h2 className="font-semibold">{t("rep.details")}</h2>
      <Tabs value={channel} onValueChange={setChannel}>
        <TabsList className="grid h-auto w-full grid-cols-2 rounded-xl">
          <TabsTrigger
            value="pos"
            className="min-h-11 whitespace-normal rounded-xl leading-relaxed"
          >
            {t("rep.pos")}
          </TabsTrigger>
          <TabsTrigger
            value="mkt"
            className="min-h-11 whitespace-normal rounded-xl leading-relaxed"
          >
            {t("rep.mkt")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="pos">
          <PosReportView shopId={shopId} range={range} />
        </TabsContent>
        <TabsContent value="mkt">
          <OrdersReportView shopId={shopId} range={range} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Note({
  children,
  tone = "muted",
}: {
  children: React.ReactNode;
  tone?: "muted" | "gold";
}) {
  return (
    <p
      className={`notice flex gap-2 text-xs ${tone === "gold" ? "bg-gold-soft text-gold-foreground" : "bg-muted text-muted-foreground"}`}
    >
      <Info className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

function Top({ rows }: { rows: (TopRow & { id: string })[] }) {
  const { t, lang } = useApp();
  if (!rows.length) return null;
  return (
    <div className="pb-3 wrap-anywhere">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-normal"></th>
            <th className="font-normal text-right">{t("rep.qty")}</th>
            <th className="font-normal text-right">{t("rep.amount")}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {sortTop(rows).map((r) => (
            <tr key={r.id} className="border-t">
              <td className="py-1.5 pr-2">{r.name}</td>
              <td className="text-right tabular-nums">{r.qty}</td>
              <td className="pl-2 text-right tabular-nums">{formatMMK(r.total, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PosReportView({ shopId, range }: { shopId: string; range: DayRange }) {
  const { t, lang } = useApp();
  const q = useQuery({
    refetchOnMount: false,
    queryKey: ["rep-pos", shopId, range.start, range.end],
    queryFn: () => reports.pos(shopId, range),
  });
  if (q.isLoading)
    return <p className="py-8 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (notInstalled(q.data?.error ?? null)) return <EmptyState text={t("rep.setup")} />;
  const d = q.data?.data;
  if (
    q.isError ||
    q.data?.error ||
    !d ||
    ![d.completed_total, d.completed_count, d.voided_count, d.voided_value].every(
      Number.isFinite,
    ) ||
    !d.by_method ||
    !Array.isArray(d.sales)
  )
    return <ErrorBox onRetry={() => q.refetch()} />;
  const m = fullByMethod(d.by_method);
  const rec = methodsReconcile(m, d.completed_total);
  const reasons = d.sales.filter((s) => s.status === "voided" && s.void_reason);
  return (
    <div className="mt-3 space-y-4">
      <SalesDetails shopId={shopId} rows={d.sales.filter((s) => s.status === "completed")} />
      <div className="space-y-4 border-t py-5">
        <h3 className="font-semibold">{t("rep.by_method")}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PAY_METHODS.map((k) => (
            <div key={k} className="min-w-0 border-l pl-3">
              <p className="text-xs text-muted-foreground">{t(`pay.${k}` as TKey)}</p>
              <p className="break-words font-semibold tabular-nums">{formatMMK(m[k], lang)}</p>
            </div>
          ))}
        </div>
        <p
          className={`flex items-center gap-1.5 text-xs ${rec ? "text-primary" : "text-destructive"}`}
        >
          {rec ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
          {t(rec ? "rep.reconciled" : "rep.not_reconciled")}
        </p>
        <Note tone="gold">{t("rep.method_note")}</Note>
      </div>
      <div className="space-y-3 border-t py-5">
        <h3 className="font-semibold">{t("rep.voided")}</h3>
        <div className="flex flex-wrap gap-6 text-sm">
          <span>
            {t("rep.voided_count")}: <b className="tabular-nums">{d.voided_count}</b>
          </span>
          <span>
            {t("rep.voided_value")}:{" "}
            <b className="tabular-nums">{formatMMK(d.voided_value, lang)}</b>
          </span>
        </div>
        <SalesDetails shopId={shopId} rows={d.sales.filter((s) => s.status === "voided")} />
        {reasons.length > 0 && (
          <div className="text-sm">
            <p className="text-xs text-muted-foreground">{t("rep.reasons")}</p>
            <ul className="list-disc pl-5">
              {reasons.slice(0, 20).map((s) => (
                <li key={s.sale_number}>
                  #{s.sale_number} — {s.void_reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Note>{t("rep.void_note")}</Note>
      </div>
      <ProfitPanel shopId={shopId} range={range} channel="pos" />

      {d.sales.length === 0 ? (
        <EmptyState text={t("rep.empty")} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => download(`pos-${range.start}_${range.end}.csv`, posCsv(d.sales))}
          >
            <Download className="size-4" />
            {t("rep.csv")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("rep.csv_note")}</span>
          {exportLimited(d.sales.length, d.sales_row_count) && (
            <p className="flex w-full items-center gap-1.5 text-xs text-destructive">
              <AlertTriangle className="size-4" />
              {t("rep.csv_limited", {
                n: d.sales.length,
                total: Number(d.sales_row_count),
                cap: EXPORT_ROW_CAP,
              })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const PIPE = ["pending", "confirmed", "preparing", "ready", "out_for_delivery"] as const;

function OrdersReportView({ shopId, range }: { shopId: string; range: DayRange }) {
  const { t, lang } = useApp();
  const q = useQuery({
    refetchOnMount: false,
    queryKey: ["rep-orders", shopId, range.start, range.end],
    queryFn: () => reports.orders(shopId, range),
  });
  if (q.isLoading)
    return <p className="py-8 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (notInstalled(q.data?.error ?? null)) return <EmptyState text={t("rep.setup")} />;
  const d = q.data?.data;
  if (
    q.isError ||
    q.data?.error ||
    !d ||
    ![d.completed_value, d.completed_count, d.merchandise_subtotal, d.delivery_fees].every(
      Number.isFinite,
    ) ||
    !d.pipeline ||
    !Array.isArray(d.orders)
  )
    return <ErrorBox onRetry={() => q.refetch()} />;
  const cancelled = d.pipeline["cancelled"];
  return (
    <div className="mt-3 space-y-4">
      <SalesDetails shopId={shopId} rows={d.orders.filter((o) => o.status === "completed")} />
      <div>
        {" "}
        <Note tone="gold">{t("rep.mkt_note")}</Note>
      </div>
      <div className="border-t py-5">
        <h3 className="mb-2 font-semibold">{t("rep.pipeline")}</h3>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {PIPE.map((s) => (
            <div key={s} className="min-w-0 border-l pl-3">
              <p className="text-xs text-muted-foreground">{t(`status.${s}` as TKey)}</p>
              <p className="break-words font-semibold tabular-nums">{d.pipeline[s]?.count ?? 0}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm">
          {t("rep.cancelled")}: <b className="tabular-nums">{cancelled?.count ?? 0}</b> ·{" "}
          {formatMMK(cancelled?.subtotal ?? 0, lang)}
        </p>
      </div>
      <ProfitPanel shopId={shopId} range={range} channel="online" />

      {d.orders.length === 0 ? (
        <EmptyState text={t("rep.empty")} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => download(`orders-${range.start}_${range.end}.csv`, ordersCsv(d.orders))}
          >
            <Download className="size-4" />
            {t("rep.csv")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("rep.csv_note")}</span>
          {exportLimited(d.orders.length, d.orders_row_count) && (
            <p className="flex w-full items-center gap-1.5 text-xs text-destructive">
              <AlertTriangle className="size-4" />
              {t("rep.csv_limited", {
                n: d.orders.length,
                total: Number(d.orders_row_count),
                cap: EXPORT_ROW_CAP,
              })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Gross profit only on sold lines with a saved cost; channel-separated; never net profit. */
function ProfitPanel({
  shopId,
  range,
  channel,
}: {
  shopId: string;
  range: DayRange;
  channel: "pos" | "online";
}) {
  const { t, lang } = useApp();
  const q = useQuery({
    queryKey: ["rep-profit", shopId, range.start, range.end],
    queryFn: () => stock.profit(shopId, range),
  });
  const f = q.data?.data?.[channel];
  if (q.isError || q.data?.error) return <ErrorBox onRetry={() => q.refetch()} />;
  if (!f) return null;
  const v = profitView(f);
  if (v.kind === "none" && v.reason === "no_sales") return null;
  return (
    <div className="space-y-4 border-t py-5">
      <h3 className="font-semibold">{t("pf.title")}</h3>
      {v.kind === "none" ? (
        <Note tone="gold">{t("pf.no_cost")}</Note>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="min-w-0 border-l pl-3">
              <p className="text-xs text-muted-foreground">{t("pf.sales")}</p>
              <p className="break-words font-semibold tabular-nums">
                {formatMMK(f.known_cost_sales, lang)}
              </p>
            </div>
            <div className="min-w-0 border-l pl-3">
              <p className="text-xs text-muted-foreground">{t("pf.cogs")}</p>
              <p className="break-words font-semibold tabular-nums">
                {formatMMK(f.known_cost, lang)}
              </p>
            </div>
            <div className="min-w-0 border-l pl-3">
              <p className="text-xs text-muted-foreground">{t("pf.gross")}</p>
              <p className="break-words font-semibold tabular-nums">
                {formatMMK(v.grossOnKnown, lang)}
              </p>
            </div>
          </div>
          {v.kind === "partial" && (
            <Note tone="gold">
              {t("pf.unknown", {
                amt: formatMMK(v.uncoveredSales, lang),
                pct: Math.round((1 - v.coveredShare) * 100),
              })}
            </Note>
          )}
        </>
      )}
      <Note>{t("pf.no_net")}</Note>
    </div>
  );
}
