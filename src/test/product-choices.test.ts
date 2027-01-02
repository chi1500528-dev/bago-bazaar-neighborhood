import { expect, it } from "vitest";
import {
  combinations,
  resolveSelection,
  itemFor,
  lineKey,
  selectionSchema,
  type Options,
} from "@/lib/domain/product-choices";
import { subtractPurchase, type OrderIntent } from "@/lib/domain/checkout";
import { decodePosRecovery } from "@/lib/domain/pos-session";
const pid = "10000000-1111-4111-8111-111111111111",
  variant = pid.replace("1", "2"),
  egg = pid.replace("1", "3"),
  hot = pid.replace("1", "4");
const p = {
  id: pid,
  name: "Lunch",
  price: 500,
  sale_price: null,
  stock: 10,
  images: ["base"],
  has_choices: true,
};
const config: Options = {
  revision: 10,
  version: 1,
  groups: [{ name: "Sides", min: 1, max: 2, ids: [egg, hot] }],
  variants: [{ id: variant, attrs: { Size: "L" }, stock: 4, price: 1500, image: "large" }],
  addons: [
    { id: egg, stock: 3, name: "Egg", price: 200, enabled: true },
    { id: hot, stock: null, name: "Hot", price: 0, enabled: true },
  ],
};
const pick = { version: 1, variant, addons: { [egg]: 2 } },
  id = lineKey(pid, pick);
const line = {
  productId: id,
  shopId: "s",
  name: "Lunch",
  stock: 1,
  unitPrice: 1900,
  quantity: 1,
  image: null,
};
const items = [{ ...itemFor(id), expected_unit_price: 1900, quantity: 1 }];
it("combines unique attribute values with an expansion bound", () => {
  expect(combinations({ Size: ["M", "M", "L"], Color: ["Blue", "Green"] })).toHaveLength(4);
  expect(combinations({ Size: Array.from({ length: 101 }, (_, i) => String(i)) })).toEqual([]);
});
it("binds the variant image, unit delta and limiting component", () => {
  expect(resolveSelection(p, config, pick)).toMatchObject({
    valid: true,
    value: { id, images: ["large", "base"], stock: 1, price: 1900 },
  });
  expect(resolveSelection(p, config, { ...pick, addons: { [hot]: 1 } })).toMatchObject({
    valid: true,
    value: { price: 1500, stock: 4 },
  });
});
it("rejects stale versions, missing variants, unavailable and unrecognized extras", () => {
  for (const patch of [
    { version: 0 },
    { variant: null },
    { addons: {} },
    { addons: { [pid]: 1 } },
    { addons: { [hot]: 3 } },
    { addons: { [egg]: -1 } },
  ])
    expect(resolveSelection(p, config, { ...pick, ...patch }).valid).toBe(false);
  expect(
    resolveSelection(
      p,
      { ...config, addons: config.addons.map((a) => ({ ...a, enabled: false })) },
      pick,
    ).valid,
  ).toBe(false);
});
it("uses canonical keys across draft recovery, cart subtraction and plain items", () => {
  expect(lineKey(pid, { ...pick, addons: { [egg]: 1, [hot]: 1 } })).toBe(
    lineKey(pid, { ...pick, addons: { [hot]: 1, [egg]: 1 } }),
  );
  expect(itemFor(pid)).toEqual({ product_id: pid });
  expect(selectionSchema.parse(itemFor(id).selection)).toEqual(pick);
  const other = { ...line, productId: lineKey(pid, { ...pick, addons: { [hot]: 1 } }) };
  expect(
    subtractPurchase([line, other], { payload: { p_shop_id: "s", p_items: items } } as OrderIntent),
  ).toEqual([other]);
  const draft = {
    accountId: "a",
    payload: {
      key: "12345678",
      items,
      payment: "cash",
      cash: 1900,
      shopId: "s",
      expectedTotal: 1900,
    },
    lines: [line],
  };
  expect(decodePosRecovery(JSON.stringify(draft), "a", "s").lines[0]!.productId).toBe(id);
});
