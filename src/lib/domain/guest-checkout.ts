// Guest checkout pilot rules (owner decisions, Dec 12 2026). The database function
// place_guest_order (supabase/pending/guest-checkout.sql, not applied) is the
// authority; these mirror it for the form and for tests. Platform-neutral.
import type { OrderStatus } from "./rules";

/** Open guest orders allowed per phone number per shop. */
export const GUEST_OPEN_ORDER_LIMIT = 2;

/** Completed and cancelled orders never count toward the limit. */
export function countsTowardGuestLimit(status: OrderStatus) {
  return status !== "completed" && status !== "cancelled";
}

/** Match the server’s Myanmar international and national phone keys. */
export function guestPhoneKey(phone: string) {
  return phone.replace(/\D/g, "").replace(/^(?:00)?959/, "09");
}

type ExistingGuestOrder = { phone: string; status: OrderStatus; idempotencyKey: string };

/** A retry of the same request is always allowed and uses no extra slot. */
export function guestOrderAllowed(
  existing: ExistingGuestOrder[],
  request: { phone: string; idempotencyKey: string },
): "ok" | "replay" | "limit" {
  if (existing.some((o) => o.idempotencyKey === request.idempotencyKey)) return "replay";
  const key = guestPhoneKey(request.phone);
  const open = existing.filter(
    (o) => guestPhoneKey(o.phone) === key && countsTowardGuestLimit(o.status),
  ).length;
  return open >= GUEST_OPEN_ORDER_LIMIT ? "limit" : "ok";
}

export type GuestContactError = "name" | "phone" | "address";

/** Name and phone always; an address only for delivery. */
export function guestContactErrors(input: {
  name: string;
  phone: string;
  method: "delivery" | "pickup";
  address: string;
}): GuestContactError[] {
  const errors: GuestContactError[] = [];
  if (!input.name.trim()) errors.push("name");
  const digits = guestPhoneKey(input.phone);
  if (digits.length < 6 || digits.length > 15 || !/^[0-9+\-\s]+$/.test(input.phone.trim()))
    errors.push("phone");
  if (input.method === "delivery" && !input.address.trim()) errors.push("address");
  return errors;
}

/** The private status page never carries the customer's name, phone or address. */
export function guestStatusView(order: {
  order_no: number;
  status: OrderStatus;
  delivery_method: "delivery" | "pickup";
  total: number;
  items: { name: string; quantity: number; line_total: number }[];
  shop: { name: string; slug?: string; phone?: string | null };
}) {
  const phone = order.shop.phone?.trim();
  return {
    status: order.status,
    method: order.delivery_method,
    total: order.total,
    items: order.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      lineTotal: i.line_total,
    })),
    shopName: order.shop.name,
    ...(order.shop.slug && /^[a-z0-9-]+$/.test(order.shop.slug)
      ? { shopSlug: order.shop.slug }
      : {}),
    ...(phone ? { callShop: phone } : {}),
  };
}
