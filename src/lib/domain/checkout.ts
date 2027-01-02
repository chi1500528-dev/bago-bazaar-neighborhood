import { lineKey, selectionSchema } from "@/lib/domain/product-choices";
import { z } from "zod";
import { effectivePrice, type CartLine } from "./rules";

const quoteLine = z.object({
  product_id: z.string().min(1),
  selection: selectionSchema.optional(),
  quantity: z.number().int().min(1).max(99),
  expected_unit_price: z.number().int().positive(),
});

const orderIntent = z.object({
  accountId: z.string().min(1),
  shopName: z.string(),
  // Local only. Never add browser cart metadata to the order RPC.
  cartSnapshot: z
    .array(
      z.object({
        productId: z.string(),
        lineId: z.string().optional(),
        removed: z.number().int().nonnegative(),
      }),
    )
    .optional(),
  saveAddress: z.boolean(),
  defaultAddress: z.boolean(),
  payload: z.object({
    p_shop_id: z.string().min(1),
    p_items: z.array(quoteLine).min(1).max(50),
    p_method: z.enum(["delivery", "pickup"]),
    p_recipient_name: z.string().min(1),
    p_phone: z.string().min(1),
    p_township_id: z.string().nullable(),
    p_address: z.string(),
    p_note: z.string(),
    p_idempotency_key: z.string().min(8),
  }),
});

export type OrderIntent = z.infer<typeof orderIntent>;

export function subtractPurchase(cart: CartLine[], intent: OrderIntent): CartLine[] {
  const { p_shop_id, p_items } = intent.payload;
  return cart.flatMap((line) => {
    if (line.shopId !== p_shop_id) return [line];
    const item = p_items.find((i) => lineKey(i.product_id, i.selection) === line.productId);
    const original = intent.cartSnapshot?.find((i) => i.productId === line.productId);
    if (!item || original?.lineId !== line.lineId) return [line];
    // Decrements during recovery already removed some of the original units.
    const removed = Math.max(0, (line.removed ?? 0) - (original?.removed ?? 0));
    const quantity = line.quantity - Math.max(0, item.quantity - removed);
    // A second recovery of this order must never consume the remainder.
    return quantity > 0 ? [{ ...line, quantity, lineId: crypto.randomUUID(), removed: 0 }] : [];
  });
}

export function orderRecoveryPrefix(accountId: string) {
  return `bm.checkout.pending.v1:${encodeURIComponent(accountId)}:`;
}

export function orderRecoveryKey(accountId: string, shopId: string) {
  return orderRecoveryPrefix(accountId) + encodeURIComponent(shopId);
}

export function parseOrderIntent(raw: string, accountId: string, key: string) {
  const intent = orderIntent.parse(JSON.parse(raw));
  if (
    intent.accountId !== accountId ||
    key !== orderRecoveryKey(accountId, intent.payload.p_shop_id)
  ) {
    throw new Error("Order recovery scope mismatch");
  }
  return intent;
}

type ProductQuote = {
  id: string;
  shop_id: string;
  price: number;
  sale_price: number | null;
  stock: number;
  is_active: boolean;
};

export function quoteCheckout(
  cart: CartLine[],
  products: ProductQuote[],
  shopId: string,
): { lines: CartLine[] } | { error: string } {
  if (!cart.length || cart.length > 50) return { error: "INVALID_ITEMS" };
  const rows = new Map(products.map((p) => [p.id, p]));
  const lines = [];
  for (const item of cart) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return { error: "INVALID_QUANTITY" };
    }
    const p = rows.get(item.productId);
    if (
      !p ||
      item.shopId !== shopId ||
      p.shop_id !== shopId ||
      !p.is_active ||
      effectivePrice(p) <= 0
    ) {
      return { error: "PRODUCT_UNAVAILABLE" };
    }
    if (p.stock < item.quantity) return { error: "OUT_OF_STOCK" };
    lines.push({ ...item, unitPrice: effectivePrice(p), stock: p.stock });
  }
  return { lines };
}

export function matchesOrderCart(cart: CartLine[], intent: OrderIntent) {
  return (
    cart.length === intent.payload.p_items.length &&
    cart.every(
      (line) =>
        line.shopId === intent.payload.p_shop_id &&
        intent.payload.p_items.some(
          (item) =>
            lineKey(item.product_id, item.selection) === line.productId &&
            item.quantity === line.quantity,
        ),
    )
  );
}

export function orderRejection(
  error: { message: string; code?: string },
  status: number,
  retry: boolean,
) {
  if (error.code !== "P0001" || status < 400 || status >= 500) return null;
  const reason = error.message.split(":", 1)[0] ?? "";
  // Auth and key validation precede lookup, so they cannot resolve an earlier attempt.
  if (["AUTH_REQUIRED", "INVALID_KEY"].includes(reason)) return retry ? null : reason;
  return [
    "SHOP_UNAVAILABLE",
    "METHOD_UNAVAILABLE",
    "INVALID_CONTACT",
    "INVALID_ADDRESS",
    "INVALID_ITEMS",
    "INVALID_QUANTITY",
    "PRODUCT_UNAVAILABLE",
    "OUT_OF_STOCK",
    "PRICE_CHANGED",
  ].includes(reason)
    ? reason
    : null;
}

/** Payment choices shown at Checkout. Only cash on delivery / at pickup can place an order. */
export const PAYMENT_CHOICES = ["cod", "kbz", "wave"] as const;
export type PaymentChoice = (typeof PAYMENT_CHOICES)[number];
/** KBZPay and WavePay are shown but not connected: an order may only be placed with COD. */
export function paymentAvailable(choice: PaymentChoice) {
  return choice === "cod";
}
