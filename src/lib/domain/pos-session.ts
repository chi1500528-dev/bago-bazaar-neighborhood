/** Platform-neutral POS session safety rules (no DOM/React). */
export type PosLock = "idle" | "dirty" | "busy" | "uncertain";

/** A delayed barcode result may change the sale only while the same shop's sale is open and unlocked. */
export function canApplyScan(s: {
  lock: PosLock;
  mounted: boolean;
  scanShopId: string;
  activeShopId: string;
}) {
  return (
    s.mounted && s.scanShopId === s.activeShopId && s.lock !== "busy" && s.lock !== "uncertain"
  );
}

/** After a failed lookup, restore the scanned code only when the cashier has not started typing a newer one. */
export function inputAfterFailedScan(current: string, failedCode: string) {
  return current.trim() === "" ? failedCode : current;
}

/** Escape exits full screen only when no nested modal is open (that modal closes itself first). */
export function escapeExitsFullscreen(full: boolean, nestedModalOpen: boolean) {
  return full && !nestedModalOpen;
}

export type CheckoutPayload = {
  shopId: string;
  items: { product_id: string; quantity: number }[];
  payment: string;
  cash: number | null;
  expectedTotal: number;
  key: string;
};

/** Uncertain retries resend the frozen original request verbatim; a fresh request is only built when nothing is pending. */
export function payloadToSend(pending: CheckoutPayload | null, build: () => CheckoutPayload) {
  return pending ?? build();
}

/**
 * How a definite RPC error affects the frozen sale.
 * IDEMPOTENCY_MISMATCH means a sale already exists under this key, so it never unlocks or gets a new key.
 */
export function afterCheckoutError(code: string): { unlock: boolean; newKey: boolean } {
  if (code === "IDEMPOTENCY_MISMATCH") return { unlock: false, newKey: false };
  return { unlock: true, newKey: true };
}

/** Navigation decision for an open sale: allow, ask, or block. */
export function leaveDecision(lock: PosLock): "allow" | "confirm" | "block" {
  if (lock === "busy" || lock === "uncertain") return "block";
  return lock === "dirty" ? "confirm" : "allow";
}

export type InventoryFilter = "all" | "low" | "out" | "active" | "hidden";
export const INVENTORY_FILTERS: InventoryFilter[] = ["all", "low", "out", "active", "hidden"];
export const INVENTORY_PAGE_SIZE = 15;

/** Server filter for a merchant inventory view. Online visibility is separate from stock level. */
export function inventoryQuery(filter: InventoryFilter, page: number, size = INVENTORY_PAGE_SIZE) {
  const p = Math.max(0, Math.floor(page));
  const stock = filter === "low" ? { gte: 1, lte: 5 } : filter === "out" ? { lte: 0 } : null;
  const active = filter === "active" ? true : filter === "hidden" ? false : null;
  return { stock, active, from: p * size, to: p * size + size - 1 };
}
