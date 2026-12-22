import { Choice } from "@/components/ui/choice";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { formatMMK } from "@/lib/domain/rules";
import type { DayRange } from "@/lib/domain/reports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Extras } from "@/lib/domain/ticket";

const names = {
  en: [
    "Sales summary",
    "Sales by item",
    "Sales by category",
    "Sales by employee",
    "Sales by payment type",
    "Receipts",
    "Sales by modifier",
    "Discounts",
    "Taxes",
    "Shifts",
  ],
  my: [
    "အရောင်းအနှစ်ချုပ်",
    "ပစ္စည်းအလိုက်",
    "အမျိုးအစားအလိုက်",
    "ဝန်ထမ်းအလိုက်",
    "ငွေပေးချေမှုအလိုက်",
    "ပြေစာများ",
    "ထပ်ဆောင်းပစ္စည်းအလိုက်",
    "လျှော့ဈေးများ",
    "အခွန်များ",
    "အလုပ်ချိန်များ",
  ],
};
type Line = {
  name: string;
  qty: number;
  amount: number;
  category: string | null;
  cost?: number | null;
};
type Ticket = {
  paid: number;
  net: number;
  number: number;
  discount: number | null;
  tax: number | null;
  method: string;
  options: Omit<Extras, "base"> | null;
  actor: string | null;
  cashier: string | null;
  items: Line[];
};
type Shift = {
  id: string;
  opened: string;
  closed: string | null;
  opening: number;
  expected: number | null;
  counted: number | null;
};
export type Snapshot = { sales: Ticket[]; online: Line[]; shifts: Shift[] };
async function call(shop: string, op: string, args: object) {
  const { data, error } = await (
    supabase.rpc as unknown as (
      name: string,
      p: object,
    ) => Promise<{ data: Snapshot; error: unknown }>
  )("shop_reporting", { p_shop: shop, op, args });
  if (error || !data) throw Error("Report unavailable");
  return data;
}
export function useLedger(shop: string, range: DayRange) {
  return useQuery({
    queryKey: ["ledger", shop, range],
    queryFn: () => call(shop, "read", range),
    retry: false,
  });
}
export function ReportMenu({ view, set }: { view: number; set: (n: number) => void }) {
  const { lang, t } = useApp();
  const list = names[lang === "my" ? "my" : "en"];
  return (
    <>
      <Choice
        className="h-11 w-full rounded-xl border bg-card px-3 lg:hidden"
        aria-label={t("rep.tab")}
        value={view}
        onValueChange={(v) => set(Number(v))}
      >
        {list.map((x, i) => (
          <option key={i} value={i}>
            {x}
          </option>
        ))}
      </Choice>
      <nav aria-label={t("rep.tab")} className="hidden flex-wrap gap-1 lg:flex">
        {list.map((x, i) => (
          <Button
            key={i}
            variant={view === i ? "default" : "outline"}
            size="sm"
            aria-pressed={view === i}
            onClick={() => set(i)}
          >
            {x}
          </Button>
        ))}
      </nav>
    </>
  );
}
export function LedgerRows({
  view,
  data,
  shop,
  refresh,
  readOnly = false,
}: {
  view: number;
  data: Snapshot;
  shop: string;
  refresh: () => void;
  readOnly?: boolean;
}) {
  const { lang, t } = useApp(),
    my = lang === "my",
    money = (n: number) => formatMMK(n, lang);
  const [rank, setRank] = useState("quantity");
  const [cash, set] = useState(""),
    [busy, lock] = useState(false),
    [failed, error] = useState(false);
  const active = data.shifts.find((s) => !s.closed);
  async function shift() {
    if (readOnly) return;
    lock(true);
    error(false);
    try {
      await call(shop, active ? "close" : "open", { cash: Number(cash), id: active?.id });
      set("");
      refresh();
    } catch {
      error(true);
    } finally {
      lock(false);
    }
  }
  const unassigned = my ? "မသတ်မှတ်ထား" : "Unassigned";
  const units = new Map<string, number>();
  const sums = new Map<string, number>();
  const add = (k: string, n: number) => sums.set(k, (sums.get(k) ?? 0) + n);
  const employees = new Map<string, string>();
  let missing = 0,
    count = 0,
    cost = 0,
    net = 0;
  const line = (l: Line, value: number) => {
    count++;
    if (l.cost == null || !Number.isFinite(l.cost)) missing++;
    else cost += l.cost * l.qty;
    if (view === 1) {
      add(l.name, value);
      units.set(l.name, (units.get(l.name) ?? 0) + l.qty);
    }
    if (view === 2) add(l.category?.trim() || unassigned, value);
  };
  for (const l of data.online) {
    net += l.amount;
    line(l, l.amount);
  }
  for (const s of data.sales) {
    net += s.net;
    const base = s.items.reduce((n, i) => n + i.amount, 0);
    let left = s.net;
    s.items.forEach((l, i) => {
      const value = i === s.items.length - 1 ? left : Math.floor((l.amount * s.net) / base);
      left -= value;
      line(l, value);
    });
    if (view === 3) {
      const id = s.actor ?? "";
      if (id && !employees.has(id))
        employees.set(
          id,
          s.cashier?.trim() || (my ? "ငွေကိုင်" : "Cashier") + " · " + id.slice(0, 8),
        );
      add(id, s.net);
    }
    if (view === 4) add(t(("pay." + s.method) as "pay.cash"), s.paid);
    if (view === 6 && s.options?.modifier) add(s.options.modifier, s.options.amount);
    if (view === 7 && s.discount !== null)
      add("#" + s.number + " · " + s.options?.discount + "%", s.discount);
    if (view === 8 && s.tax !== null) add("#" + s.number + " · " + s.options?.rate + "%", s.tax);
  }
  if (view === 0) {
    if (readOnly) return null;
    const complete = count > 0 && !missing;
    return (
      <section className="surface space-y-3 p-4">
        <dl className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2">
            <dt>{my ? "ရောင်းကုန်တန်ဖိုး" : "Cost of goods sold"}</dt>
            <dd className="font-semibold tabular-nums">{complete ? money(cost) : "—"}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>{my ? "အကြမ်းအမြတ်" : "Gross profit"}</dt>
            <dd className="font-semibold tabular-nums">{complete ? money(net - cost) : "—"}</dd>
          </div>
        </dl>
        {!complete && (
          <p className="text-sm text-muted-foreground">
            {!count
              ? my
                ? "ဤကာလတွင် အရောင်းမရှိပါ။"
                : "No sales in this period."
              : missing === count
                ? my
                  ? "ရောင်းချချိန် ကုန်ကျစရိတ် မမှတ်တမ်းတင်ထားပါ။"
                  : "No costs recorded at sale time."
                : my
                  ? "ရောင်းချချိန် ကုန်ကျစရိတ် မှတ်တမ်းမပြည့်စုံပါ။"
                  : "Partial cost records. Some items have no cost recorded at sale time."}
          </p>
        )}
      </section>
    );
  }
  const rows = [...sums]
    .sort(
      ([a, x], [b, y]) =>
        (view === 1 && rank === "quantity" ? units.get(b)! - units.get(a)! : 0) ||
        y - x ||
        a.localeCompare(b),
    )
    .slice(0, view === 1 ? 10 : undefined);
  function employee(id: string) {
    const label = employees.get(id);
    if (!label) return unassigned;
    return [...employees.values()].filter((x) => x === label).length > 1
      ? label + " · " + id.slice(0, 8)
      : label;
  }
  return (
    <section className="surface space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{names[my ? "my" : "en"][view]}</h2>
        {view === 1 && (
          <Choice
            aria-label={my ? "အစီအစဉ်" : "Rank items"}
            className="min-h-11 max-w-full rounded-xl border bg-card px-2 text-sm"
            value={rank}
            onValueChange={(v) => setRank(v)}
          >
            <option value="quantity">
              {my ? "အရေအတွက်အလိုက် ထိပ်ဆုံး ၁၀" : "Top 10 by quantity"}
            </option>
            <option value="sales">
              {my ? "အသားတင်ရောင်းအားအလိုက် ထိပ်ဆုံး ၁၀" : "Top 10 by net sales"}
            </option>
          </Choice>
        )}
      </div>
      {view === 2 && sums.has(unassigned) && (
        <p className="text-sm text-muted-foreground">
          {my
            ? "မသတ်မှတ်ထားသော ရောင်းကုန်များအတွက် ရောင်းချချိန်တွင် ဆိုင်၏ အမျိုးအစား မှတ်တမ်းမရှိပါ။"
            : "Unassigned items have no shop category recorded at sale time."}
        </p>
      )}
      {view === 9 ? (
        <>
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <Input
                className="max-w-48"
                type="number"
                min={0}
                placeholder={my ? "ငွေသား (ကျပ်)" : "Cash (MMK)"}
                value={cash}
                onChange={(e) => set(e.target.value)}
              />
              <Button
                disabled={busy || !cash || Number(cash) < 0 || !Number.isSafeInteger(Number(cash))}
                onClick={shift}
              >
                {active
                  ? my
                    ? "အလုပ်ချိန်ပိတ်"
                    : "Close shift"
                  : my
                    ? "အလုပ်ချိန်ဖွင့်"
                    : "Open shift"}
              </Button>
            </div>
          )}
          {failed && <p role="alert">{t("err.generic")}</p>}
          {!data.shifts.length && <p>{my ? "အလုပ်ချိန်မှတ်တမ်း မရှိပါ" : "No shifts recorded"}</p>}
          {data.shifts.map((s) => (
            <div key={s.id} className="border-t py-2 text-sm tabular-nums">
              {new Date(s.opened).toLocaleString(my ? "my-MM" : "en-GB", {
                timeZone: "Asia/Yangon",
              })}{" "}
              · {my ? "အဖွင့်" : "Opening"} {money(s.opening)}
              {s.expected !== null && s.counted !== null && (
                <p>
                  {my ? "ရှိရမည့်ငွေ" : "Expected"} {money(s.expected)} ·{" "}
                  {my ? "ရေတွက်ငွေ" : "Counted"} {money(s.counted)} ·{" "}
                  {my ? "ကွာခြားချက်" : "Difference"} {money(s.counted - s.expected)}
                </p>
              )}
            </div>
          ))}
        </>
      ) : (
        rows.map(([name, n]) => (
          <div
            key={name}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t pt-2 text-sm"
          >
            <span className="wrap-anywhere">
              {view === 3 ? employee(name) : name}
              {view === 1 ? " × " + units.get(name) : ""}
            </span>
            <b className="tabular-nums">{money(n)}</b>
          </div>
        ))
      )}
      {!rows.length && view !== 9 && (
        <p className="text-muted-foreground">
          {my ? "မှတ်တမ်းမပြည့်စုံပါ" : "Not recorded or incomplete"}
        </p>
      )}
      {view === 4 && <p>{my ? "ကောင်တာမှ လက်ခံရငွေ သီးသန့်" : "Counter POS collections only"}</p>}
    </section>
  );
}
