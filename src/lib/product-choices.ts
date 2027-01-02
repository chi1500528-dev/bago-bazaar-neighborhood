import { supabase } from "@/integrations/supabase/client";
import { itemFor, resolveSelection, type Options } from "./domain/product-choices";
export async function choices<T = Options>(
  op: "get" | "scan" | "save" | "edit",
  pid: string,
  args: unknown = {},
): Promise<T> {
  const { data, error } = await supabase.rpc(
    "product_choices_v1" as never,
    { op, pid, args } as never,
  );
  if (error) throw new Error(error.message);
  return data as T;
}
// Requote pending combinations without changing the stored cart identity or replay payload.
export async function quoteChoices<
  T extends {
    id: string;
    stock: number;
    price: number;
    sale_price: number | null;
    has_choices?: boolean;
  },
>(lines: { productId: string }[], products: T[]) {
  if (!lines.some((l) => l.productId.includes("~")) && !products.some((p) => p.has_choices))
    return products;
  const options = new Map<string, Promise<Options>>();
  return Promise.all(
    lines.map(async (line) => {
      const { product_id, selection } = itemFor(line.productId);
      const p = products.find((x) => x.id === product_id);
      if (!p) return null;
      if (!selection) return p.has_choices ? null : p;
      if (!options.has(p.id)) options.set(p.id, choices("get", p.id));
      const { valid, value } = resolveSelection(
        { ...p, name: "", images: [] },
        await options.get(p.id)!,
        selection,
      );
      return {
        ...p,
        id: value.id,
        price: value.price,
        sale_price: null,
        stock: valid ? value.stock : 0,
      } as T;
    }),
  ).then((rows) => rows.filter((p) => p !== null) as T[]);
}
