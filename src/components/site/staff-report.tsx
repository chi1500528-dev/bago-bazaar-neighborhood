import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { formatMMK } from "@/lib/domain/rules";
import { yangonStamp, type DayRange } from "@/lib/domain/reports";
import type { Assignment } from "@/lib/staff-access";
import type { Snapshot } from "./ledger";
import type { TKey } from "@/lib/i18n/dict";

export type StaffScope = { account: string; shop: Assignment; recheck: () => void };
type Entry = {
  at: string;
  number: number;
  method: string;
  items: Omit<Snapshot["online"][number], "cost">[];
};
type Sale = Omit<Snapshot["sales"][number], "items"> & Entry;
type Payload = { sales: Sale[]; orders: Entry[]; shifts: Snapshot["shifts"] };
const subtotal = (row: Entry) => row.items.reduce((n, i) => n + i.amount, 0);

function summarize({ sales, orders, shifts }: Payload) {
  if (
    [...sales, ...orders].some((s) => !s.items?.length) ||
    sales.some((s) => s.net !== s.paid - (s.tax ?? 0))
  )
    throw Error("Incomplete report");
  const a = {
    completed_count: sales.length,
    completed_total: sales.reduce((n, s) => n + s.paid, 0),
  };
  const b = {
    completed_count: orders.length,
    merchandise_subtotal: orders.reduce((n, s) => n + subtotal(s), 0),
  };
  const tax = sales.reduce((n, s) => n + (s.tax ?? 0), 0);
  return {
    a,
    b,
    tax,
    total: a.completed_total - tax + b.merchandise_subtotal,
    sales,
    orders,
    snapshot: { sales, online: orders.flatMap((o) => o.items), shifts },
  };
}
export type StaffResult = ReturnType<typeof summarize>;
export function useStaffReport({ account, shop, recheck }: StaffScope, range: DayRange) {
  return useQuery({
    queryKey: ["staff-report", account, shop.membership, shop.slug, range],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: "always",
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await (
        supabase.rpc as unknown as (
          name: string,
          args: Record<string, string>,
        ) => Promise<{ data: Payload | null; error: unknown }>
      )("staff_report_range_v1", {
        p_membership: shop.membership,
        p_slug: shop.slug,
        p_start: range.start,
        p_end: range.end,
      });
      if (error) throw Error("Report unavailable");
      if (!data) {
        recheck();
        return null;
      }
      return summarize(data);
    },
  });
}

// Expand only the projected receipt. Never open an owner receipt, export or customer order endpoint.
export function StaffReceipts({ rows, online }: { rows: (Sale | Entry)[]; online: boolean }) {
  const { t, lang } = useApp(),
    [limit, more] = useState(20);
  const money = (n: number) => formatMMK(n, lang);
  if (!rows.length) return <p>{t("rep.empty")}</p>;
  return (
    <>
      <ul className="surface divide-y px-3 text-sm">
        {rows.slice(0, limit).map((row) => (
          <li key={row.number}>
            <details className="py-3">
              <summary className="cursor-pointer">
                <b>
                  #{row.number} ·{" "}
                  {online
                    ? t(row.method === "pickup" ? "checkout.pickup" : "checkout.delivery")
                    : t(("pay." + row.method) as TKey)}
                </b>
                <b className="float-right"> {money("paid" in row ? row.paid : subtotal(row))}</b>
                <span className="block text-xs text-muted-foreground">
                  {t(online ? "rep.done" : "rep.sold")} · {yangonStamp(row.at)}
                </span>
              </summary>
              {row.items.map((item, i) => (
                <p key={i} className="flex justify-between gap-2 pt-2">
                  <span className="wrap-anywhere">
                    {item.name} × {item.qty}
                  </span>
                  <span>{money(item.amount)}</span>
                </p>
              ))}
              {"paid" in row && (
                <>
                  {row.options?.modifier && (
                    <p>
                      {row.options.modifier} · {money(row.options.amount)}
                    </p>
                  )}
                  {row.discount != null && (
                    <p>
                      {lang === "my" ? "လျှော့ဈေး" : "Discount"} · −{money(row.discount)}
                    </p>
                  )}
                  {row.tax != null && (
                    <p>
                      {lang === "my" ? "အခွန်" : "Tax"} · {money(row.tax)}
                    </p>
                  )}
                </>
              )}
            </details>
          </li>
        ))}
      </ul>
      {rows.length > limit && (
        <button className="min-h-11 text-primary" onClick={() => more(limit + 20)}>
          {t("common.more")}
        </button>
      )}
    </>
  );
}
