// Pure business rules shared by web and future native apps. The database
// re-enforces every rule here; these exist for instant UI feedback.

export type OrderStatus =
  "pending" | "confirmed" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";
export type DeliveryMethod = "delivery" | "pickup";

export function formatMMK(n: number, lang: "my" | "en" = "my") {
  const num = new Intl.NumberFormat("en-US").format(Math.round(n));
  return lang === "my" ? `${num} ကျပ်` : `${num} MMK`;
}

export function effectivePrice(p: { price: number; sale_price: number | null }) {
  return p.sale_price != null && p.sale_price < p.price ? p.sale_price : p.price;
}

export function discountPercent(p: { price: number; sale_price: number | null }) {
  if (p.sale_price == null || p.sale_price >= p.price || p.price <= 0) return 0;
  return Math.round(((p.price - p.sale_price) / p.price) * 100);
}

export interface CartLine {
  lineId?: string;
  removed?: number;
  productId: string;
  shopId: string;
  name: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  stock: number;
}

export type AddResult = { ok: true; lines: CartLine[] } | { ok: false; reason: "out_of_stock" };

export function addToCart(lines: CartLine[], item: CartLine): AddResult {
  const existing = lines.find((l) => l.productId === item.productId && l.shopId === item.shopId);
  const nextQty = (existing?.quantity ?? 0) + item.quantity;
  if (nextQty > item.stock) return { ok: false, reason: "out_of_stock" };
  if (existing)
    return {
      ok: true,
      lines: lines.map((l) =>
        l === existing
          ? {
              ...l,
              name: item.name,
              image: item.image,
              stock: item.stock,
              unitPrice: item.unitPrice,
              quantity: nextQty,
            }
          : l,
      ),
    };
  return { ok: true, lines: [...lines, { ...item, lineId: crypto.randomUUID() }] };
}

/** Delivery cost depends on distance and is agreed in person, so it is never added here. */
export function cartTotals(lines: CartLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  return { subtotal, total: subtotal };
}

/**
 * Cart numbers shown to customers: `lines` (distinct products) for the Cart title and every Cart
 * badge, `units` for the summary and each shop's Checkout button, `shops` for the summary.
 */
export function cartCounts(lines: readonly Pick<CartLine, "shopId" | "quantity">[]) {
  return {
    lines: lines.length,
    units: lines.reduce((n, line) => n + line.quantity, 0),
    shops: new Set(lines.map((line) => line.shopId)).size,
  };
}

/** Next statuses a merchant may set. Mirrors public.update_order_status. */
export function merchantNextStatuses(status: OrderStatus, method: DeliveryMethod): OrderStatus[] {
  switch (status) {
    case "pending":
      return ["confirmed", "cancelled"];
    // A confirmed order goes straight to its hand-over step; Preparing is no longer required,
    // but orders already saved as Preparing stay actionable. Mirrors update_order_status.
    case "confirmed":
    case "preparing":
      return [method === "pickup" ? "ready" : "out_for_delivery", "cancelled"];
    case "ready":
    case "out_for_delivery":
      return ["completed"];
    default:
      return [];
  }
}

export function customerCanCancel(status: OrderStatus) {
  return status === "pending";
}

export function errorKey(message: string | undefined) {
  const code = (message ?? "").split(":")[0]!.trim();
  const known = [
    "SHOP_UNAVAILABLE",
    "METHOD_UNAVAILABLE",
    "OUT_OF_STOCK",
    "PRODUCT_UNAVAILABLE",
    "INVALID_TRANSITION",
  ];
  type K =
    | "err.SHOP_UNAVAILABLE"
    | "err.METHOD_UNAVAILABLE"
    | "err.OUT_OF_STOCK"
    | "err.PRODUCT_UNAVAILABLE"
    | "err.INVALID_TRANSITION"
    | "err.generic";
  return (known.includes(code) ? `err.${code}` : "err.generic") as K;
}

export function slugify(s: string) {
  const base = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base || "shop"}-${Math.random().toString(36).slice(2, 7)}`;
}

/** New passwords: at least 8 characters and at least one digit. */
export function passwordOk(pw: string) {
  return pw.length >= 8 && /\d/.test(pw);
}

/** Operational stock levels (merchant only): out = 0, low = 1..5, in stock > 5.
 *  Online visibility is a separate dimension, so hidden-online products still count. */
export const LOW_STOCK_AT = 5;
export function isLowStock(p: { stock: number; is_active?: boolean }) {
  return p.stock >= 1 && p.stock <= LOW_STOCK_AT;
}
export function stockLevel(stock: number): "out" | "low" | "in" {
  return stock <= 0 ? "out" : stock <= LOW_STOCK_AT ? "low" : "in";
}

/* ---------- In-store checkout (display only; public.pos_checkout is the authority) ---------- */
export const PAY_METHODS = ["cash", "kbzpay", "wave", "other"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

/** Change for cash sales. null = no cash amount entered or not a cash sale; "too_low" = less than total. */
export function cashChange(
  method: PayMethod,
  total: number,
  received: number | null,
): number | null | "too_low" {
  if (method !== "cash" || received == null) return null;
  return received < total ? "too_low" : received - total;
}

/** Lines whose current price differs from the price shown when they were added. */
export function changedPrices<T extends { productId: string; unitPrice: number }>(
  lines: T[],
  current: Record<string, number>,
) {
  return lines.filter(
    (l) => current[l.productId] !== undefined && current[l.productId] !== l.unitPrice,
  );
}

/** Calendar date (YYYY-MM-DD) in Myanmar time — "today" for daily sales. */
export function yangonDay(d: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Shop order-list tabs: every order status sits in exactly one tab. */
export const MERCHANT_ORDER_TABS = {
  new: ["pending"],
  progress: ["confirmed", "preparing", "ready", "out_for_delivery"],
  history: ["completed", "cancelled"],
} as const;
export type MerchantOrderTab = keyof typeof MERCHANT_ORDER_TABS;
/** Customer order-list tabs: Active is everything not yet completed or cancelled. */
export const CUSTOMER_ORDER_TABS = {
  active: ["pending", "confirmed", "preparing", "ready", "out_for_delivery"],
  history: ["completed", "cancelled"],
} as const;
export type CustomerOrderTab = keyof typeof CUSTOMER_ORDER_TABS;
export const HISTORY_STATUSES = ["completed", "cancelled"] as const;
export type HistoryStatus = (typeof HISTORY_STATUSES)[number];

/** Statuses a tab lists; History may be narrowed to one of its two statuses. */
export function orderTabStatuses(
  tab: MerchantOrderTab | CustomerOrderTab,
  only?: HistoryStatus | null,
): OrderStatus[] {
  if (tab === "history") return only ? [only] : [...HISTORY_STATUSES];
  return tab === "active" ? [...CUSTOMER_ORDER_TABS.active] : [...MERCHANT_ORDER_TABS[tab]];
}

export function merchantTabCounts(statuses: readonly string[]) {
  const counts: Record<MerchantOrderTab, number> = { new: 0, progress: 0, history: 0 };
  for (const tab of Object.keys(MERCHANT_ORDER_TABS) as MerchantOrderTab[])
    counts[tab] = statuses.filter((s) =>
      (MERCHANT_ORDER_TABS[tab] as readonly string[]).includes(s),
    ).length;
  return counts;
}

/** New opens first while orders wait; History only when it alone has orders to show. */
export function defaultMerchantOrderTab(
  counts: Partial<Record<MerchantOrderTab, number>>,
): MerchantOrderTab {
  if ((counts.new ?? 0) > 0) return "new";
  if (!(counts.progress ?? 0) && (counts.history ?? 0) > 0) return "history";
  return "progress";
}
/** Active products at or below the low-stock line, lowest stock first. */
export function lowStockList<T extends { stock: number; is_active: boolean }>(rows: T[]) {
  return rows.filter(isLowStock).sort((a, b) => a.stock - b.stock);
}

/** Customer chips are display groups only; legacy preparing remains in progress, never a new action. */
export type CustomerOrderChip = "pending" | "progress" | "completed" | "cancelled";
export function customerChipStatuses(tab: CustomerOrderTab, chip?: CustomerOrderChip | null): OrderStatus[] {
  if (tab === "history") return chip === "completed" || chip === "cancelled" ? [chip] : [...CUSTOMER_ORDER_TABS.history];
  if (chip === "pending") return ["pending"];
  if (chip === "progress") return [...CUSTOMER_ORDER_TABS.active].filter(s => s !== "pending");
  return [...CUSTOMER_ORDER_TABS.active];
}
export function customerStatus(status: string) { return status === "preparing" ? "confirmed" : status; }
export function customerProgress(status: string) {
  return status === "completed" ? 3 : status === "ready" || status === "out_for_delivery" ? 2 : status === "confirmed" || status === "preparing" ? 1 : 0;
}
