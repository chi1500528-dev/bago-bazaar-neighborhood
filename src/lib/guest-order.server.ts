import {selectionSchema} from "@/lib/domain/product-choices";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { guestContactErrors, guestStatusView } from "@/lib/domain/guest-checkout";

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("find"), code: token }),
  z.object({
    action: z.literal("place"),
    code: token,
    shop: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    phone: z.string().trim().max(30),
    address: z.string().trim().max(500),
    method: z.enum(["pickup", "delivery"]),
    items: z
      .array(
        z.object({
          product_id: z.string().uuid(), selection:selectionSchema.optional(),
          quantity: z.number().int().min(1).max(99),
          expected_unit_price: z.number().int().positive(),
        }),
      )
      .min(1)
      .max(50),
  }),
]);
const respond = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
const unavailable = () => respond({ error: "unavailable" }, 503);
// Only these three fixed RPC names and validated arguments can reach the service client.
async function call(
  name: "guest_budget" | "guest_order_status" | "place_guest_order",
  args: Record<string, unknown>,
) {
  return supabaseAdmin.rpc(name as never, args as never) as unknown as Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
}
export async function handleGuestOrder(request: Request) {
  const mode = process.env["GUEST_CHECKOUT_MODE"];
  const enabled = mode === "open" || mode === "tracking";
  if (request.method === "GET") return respond({ mode: enabled ? mode : "off" });
  if (!enabled) return respond({ error: "off" }, 404);
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    Number(request.headers.get("content-length")) > 16000
  )
    return respond({ error: "invalid" }, 400);
  try {
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success) return respond({ error: "invalid" }, 400);
    const body = parsed.data;
    if (body.action === "place") {
      if (mode !== "open") return respond({ error: "off" }, 404);
      if (guestContactErrors(body).length) return respond({ error: "invalid" }, 400);
    }
    const quota = await call("guest_budget", { p_action: body.action });
    if (quota.error) return unavailable();
    if (quota.data !== true) return respond({ error: "slow" }, 429);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.code));
    const p_digest = Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join(
      "",
    );
    if (body.action === "find") {
      const { data, error } = await call("guest_order_status", { p_digest });
      if (error) return unavailable();
      return data
        ? respond(guestStatusView(data as Parameters<typeof guestStatusView>[0]))
        : respond({ error: "invalid" }, 404);
    }
    const { data, error } = await call("place_guest_order", {
      p_digest,
      p_shop_id: body.shop,
      p_items: body.items,
      p_method: body.method,
      p_recipient_name: body.name,
      p_phone: body.phone,
      p_address: body.method === "delivery" ? body.address : "",
    });
    if (error) {
      const reason = error.message.split(":")[0] ?? "";
      if (
        [
          "GUEST_LIMIT",
          "METHOD_UNAVAILABLE",
          "PRICE_CHANGED",
          "OUT_OF_STOCK",
          "PRODUCT_UNAVAILABLE",
          "GUEST_CHECKOUT_OFF",
        ].includes(reason)
      )
        return respond({ error: reason }, 409);
      return unavailable();
    }
    return typeof data === "number" ? respond({ orderNo: data }) : unavailable();
  } catch {
    return unavailable();
  }
}
