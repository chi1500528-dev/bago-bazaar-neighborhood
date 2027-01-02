import { orderRejection } from "@/lib/domain/checkout";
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
it.each([
  ["", "off"],
  ["unexpected", "off"],
  ["open", "open"],
  ["tracking", "tracking"],
])("publishes only the platform mode %s", async (setting, expected) => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", setting);
  const r = await handleGuestOrder(new Request("https://example.invalid/api/guest-order"));
  expect(await r.json()).toEqual({ mode: expected });
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(rpc).not.toHaveBeenCalled();
});
it("stays off by default and never touches the database", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "off");
  expect((await send(order)).status).toBe(404);
  expect((await send({ action: "find", code: order.code })).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});
it("blocks missing delivery addresses and ordinary order numbers", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  expect((await send({ ...order, method: "delivery" })).status).toBe(400);
  expect((await send({ action: "find", code: "1234" })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it("routes either shop to database validation while open", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  for (const id of [shop, shop.slice(0, -1) + "2"]) {
    rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: 10 });
    expect((await send({ ...order, shop: id })).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith(
      "place_guest_order",
      expect.objectContaining({ p_shop_id: id }),
    );
  }
});
it("stops on failed quota and does not leak the tracking code", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  rpc.mockResolvedValue({ data: false, error: null });
  const r = await send(order);
  expect(r.status).toBe(429);
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(order.code);
});
it("allows lookup only during wind-down and strips customer data", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "tracking");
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
  vi.stubEnv("GUEST_CHECKOUT_MODE", "tracking");
  for (const code of ["17", "bad-code"]) {
    expect((await send({ action: "find", code })).status).toBe(400);
  }
  expect(rpc).not.toHaveBeenCalled();
});
it("passes configured lines intact to guest checkout", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  const selection = { version: 1, variant: shop, addons: { [shop]: 2 } };
  const items = [{ ...order.items[0]!, selection }];
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: 11 });
  expect((await send({ ...order, items })).status).toBe(200);
  expect(rpc).toHaveBeenLastCalledWith(
    "place_guest_order",
    expect.objectContaining({ p_items: items }),
  );
});

it("binds guest proof to the tracking digest and never permits review by code", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  const payment = {
    action: "payment",
    op: "submit",
    code: order.code,
    a: { amount: 500, rev: 0, reference: "test" },
  };
  expect((await send({ ...payment, op: "paid" })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: { state: "pending" } });
  expect(await (await send(payment)).json()).toEqual({ payment: { state: "pending" } });
  expect(rpc).toHaveBeenLastCalledWith("guest_pay_v1", {
    digest_hex: expect.stringMatching(/^[a-f0-9]{64}$/),
    op: "submit",
    a: payment.a,
  });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(order.code);
});

it("releases definite payment quota rejections but preserves uncertain checkout attempts", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  const error = { code: "P0001", message: "MEDIA_FULL" };
  expect(orderRejection(error, 400, true)).toBe("MEDIA_FULL");
  expect(orderRejection(error, 503, true)).toBeNull();
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ error });
  const r = await send(order);
  expect(r.status).toBe(409);
  expect(await r.json()).toEqual({ error: "MEDIA_FULL" });
});
it("stops reading a chunked guest proof at the private payload ceiling", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "open");
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(100000));
      c.enqueue(new Uint8Array(80001));
    },
    cancel,
  });
  const opts = {
    method: "POST",
    body,
    duplex: "half",
    headers: { "content-type": "application/json" },
  };
  const r = await handleGuestOrder(new Request("https://example.invalid/api/guest-order", opts));
  expect(r.status).toBe(400);
  expect(cancel).toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});
it("distinguishes a full receipt store from an invalid guest token", async () => {
  vi.stubEnv("GUEST_CHECKOUT_MODE", "tracking");
  rpc.mockResolvedValueOnce({data:true}).mockResolvedValueOnce({error:{message:"MEDIA_FULL"}});
  const r=await send({action:"payment",code:order.code,op:"submit",a:{rev:0,amount:500,photo:"fixture"}});
  expect(r.status).toBe(409);
  expect(await r.json()).toEqual({error:"MEDIA_FULL"});
});
