import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { supabase } from "@/integrations/supabase/client";
import { formatMMK } from "@/lib/domain/rules";
import { yangonStamp, type PosCsvSale, type OrderCsvRow } from "@/lib/domain/reports";
import type { TKey } from "@/lib/i18n/dict";
import { OrderDetail } from "./order-detail";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ErrorBox } from "./bits";

export function SalesDetails({
  shopId,
  rows,
}: {
  shopId: string;
  rows: PosCsvSale[] | OrderCsvRow[];
}) {
  const { t, lang } = useApp();
  const [limit, setLimit] = useState(20);
  const [picked, pick] = useState<string>();
  const page = rows.slice(0, limit);
  const pos = page.filter((r): r is PosCsvSale => "sale_number" in r);
  const web = page.filter((r): r is OrderCsvRow => "order_no" in r);
  const q = useQuery({
    queryKey: ["sale-links", shopId, page],
    enabled: !!page.length,
    queryFn: async () => {
      const sales = new Map<number, { id: string; voided_at: string | null }>();
      const orders = new Map<
        number,
        { id: string; delivery_method: string; completed?: string | undefined }
      >();
      for (let i = 0; i < pos.length; i += 50) {
        const { data, error } = await supabase
          .from("pos_sales")
          .select("id,sale_number,voided_at")
          .eq("shop_id", shopId)
          .in(
            "sale_number",
            pos.slice(i, i + 50).map((s) => s.sale_number),
          );
        if (error) throw error;
        for (const s of data) sales.set(s.sale_number, s);
      }
      for (let i = 0; i < web.length; i += 50) {
        const { data, error } = await supabase
          .from("orders")
          .select("id,order_no,delivery_method,order_status_history(status,created_at)")
          .eq("shop_id", shopId)
          .eq("status", "completed")
          .in(
            "order_no",
            web.slice(i, i + 50).map((o) => o.order_no),
          );
        if (error) throw error;
        for (const o of data)
          orders.set(o.order_no, {
            ...o,
            completed: o.order_status_history
              .filter((h) => h.status === "completed")
              .map((h) => h.created_at)
              .sort()
              .at(-1),
          });
      }
      if (sales.size + orders.size !== page.length) throw Error("Missing sales metadata");
      return { sales, orders };
    },
  });
  if (!page.length) return null;
  if (q.isError) return <ErrorBox onRetry={() => q.refetch()} />;
  return (
    <>
      <ul className="surface divide-y px-3 text-sm">
        {pos.map((s) => {
          const info = q.data?.sales.get(s.sale_number);
          const content = (
            <>
              <span className="flex justify-between gap-2 font-semibold">
                <span>
                  #{s.sale_number} · {t(("pay." + s.payment_method) as TKey)}
                </span>
                {formatMMK(s.total, lang)}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("rep.sold")} · {yangonStamp(s.created_at)}
              </span>
              {info?.voided_at && (
                <span className="text-xs text-destructive">
                  {t("rep.void_time")} · {yangonStamp(info.voided_at)}
                </span>
              )}
            </>
          );
          return (
            <li key={s.sale_number}>
              {info ? (
                <Link
                  className="block py-3 hover:text-primary"
                  to="/receipt/$id"
                  params={{ id: info.id }}
                >
                  {content}
                </Link>
              ) : (
                content
              )}
            </li>
          );
        })}
        {web.map((o) => {
          const info = q.data?.orders.get(o.order_no);
          return (
            <li key={o.order_no}>
              <button
                className="w-full py-3 text-left hover:text-primary"
                disabled={!info}
                onClick={() => pick(info?.id)}
              >
                <span className="flex justify-between gap-2 font-semibold">
                  <span>
                    #{o.order_no}{" "}
                    {info &&
                      t(
                        info.delivery_method === "pickup" ? "checkout.pickup" : "checkout.delivery",
                      )}
                  </span>
                  {formatMMK(o.subtotal, lang)}
                </span>
                {info?.completed && (
                  <span className="text-xs text-muted-foreground">
                    {t("rep.done")} · {yangonStamp(info.completed)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > limit && (
        <button className="min-h-11 text-primary" onClick={() => setLimit(limit + 20)}>
          {t("common.more")}
        </button>
      )}
      {picked && (
        <Dialog open onOpenChange={() => pick(undefined)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogTitle className="sr-only">{t("merchant.orders")}</DialogTitle>
            <OrderDetail id={picked} as="merchant" merchantShopId={shopId} />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
