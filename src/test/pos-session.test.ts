import { describe, expect, it } from "vitest";
import {
  canApplyScan,
  confirmedPosRejection,
  decodePosRecovery,
  escapeExitsFullscreen,
  inputAfterFailedScan,
  inventoryQuery,
  leaveDecision,
  type CheckoutPayload,
} from "@/lib/domain/pos-session";

const base = { mounted: true, scanShopId: "a", activeShopId: "a" };
describe("POS session safety", () => {
  it("Escape exits full screen only without a nested dialog", () => {
    expect(escapeExitsFullscreen(true, false)).toBe(true);
    expect(escapeExitsFullscreen(true, true)).toBe(false);
    expect(escapeExitsFullscreen(false, false)).toBe(false);
  });
  it("delayed scans never change busy, uncertain, unmounted or other-shop sales", () => {
    expect(canApplyScan({ ...base, lock: "dirty" })).toBe(true);
    expect(canApplyScan({ ...base, lock: "busy" })).toBe(false);
    expect(canApplyScan({ ...base, lock: "uncertain" })).toBe(false);
    expect(canApplyScan({ ...base, lock: "idle", mounted: false })).toBe(false);
    expect(canApplyScan({ ...base, lock: "idle", activeShopId: "b" })).toBe(false);
  });
  it("a failed older scan never overwrites newer scanner input", () => {
    expect(inputAfterFailedScan("", "00123")).toBe("00123");
    expect(inputAfterFailedScan("00456", "00123")).toBe("00456");
  });
  it("deserializes the exact frozen payload only for its owning account and shop", () => {
    const frozen: CheckoutPayload = {
      shopId: "a",
      items: [{ product_id: "p", quantity: 2 }],
      payment: "cash",
      cash: 20000,
      expectedTotal: 15000,
      key: "pos-test-key",
    };
    const snapshot = {
      accountId: "cashier-a",
      payload: frozen,
      lines: [{ productId: "p", name: "A product", unitPrice: 7500, quantity: 2, stock: 9 }],
    };
    expect(decodePosRecovery(JSON.stringify(snapshot), "cashier-a", "a")).toEqual(snapshot);
    expect(() => decodePosRecovery(JSON.stringify(snapshot), "cashier-b", "a")).toThrow();
    expect(() => decodePosRecovery(JSON.stringify(snapshot), "cashier-a", "b")).toThrow();
    snapshot.lines[0]!.quantity = 4;
    expect(() => decodePosRecovery(JSON.stringify(snapshot), "cashier-a", "a")).toThrow();
  });
  it("keeps ambiguous responses and pre-lookup retry errors frozen", () => {
    const outOfStock = { code: "P0001", message: "OUT_OF_STOCK:product" };
    const forbidden = { code: "P0001", message: "FORBIDDEN" };
    expect(
      confirmedPosRejection({ code: "P0001", message: "IDEMPOTENCY_MISMATCH" }, 400, true),
    ).toBeNull();
    expect(confirmedPosRejection(outOfStock, 400, true)).toBe("OUT_OF_STOCK");
    expect(confirmedPosRejection(outOfStock, 502, false)).toBeNull();
    expect(confirmedPosRejection({ message: "Bad Gateway" }, 502, true)).toBeNull();
    expect(confirmedPosRejection(forbidden, 400, true)).toBeNull();
    expect(confirmedPosRejection(forbidden, 400, false)).toBe("FORBIDDEN");
  });
  it("unfinished sales ask, busy or uncertain sales block", () => {
    expect(leaveDecision("idle")).toBe("allow");
    expect(leaveDecision("dirty")).toBe("confirm");
    expect(leaveDecision("busy")).toBe("block");
    expect(leaveDecision("uncertain")).toBe("block");
  });
  it("inventory filters: low 1-5 any visibility, out 0, visibility separate, stable pages", () => {
    expect(inventoryQuery("low", 0)).toEqual({
      stock: { gte: 1, lte: 5 },
      active: null,
      from: 0,
      to: 14,
    });
    expect(inventoryQuery("out", 1)).toMatchObject({
      stock: { lte: 0 },
      active: null,
      from: 15,
      to: 29,
    });
    expect(inventoryQuery("hidden", 0)).toMatchObject({ stock: null, active: false });
    expect(inventoryQuery("active", -3)).toMatchObject({ active: true, from: 0 });
  });
});
