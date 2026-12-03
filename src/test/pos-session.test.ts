import { describe, expect, it } from "vitest";
import {
  afterCheckoutError,
  canApplyScan,
  escapeExitsFullscreen,
  inputAfterFailedScan,
  inventoryQuery,
  leaveDecision,
  payloadToSend,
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
  it("uncertain retries reuse the frozen payload and key", () => {
    const frozen: CheckoutPayload = {
      shopId: "a",
      items: [{ product_id: "p", quantity: 2 }],
      payment: "cash",
      cash: 20000,
      expectedTotal: 15000,
      key: "k1",
    };
    const sent = payloadToSend(frozen, () => ({ ...frozen, payment: "kbzpay", key: "k2" }));
    expect(sent).toBe(frozen);
    expect(payloadToSend(null, () => ({ ...frozen, key: "k2" })).key).toBe("k2");
  });
  it("idempotency mismatch keeps the sale locked with the same key", () => {
    expect(afterCheckoutError("IDEMPOTENCY_MISMATCH")).toEqual({ unlock: false, newKey: false });
    expect(afterCheckoutError("OUT_OF_STOCK")).toEqual({ unlock: true, newKey: true });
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
