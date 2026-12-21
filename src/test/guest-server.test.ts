import { afterEach, it, vi, expect } from "vitest";
import { handleGuestOrder } from "@/lib/guest-order.server";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
const shop = "11111111-1111-4111-8111-111111111110";
const order = {
  action: "place",
  code: "x".repeat(43),
  name: "Guest",
  phone: "0912345678",
  address: "",
  method: "pickup",
  shop,
  items: [{ product_id: shop, quantity: 1, expected_unit_price: 500 }],
};
function send(data: unknown) {
  return handleGuestOrder(
    new Request("https://example.invalid/api/guest-order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    }),
  );
}
afterEach(() => {
  vi.unstubAllEnvs();
  rpc.mockReset();
});
it("stays off without a pilot and never touches the database", async () => {
  vi.stubEnv("GUEST_CHECKOUT_SHOP_ID", "");
  vi.stubEnv("GUEST_TRACKING_ENABLED", "");
  expect((await send(order)).status).toBe(404);
  expect((await send({ action: "find", code: order.code })).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});
it("blocks other shops, missing delivery addresses and ordinary order numbers", async () => {
  vi.stubEnv("GUEST_CHECKOUT_SHOP_ID", shop);
  expect((await send({ ...order, shop: shop.slice(0, -1) + "2" })).status).toBe(404);
  expect((await send({ ...order, method: "delivery" })).status).toBe(400);
  expect((await send({ action: "find", code: "1234" })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it("stops on failed quota and does not leak the tracking code", async () => {
  vi.stubEnv("GUEST_CHECKOUT_SHOP_ID", shop);
  rpc.mockResolvedValue({ data: false, error: null });
  const r = await send(order);
  expect(r.status).toBe(429);
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(order.code);
});
it("allows lookup only during wind-down and strips customer data", async () => {
  vi.stubEnv("GUEST_TRACKING_ENABLED", "true");
  vi.stubEnv("GUEST_CHECKOUT_SHOP_ID", "");
  expect((await send(order)).status).toBe(404);
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({
    data: {
      order_no: 17,
      shop: { name: "Shop" },
      items: [],
      phone: "private",
      address: "private",
      recipient_name: "private",
    },
  });
  const r = await send({ action: "find", code: order.code });
  expect(r.status).toBe(200);
  const result = await r.text();
  expect(result).not.toContain("private");
  expect(result).not.toContain("orderNo");
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(order.code);
});

it("rejects ordinary order numbers and malformed tracking tokens before lookup", async () => {
  vi.stubEnv("GUEST_TRACKING_ENABLED", "true");
  for (const code of ["17", "bad-code"]) {
    expect((await send({ action: "find", code })).status).toBe(400);
  }
  expect(rpc).not.toHaveBeenCalled();
});
