import { supabase } from "@/integrations/supabase/client";
import { staffAccess, type Assignment } from "./staff-access";
import type { PendingPosSale } from "./domain/pos-session";
import type { CheckoutResult, Day } from "./pos";
import {lineKey} from "@/lib/domain/product-choices";
export type StaffScope = { account: string; shop: Assignment; recheck: () => void };
export const staffUnreadKey = ({ account, shop }: StaffScope) =>
  ["staff-unread", account, shop.membership, shop.slug] as const;
type Args = Record<string, unknown>;
function request(s: StaffScope, op: string, a: Args) {
  return supabase.rpc(
    "staff_workspace_v1" as never,
    { p_member: s.shop.membership, p_slug: s.shop.slug, op, a } as never,
  );
}
export async function workspace<T>(s: StaffScope, op: string, a: Args = {}): Promise<T> {
  const { data, error } = await request(s, op, a);
  if (error || data == null) {
    s.recheck();
    throw new Error("Unavailable");
  }
  return data as T;
}
export async function staffWrite(s: StaffScope, op: string, a: Args) {
  const r = await staffAccess<{ conflict?: boolean }>(op, {
    key: crypto.randomUUID(),
    ...a,
    slug: s.shop.slug,
    membership: s.shop.membership,
  });
  if (!r || r.conflict) {
    s.recheck();
    throw new Error("Unavailable");
  }
  return r;
}
export async function staffCheckout(s: StaffScope, r: PendingPosSale, token: string) {
  const { shopId, items, ...payload } = r.payload;
  if (shopId !== "staff:" + s.shop.membership) throw new Error("Unavailable");
  const reply = await request(s, "checkout", {
    ...payload,
    items: items.map((i) => ({
      ...i,
      price: r.lines.find((l) => l.productId === lineKey(i.product_id,i.selection))?.unitPrice,
    })),
  }).setHeader("Authorization", "Bearer " + token);
  if (!reply.data) s.recheck();
  return { ...reply, data: reply.data as CheckoutResult | null };
}
export async function staffDay(
  s: StaffScope,
  day: string,
): Promise<Awaited<ReturnType<typeof import("./pos").pos.day>>> {
  return { data: await workspace<Day>(s, "day", { day }), error: null };
}
type Product = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  images: string[];
  stock: number;
  price: number;
  sale_price: number | null;
};
export async function staffCatalog(s: StaffScope, a: Args = {}) {
  return { data: (await workspace<{ rows: Product[] }>(s, "catalog", a)).rows, error: null };
}
