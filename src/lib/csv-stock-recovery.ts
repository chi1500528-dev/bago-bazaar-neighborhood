import { z } from "zod";

const intentSchema = z.object({
  productId: z.string().min(1),
  key: z.string().min(8).max(100),
  previous: z.number().int().nonnegative(),
  count: z.number().int().min(0).max(999999),
  note: z.string().max(200),
  line: z.number().int().positive(),
  name: z.string(),
  detailsSaved: z.boolean(),
  phase: z.enum(["metadata", "ready", "conflict", "review"]),
});

const scopeSchema = z.object({
  accountId: z.string().min(1),
  shopId: z.string().min(1),
});
const recordSchema = scopeSchema.extend({
  rows: z
    .array(intentSchema)
    .refine(
      (rows) =>
        new Set(rows.map((row) => row.productId)).size === rows.length &&
        new Set(rows.map((row) => row.key)).size === rows.length,
    ),
});
export type ImportStockIntent = z.infer<typeof intentSchema>;
export type CsvStockScope = z.infer<typeof scopeSchema>;

const dbName = "bm.csv-stock-recovery";
const storeName = "pending-v1";

function openRecovery(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error("CSV recovery storage is blocked"));
    };
  });
}

async function recoveryRows(
  scope: CsvStockScope,
  update?: (rows: ImportStockIntent[]) => ImportStockIntent[],
): Promise<ImportStockIntent[]> {
  const db = await openRecovery();
  const key = JSON.stringify([scope.accountId, scope.shopId]);
  try {
    const tx = update
      ? db.transaction(storeName, "readwrite", { durability: "strict" })
      : db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    return await new Promise((resolve, reject) => {
      let rows: ImportStockIntent[] = [];
      let failure: unknown;
      tx.oncomplete = () => resolve(rows);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("CSV recovery storage failed"));
      const request = store.get(key);
      request.onsuccess = () => {
        try {
          if (request.result !== undefined) {
            const saved = recordSchema.parse(request.result);
            if (saved.accountId !== scope.accountId || saved.shopId !== scope.shopId) {
              throw new Error("CSV recovery scope mismatch");
            }
            rows = saved.rows;
          }
          if (update) {
            rows = update(rows);
            if (rows.length) store.put(recordSchema.parse({ ...scope, rows }), key);
            else store.delete(key);
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

export const readImportStock = (scope: CsvStockScope) => recoveryRows(scope);

export async function reserveImportStock(scope: CsvStockScope, intent: ImportStockIntent) {
  // Read and reserve a product in one IndexedDB transaction, even across tabs.
  await recoveryRows(scope, (rows) => {
    if (rows.some((row) => row.productId === intent.productId)) {
      throw new Error("A CSV stock command is already pending for this product");
    }
    return [...rows, intent];
  });
}

export function updateImportStock(
  scope: CsvStockScope,
  intent: ImportStockIntent,
  next: ImportStockIntent | null,
) {
  return recoveryRows(scope, (rows) =>
    rows.flatMap((row) =>
      row.key === intent.key && row.phase === intent.phase ? (next ? [next] : []) : [row],
    ),
  );
}
