import { transferChoice } from "@/lib/domain/checkout";
import { selectionSchema } from "@/lib/domain/product-choices";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { guestContactErrors, guestStatusView } from "@/lib/domain/guest-checkout";

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("payment"),
    code: token,
    op: z.enum(["read", "submit"]),
    a: z
      .object({
        rev: z.number().int().optional(),
        amount: z.number().int().optional(),
        photo: z.string().max(174764).optional(),
        reference: z.string().max(96).optional(),
      })
      .strict(),
  }),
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
          payment: transferChoice.optional(),
          product_id: z.string().uuid(),
          selection: selectionSchema.optional(),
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
// Only these fixed RPC names and validated arguments can reach the service client.
async function call(
  name: "guest_pay_v1" | "guest_budget" | "guest_order_status" | "place_guest_order",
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
    Number(request.headers.get("content-length")) > 180000
  )
    return respond({ error: "invalid" }, 400);
  try {
    // Content-Length can be absent on chunked requests. Bound bytes before JSON parsing.
    const reader = request.body?.getReader();
    if (!reader) return respond({ error: "invalid" }, 400);
    const bytes = new Uint8Array(180000);
    let used = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (used + value.byteLength > bytes.length) {
          void reader.cancel().catch(() => {});
          return respond({ error: "invalid" }, 400);
        }
        bytes.set(value, used);
        used += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
    const raw = new TextDecoder().decode(bytes.subarray(0, used));
    const parsed = requestSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return respond({ error: "invalid" }, 400);
    const body = parsed.data;
    if (body.action !== "payment" && used > 16000) return respond({ error: "invalid" }, 400);
    if (body.action === "place") {
      if (mode !== "open") return respond({ error: "off" }, 404);
      if (guestContactErrors(body).length) return respond({ error: "invalid" }, 400);
    }
    const quota = await call("guest_budget", {
      p_action: body.action === "payment" ? "find" : body.action,
    });
    if (quota.error) return unavailable();
    if (quota.data !== true) return respond({ error: "slow" }, 429);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.code));
    const p_digest = Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join(
      "",
    );
    if (body.action === "payment") {
      const { data, error } = await call("guest_pay_v1", {
        digest_hex: p_digest,
        op: body.op,
        a: body.a,
      });
      if (error?.message === "MEDIA_FULL") return respond({ error: "MEDIA_FULL" }, 409);
      return error ? respond({ error: "invalid" }, 400) : respond({ payment: data });
    }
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
          "MEDIA_FULL",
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
