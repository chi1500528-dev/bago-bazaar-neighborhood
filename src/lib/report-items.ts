import { supabase } from "@/integrations/supabase/client";
import { rankProducts, type Ticket } from "./domain/sales";
import type { OrdersReport, PosReport } from "./reports";

// Range RPCs select qualifying transactions, including their original Yangon dating.
// Their independent name-based top tens cannot be combined. Request saved lines only on expansion.
export async function reportRanking(
  shop: string,
  pos: PosReport,
  online: OrdersReport,
  signal: AbortSignal,
) {
  const sales = pos.sales.filter((s) => s.status === "completed");
  const orders = online.orders.filter((o) => o.status === "completed");
  if (sales.length !== pos.completed_count || orders.length !== online.completed_count) return null;
  const tickets: Ticket[] = [];
  for (let i = 0; i < sales.length; i += 50) {
    const batch = sales.slice(i, i + 50);
    const { data, error } = await supabase
      .from("pos_sales")
      .select(
        "id,sale_number,total,lines:pos_sale_items(product_id,name,quantity,line_total),counts:pos_sale_items(count)",
      )
      .eq("shop_id", shop)
      .eq("status", "completed")
      .in(
        "sale_number",
        batch.map((s) => s.sale_number),
      )
      .abortSignal(signal);
    if (error) throw error;
    for (const row of data) {
      if (!batch.some((s) => s.sale_number === row.sale_number && s.total === row.total))
        return null;
      tickets.push({
        id: "pos:" + row.id,
        number: row.sale_number,
        amount: row.total,
        lines: row.lines,
        count: row.counts[0]?.count ?? 0,
      });
    }
  }
  for (let i = 0; i < orders.length; i += 50) {
    const batch = orders.slice(i, i + 50);
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_no,subtotal,lines:order_items(product_id,name,quantity,line_total),counts:order_items(count)",
      )
      .eq("shop_id", shop)
      .eq("status", "completed")
      .in(
        "order_no",
        batch.map((o) => o.order_no),
      )
      .abortSignal(signal);
    if (error) throw error;
    for (const row of data) {
      if (!batch.some((o) => o.order_no === row.order_no && o.subtotal === row.subtotal))
        return null;
      tickets.push({
        id: "web:" + row.id,
        number: row.order_no,
        amount: row.subtotal,
        lines: row.lines,
        count: row.counts[0]?.count ?? 0,
      });
    }
  }
  return rankProducts(
    tickets,
    sales.length + orders.length,
    pos.completed_total + online.merchandise_subtotal,
  );
}
