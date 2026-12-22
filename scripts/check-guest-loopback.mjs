// Run only against the disposable platform fixture, never a hosted project.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const shop = "11111111-1111-4111-8111-111111111110",
  product = "22222222-2222-4222-8222-222222222220";
const post = async (body) => {
  const r = await fetch("http://127.0.0.1:4703/api/guest-order", {
    redirect: "error",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  return { status: r.status, data: result };
};
const token = () => randomBytes(32).toString("base64url");
const order = {
  action: "place",
  shop,
  name: "Fixture Guest",
  phone: "09" + String(randomBytes(4).readUInt32BE()).padStart(10, "0"),
  address: "",
  method: "pickup",
  items: [{ product_id: product, quantity: 1, expected_unit_price: 15000 }],
  code: token(),
};
const both = await Promise.all([post(order), post(order)]);
console.log(
  "placement status",
  both.map((r) => r.status),
);
assert.ok(both[0].data.orderNo);
assert.equal(both[0].data.orderNo, both[1].data.orderNo);
const find = (code) => post({ action: "find", code });
const status = await find(order.code);
assert.equal(status.data.total, 15000);
assert.deepEqual(
  Object.keys(status.data).sort(),
  ["callShop", "items", "method", "shopName", "shopSlug", "status", "total"].sort(),
);
assert.equal((await find(String(both[0].data.orderNo))).status, 400);
assert.equal((await find(token())).status, 404);
assert.equal(
  (await post({ ...order, shop: "11111111-1111-4111-8111-111111111111", code: token() })).status,
  409,
);
assert.equal((await post({ ...order, method: "delivery", code: token() })).status, 400);
const cap = await Promise.all(
  ["+95 " + order.phone.slice(1), order.phone].map((phone) =>
    post({ ...order, phone, method: "delivery", address: "Test road", code: token() }),
  ),
);
assert.equal(cap.filter((r) => r.data.orderNo).length, 1);
assert.equal(cap.filter((r) => r.data.error === "GUEST_LIMIT").length, 1);
console.log("PASS local HTTP concurrent retries, cap, delivery, privacy and independent lookup");
