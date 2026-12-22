import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShopOrdersScreen } from "./shop-orders";
import { OrderCardBody, ORDER_SPLIT_QUERY } from "./order-list";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useApp } from "@/lib/app-state";
import { staffAccess, type Assignment } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import {
  merchantNextStatuses,
  merchantTabCounts,
  defaultMerchantOrderTab,
  orderTabStatuses,
  formatMMK,
  type MerchantOrderTab,
  type HistoryStatus,
  type OrderStatus,
  type DeliveryMethod,
} from "@/lib/domain/rules";
import { rangeBounds, presetRange } from "@/lib/domain/reports";
import { toast } from "sonner";
type Row = {
  order_no: number;
  status: OrderStatus;
  delivery_method: DeliveryMethod;
  created_at?: string;
  total?: number;
  items?: { name: string; quantity: number; amount: number }[];
};
export function StaffOrders({ shop, recheck }: { shop: Assignment; recheck: () => void }) {
  const { lang, t } = useApp();
  const wide = useMediaQuery(ORDER_SPLIT_QUERY);
  const [tab, setTab] = useState<MerchantOrderTab>();
  const [today, setToday] = useState(false);
  const [only, setOnly] = useState<HistoryStatus | null>(null);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, hold] = useState<Record<string, unknown>>();
  const guard = useRef(false);
  const [busy, lock] = useState(false);
  const args = { slug: shop.slug, membership: shop.membership };
  const q = useQuery({
    queryKey: ["staff-orders", args, shop.orders],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: "always",
    queryFn: async ({ signal }) => {
      const list: Row[] = [];
      const limit = shop.orders ? 20 : 30;
      for (;;) {
        signal.throwIfAborted();
        const data = await staffAccess<{ orders?: boolean; rows: Row[] }>(
          shop.orders ? "orders" : "queue",
          {
            ...args,
            ...(shop.orders ? { before: list.at(-1)?.order_no } : { offset: list.length }),
          },
        );
        if (!data || data.orders === false) {
          recheck();
          throw Error("Access denied");
        }
        if (data.rows.length && data.rows.at(0)?.order_no === list.at(-limit)?.order_no)
          throw Error("Invalid page");
        list.push(...data.rows.slice(0, limit));
        if (data.rows.length <= limit) break;
      }
      return list;
    },
  });
  const { from, to } = rangeBounds(presetRange("today"));
  const all = q.isError
    ? []
    : (q.data ?? []).filter(
        (o) =>
          !today ||
          (!!o.created_at && new Date(o.created_at) >= from && new Date(o.created_at) < to),
      );
  const counts = merchantTabCounts(all.map((o) => o.status));
  const active = tab ?? defaultMerchantOrderTab(counts);
  const matches = all.filter((o) => orderTabStatuses(active, only).includes(o.status));
  const rows = matches
    .slice(page * 20, page * 20 + 20)
    .map((o) => ({ ...o, id: String(o.order_no) }));
  const totalPages = Math.ceil(matches.length / 20);
  useEffect(() => {
    if (page >= totalPages) setPage(0);
  }, [page, totalPages]);
  const first = rows[0]?.id;
  useEffect(() => {
    if (wide && !picked && first) setPicked(first);
  }, [wide, picked, first]);
  async function advance(fields: Record<string, unknown>, retry = false) {
    if (guard.current || (!retry && pending)) return;
    guard.current = true;
    lock(true);
    const request = retry ? fields : { ...args, ...fields, key: crypto.randomUUID() };
    try {
      const res = await staffAccess<{ conflict?: boolean }>("advance", request);
      hold(undefined);
      if (!res || res.conflict) toast.error(t(res ? "staff.conflict" : "staff.noAccess"));
      else toast.success(t("staff.saved"));
      recheck();
      void q.refetch();
    } catch {
      hold(request);
    } finally {
      lock(false);
      guard.current = false;
    }
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          recheck();
          void q.refetch();
        }}
      >
        {t("staff.refresh")}
      </Button>
      {pending && (
        <Button disabled={busy} onClick={() => advance(pending, true)}>
          {t("common.retry")}
        </Button>
      )}
      <ShopOrdersScreen
        {...{
          active,
          today,
          setToday,
          only,
          page,
          totalPages,
          counts,
          q,
          rows,
          wide,
          picked,
          setPicked,
        }}
        canView={shop.orders}
        show={(next) => {
          setTab(next.tab ?? active);
          if (next.only !== undefined) setOnly(next.only);
          setPage(next.page ?? 0);
          setPicked(null);
        }}
        detail={(id) => {
          const o = all.find((o) => String(o.order_no) === id);
          if (!o) return <p>{t("orders.pick")}</p>;
          return (
            <fieldset disabled={busy || !!pending} className="space-y-3">
              {o.created_at && o.total != null ? (
                <OrderCardBody
                  expanded
                  orderNo={o.order_no}
                  name={null}
                  status={o.status}
                  delivery={o.delivery_method === "delivery"}
                  createdAt={o.created_at}
                  total={o.total}
                />
              ) : (
                <p>
                  #{o.order_no} · {t(("status." + o.status) as "status.pending")}
                </p>
              )}
              {o.items?.map((i, n) => (
                <div key={n} className="flex justify-between gap-2">
                  <span>
                    {i.quantity} × {i.name}
                  </span>
                  {formatMMK(i.amount, lang)}
                </div>
              ))}
              {shop.tools.includes("manage") && (
                <div className="flex flex-wrap gap-2">
                  {merchantNextStatuses(o.status, o.delivery_method)
                    .filter((s) => s !== "cancelled")
                    .map((status) => (
                      <Button
                        className="whitespace-normal h-auto min-h-11"
                        key={status}
                        onClick={() => {
                          if (
                            window.confirm(
                              t("staff.confirmAction") +
                                " #" +
                                o.order_no +
                                " → " +
                                t(`status.${status}`),
                            )
                          )
                            void advance({
                              number: o.order_no,
                              expected: o.status,
                              status,
                            });
                        }}
                      >
                        {t("merchant.next_status")} · {t(`status.${status}`)}
                      </Button>
                    ))}
                </div>
              )}
            </fieldset>
          );
        }}
      />
    </>
  );
}
