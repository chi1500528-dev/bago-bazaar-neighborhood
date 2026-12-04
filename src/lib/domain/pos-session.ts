import { PAY_METHODS, type PayMethod } from "./rules";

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
  payment: PayMethod;
  cash: number | null;
  expectedTotal: number;
  key: string;
};

export type PosSaleLine = {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stock: number;
};

export type PendingPosSale = {
  accountId: string;
  payload: CheckoutPayload;
  lines: PosSaleLine[];
};

export function posRecoveryKey(accountId: string, shopId: string) {
  return `bm.pos.pending.v1:${encodeURIComponent(accountId)}:${encodeURIComponent(shopId)}`;
}

/** Reject damaged or inconsistent snapshots so a cashier cannot accidentally replace a pending sale. */
export function decodePosRecovery(raw: string, accountId: string, shopId: string): PendingPosSale {
  const record = JSON.parse(raw) as Partial<PendingPosSale> | null;
  const payload = record?.payload;
  const lines = record?.lines;
  if (
    record?.accountId !== accountId ||
    payload?.shopId !== shopId ||
    typeof payload.key !== "string" ||
    payload.key.length < 8 ||
    payload.key.length > 100 ||
    !PAY_METHODS.includes(payload.payment) ||
    (payload.cash !== null &&
      (payload.payment !== "cash" || !Number.isSafeInteger(payload.cash) || payload.cash < 0)) ||
    !Number.isSafeInteger(payload.expectedTotal) ||
    payload.expectedTotal <= 0 ||
    !Array.isArray(payload.items) ||
    !Array.isArray(lines) ||
    !lines.length ||
    lines.length !== payload.items.length ||
    lines.some(
      (line, i) =>
        !line ||
        typeof line.productId !== "string" ||
        typeof line.name !== "string" ||
        !Number.isSafeInteger(line.unitPrice) ||
        line.unitPrice <= 0 ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity <= 0 ||
        !Number.isSafeInteger(line.stock) ||
        line.stock < 0 ||
        payload.items[i]?.product_id !== line.productId ||
        payload.items[i]?.quantity !== line.quantity,
    ) ||
    lines.reduce((total, line) => total + line.unitPrice * line.quantity, 0) !==
      payload.expectedTotal
  ) {
    throw new Error("Invalid pending POS sale");
  }
  return { accountId, payload, lines };
}

/** Only known SQL exceptions prove a rejection. A retry must reach the existing-key lookup. */
export function confirmedPosRejection(
  error: { message: string; code?: string },
  responseStatus: unknown,
  retry: boolean,
) {
  if (
    error.code !== "P0001" ||
    (typeof responseStatus === "number" && (responseStatus < 400 || responseStatus >= 500))
  ) {
    return null;
  }
  const reason = error.message.split(":", 1)[0] ?? "";
  // These checks are reached only after replaying or ruling out an existing sale.
  if (["PRODUCT_UNAVAILABLE", "ZERO_PRICE", "OUT_OF_STOCK", "PRICE_CHANGED"].includes(reason)) {
    return reason;
  }
  if (retry) return null;
  return [
    "AUTH_REQUIRED",
    "FORBIDDEN",
    "INVALID_KEY",
    "INVALID_PAYMENT",
    "CASH_NOT_ALLOWED",
    "CASH_TOO_LOW",
    "INVALID_ITEMS",
    "INVALID_QUANTITY",
  ].includes(reason)
    ? reason
    : null;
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
