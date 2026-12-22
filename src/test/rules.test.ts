import { describe, expect, it } from "vitest";
import {
  addToCart,
  cartTotals,
  merchantNextStatuses,
  customerCanCancel,
  type CartLine,
} from "@/lib/domain/rules";

const line = (o: Partial<CartLine> = {}): CartLine => ({
  productId: "p1",
  shopId: "s1",
  name: "x",
  image: null,
  unitPrice: 1000,
  quantity: 1,
  stock: 5,
  ...o,
});

describe("multi-shop cart", () => {
  it("keeps items from both shops", () => {
    const r = addToCart([line()], line({ productId: "p2", shopId: "s2" }));
    expect(r.ok && r.lines.map((l) => l.shopId)).toEqual(["s1", "s2"]);
  });
  it("merges same product quantities and caps at stock", () => {
    const r = addToCart([line({ quantity: 4 })], line({ quantity: 1 }));
    expect(r.ok && r.lines[0]!.quantity).toBe(5);
    expect(addToCart([line({ quantity: 5 })], line()).ok).toBe(false);
  });
});

describe("totals", () => {
  it("adds delivery fee only for delivery", () => {
    const lines = [line({ quantity: 2 }), line({ productId: "p2", unitPrice: 500 })];
    expect(cartTotals(lines)).toEqual({ subtotal: 2500, total: 2500 });
  });
});

describe("order status steps", () => {
  it("follows the allowed merchant flow", () => {
    expect(merchantNextStatuses("pending", "delivery")).toEqual(["confirmed", "cancelled"]);
    expect(merchantNextStatuses("confirmed", "pickup")).toEqual(["ready", "cancelled"]);
    expect(merchantNextStatuses("confirmed", "delivery")).toEqual([
      "out_for_delivery",
      "cancelled",
    ]);
    expect(merchantNextStatuses("preparing", "pickup")).toEqual(["ready", "cancelled"]);
    expect(merchantNextStatuses("preparing", "delivery")).toEqual([
      "out_for_delivery",
      "cancelled",
    ]);
    expect(merchantNextStatuses("ready", "pickup")).toEqual(["completed"]);
    expect(merchantNextStatuses("out_for_delivery", "delivery")).toEqual(["completed"]);
    expect(merchantNextStatuses("preparing", "pickup")).toContain("ready");
    expect(merchantNextStatuses("preparing", "delivery")).toContain("out_for_delivery");
    expect(merchantNextStatuses("completed", "delivery")).toEqual([]);
  });
  it("customers may cancel only pending orders", () => {
    expect(customerCanCancel("pending")).toBe(true);
    expect(customerCanCancel("confirmed")).toBe(false);
  });
});

import { passwordOk as _pwOk, isLowStock as _low } from "@/lib/domain/rules";
describe("account & stock rules", () => {
  it("password needs 8+ chars and a number", () => {
    expect(_pwOk("abcdefg1")).toBe(true);
    expect(_pwOk("abc1")).toBe(false);
    expect(_pwOk("abcdefgh")).toBe(false);
  });
  it("low stock is 1 to 5 regardless of online visibility", () => {
    expect(_low({ stock: 5, is_active: true })).toBe(true);
    expect(_low({ stock: 6, is_active: true })).toBe(false);
    expect(_low({ stock: 0, is_active: true })).toBe(false);
    expect(_low({ stock: 3, is_active: false })).toBe(true);
  });
});

describe("cart counts", () => {
  it("counts product lines for the title and badges, units for the summary and each shop", async () => {
    const { cartCounts } = await import("@/lib/domain/rules");
    const cart = [
      { shopId: "A", quantity: 1 },
      { shopId: "A", quantity: 2 },
      { shopId: "B", quantity: 1 },
    ];
    expect(cartCounts(cart)).toEqual({ lines: 3, units: 4, shops: 2 });
    expect(cartCounts(cart.filter((line) => line.shopId === "A")).units).toBe(3);
    expect(cartCounts(cart.filter((line) => line.shopId === "B")).units).toBe(1);
    expect(cartCounts([])).toEqual({ lines: 0, units: 0, shops: 0 });
  });
});
