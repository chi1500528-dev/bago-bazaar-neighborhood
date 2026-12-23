import { supabase } from "@/integrations/supabase/client";
import { orderTabStatuses, customerChipStatuses, type CustomerOrderChip, type CustomerOrderTab, type HistoryStatus } from "@/lib/domain/rules";

export const ORDER_PAGE_SIZE = 12;

export async function customerOrders(
  userId: string,
  tab: CustomerOrderTab,
  only: HistoryStatus | null,
  page: number,
  signal?: AbortSignal,
  options?: { chip?: CustomerOrderChip | undefined; q?: string | undefined },
) {
  let query = supabase
    .from("orders")
    .select("id, order_no, status, total, subtotal, created_at, delivery_method, shops(name)", {
      count: "exact",
    })
    .eq("customer_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  query = query.in("status", options ? customerChipStatuses(tab, options.chip) : orderTabStatuses(tab, only));
  if (options?.q?.trim()) {
    const term = options.q.replace(/[%_,()]/g, " ").trim();
    const shops = await supabase.from("shops").select("id").ilike("name", `%${term}%`);
    if (shops.error) throw shops.error;
    const ids = (shops.data ?? []).map(s => s.id);
    const number = term.replace(/^#/, "");
    const clauses = [...(/^\d+$/.test(number) ? [`order_no.eq.${Number(number)}`] : []), ...(ids.length ? [`shop_id.in.(${ids.join(",")})`] : [])];
    if (!clauses.length) return { rows: [], count: 0 };
    query = query.or(clauses.join(","));
  }
  query = query.range(page * ORDER_PAGE_SIZE, (page + 1) * ORDER_PAGE_SIZE - 1);
  if (signal) query = query.abortSignal(signal);
  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: data ?? [], count: count ?? 0 };
}

export async function clearOwnWishlist(userId: string) {
  if (!userId) throw new Error("Authentication required");
  // Existing RLS remains authoritative; scope the mutation explicitly as well.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase.from as any)("wishlist_items").delete().eq("user_id", userId);
  if (error) throw error;
}

export async function customerOrderCounts(userId: string, tab: CustomerOrderTab) {
  const chips = tab === "active" ? [undefined, "pending", "progress"] as const : [undefined, "completed", "cancelled"] as const;
  const counts = await Promise.all(chips.map(async chip => {
    const { count, error } = await supabase.from("orders").select("id", { count: "exact", head: true }).eq("customer_id", userId).in("status", customerChipStatuses(tab, chip));
    if (error) throw error; return [chip ?? "all", count ?? 0] as const;
  }));
  return Object.fromEntries(counts) as Record<string, number>;
}
