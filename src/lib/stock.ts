// Owner stock actions. All writes go through database functions that check shop ownership,
// write the stock ledger and are idempotent; the browser never sets stock or cost directly.
import { supabase } from "@/integrations/supabase/client";
import type { AdjustReason, CostFigures } from "@/lib/domain/stock";
import type { DayRange } from "@/lib/domain/reports";

type Err = { message: string; code?: string } | null;
type Request<T> = PromiseLike<{ data: T | null; error: Err }> & {
  setHeader(name: string, value: string): Request<T>;
};
// Keep the client lazy. Reading supabase.rpc during route imports starts Auth before the relay.
const rpc = <T>(fn: string, args: Record<string, unknown>) =>
  supabase.rpc(fn as never, args as never) as unknown as Request<T>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const from = (t: string) => (supabase.from as any).call(supabase, t);

export const newStockKey = () => crypto.randomUUID();
export type ProfitReport = { start: string; end: string; pos: CostFigures; online: CostFigures };
export type ImportStockChange = {
  productId: string;
  count: number;
  previous: number;
  key: string;
  note: string;
};

export const stock = {
  receive: (
    productId: string,
    qty: number,
    unitCost: number | null,
    supplier: string,
    reference: string,
    key: string,
    accessToken: string,
  ) =>
    rpc<string>("receive_stock", {
      p_product_id: productId,
      p_qty: qty,
      p_unit_cost: unitCost,
      p_supplier: supplier,
      p_reference: reference,
      p_idempotency_key: key,
    }).setHeader("Authorization", `Bearer ${accessToken}`),
  adjust: (
    productId: string,
    newCount: number,
    reason: AdjustReason | "import",
    note: string,
    key: string,
    accessToken?: string,
  ) => {
    const request = rpc<string>("adjust_stock", {
      p_product_id: productId,
      p_new_count: newCount,
      p_reason: reason,
      p_note: note,
      p_idempotency_key: key,
    });
    return accessToken ? request.setHeader("Authorization", `Bearer ${accessToken}`) : request;
  },
  setCost: (productId: string, cost: number | null) =>
    rpc<null>("set_product_cost", { p_product_id: productId, p_cost: cost }),
  cost: async (productId: string) => {
    const r = await from("product_costs")
      .select("cost_price")
      .eq("product_id", productId)
      .maybeSingle();
    return { data: (r.data?.cost_price ?? null) as number | null, error: r.error as Err };
  },
  profit: async (shopId: string, r: DayRange) =>
    rpc<ProfitReport>("profit_report_range", { p_shop_id: shopId, p_start: r.start, p_end: r.end }),
};

export async function retryImportStock(
  shopId: string,
  change: ImportStockChange,
  accessToken: string,
) {
  const headers = `Bearer ${accessToken}`;
  const adjustment = await from("stock_adjustments")
    .select("id")
    .eq("shop_id", shopId)
    .eq("product_id", change.productId)
    .eq("idempotency_key", change.key)
    .maybeSingle()
    .setHeader("Authorization", headers);
  if (adjustment.error) return "unconfirmed";
  if (adjustment.data?.id) return "saved";
  const product = await supabase
    .from("products")
    .select("stock")
    .eq("shop_id", shopId)
    .eq("id", change.productId)
    .maybeSingle()
    .setHeader("Authorization", headers);
  if (product.error) return "unconfirmed";
  if (!product.data || product.data.stock !== change.previous) return "changed";
  const result = await stock.adjust(
    change.productId,
    change.count,
    "import",
    change.note,
    change.key,
    accessToken,
  );
  return !result.error && result.data ? "saved" : "unconfirmed";
}
