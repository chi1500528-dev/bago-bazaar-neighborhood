// Read-only report calls. Functions come from the pending Milestone A SQL, so they are
// not in the generated types yet; until applied, notInstalled() is true and the UI says so.
import { supabase } from "@/integrations/supabase/client";
import type { DayRange, PosCsvSale, OrderCsvRow, ReceiptSettings } from "@/lib/domain/reports";

type Err = { message: string; code?: string } | null;
type Res<T> = Promise<{ data: T | null; error: Err }>;
// Keep the client lazy. Reading supabase.rpc during route imports starts Auth before the relay.
const rpc = <T>(fn: string, args: Record<string, unknown>) =>
  supabase.rpc(fn as never, args as never) as unknown as Res<T>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const from = (t: string) => (supabase.from as any).call(supabase, t);

export type TopRow = { name: string; qty: number; total: number };
export type PosReport = {
  completed_total: number;
  completed_count: number;
  by_method: Record<string, number>;
  voided_count: number;
  voided_value: number;
  top_products: TopRow[];
  sales: PosCsvSale[];
  sales_row_count?: number;
};
export type OrdersReport = {
  completed_count: number;
  merchandise_subtotal: number;
  delivery_fees: number;
  completed_value: number;
  pipeline: Record<string, { count: number; subtotal: number }>;
  top_products: TopRow[];
  orders: OrderCsvRow[];
  orders_row_count?: number;
};

const args = (shopId: string, r: DayRange) => ({
  p_shop_id: shopId,
  p_start: r.start,
  p_end: r.end,
});
export const reports = {
  pos: (shopId: string, r: DayRange) => rpc<PosReport>("pos_report_range", args(shopId, r)),
  orders: (shopId: string, r: DayRange) =>
    rpc<OrdersReport>("orders_report_range", args(shopId, r)),
  receiptSettings: async (shopId: string) => {
    const r = await from("shops").select("receipt_settings").eq("id", shopId).maybeSingle();
    const error: Err =
      r.error ?? (r.data ? null : { message: "Receipt settings shop unavailable" });
    return { data: (r.data?.receipt_settings ?? null) as unknown, error };
  },
  saveReceiptSettings: async (shopId: string, s: ReceiptSettings, accessToken: string) => {
    const r = await from("shops")
      .update({ receipt_settings: s })
      .eq("id", shopId)
      .select("id")
      .maybeSingle()
      .setHeader("Authorization", `Bearer ${accessToken}`);
    const error: Err =
      r.error ?? (r.data?.id === shopId ? null : { message: "Receipt settings shop unavailable" });
    return { error };
  },
};
