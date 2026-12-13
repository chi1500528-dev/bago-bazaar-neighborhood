import { supabase } from "@/integrations/supabase/client";
import { orderTabStatuses, type CustomerOrderTab, type HistoryStatus } from "@/lib/domain/rules";

export const ORDER_PAGE_SIZE = 12;

export async function customerOrders(
  userId: string,
  tab: CustomerOrderTab,
  only: HistoryStatus | null,
  page: number,
  signal?: AbortSignal,
) {
  let query = supabase
    .from("orders")
    .select("id, order_no, status, total, created_at, delivery_method, shops(name)", {
      count: "exact",
    })
    .eq("customer_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  query = query.in("status", orderTabStatuses(tab, only));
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
