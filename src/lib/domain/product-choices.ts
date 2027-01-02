import { z } from "zod";
export const selectionSchema = z
  .object({
    version: z.number().int().positive(),
    variant: z.string().uuid().nullable(),
    addons: z.record(z.string().uuid(), z.number().int().min(1).max(30)),
  })
  .strict();
export type Selection = z.infer<typeof selectionSchema>;
export type Variant = {
  id: string;
  attrs: Record<string, string>;
  stock: number;
  price: number;
  cost?: number | null;
  sku?: string | null;
  barcode?: string | null;
  image?: string | null;
};
export type Extra = {
  id: string;
  name: string;
  price: number;
  stock: number | null;
  enabled: boolean;
  cost?: number | null;
  revision?: number;
};
export type Options = {
  revision: number;
  version: number;
  variants: Variant[];
  groups: { name: string; min: number; max: number; ids: string[] }[];
  addons: Extra[];
};
export type Base = {
  id: string;
  name: string;
  price: number;
  sale_price: number | null;
  stock: number;
  images: string[];
  has_choices?: boolean;
};

// Local keys distinguish different combinations. Only the base UUID is sent as product_id.
export function lineKey(id: string, selection?: Selection) {
  if (!selection) return id;
  const { version, variant, addons } = selection;
  return (
    id +
    "~" +
    JSON.stringify({
      version,
      variant,
      addons: Object.fromEntries(Object.entries(addons).sort(([a], [b]) => a.localeCompare(b))),
    })
  );
}
export function baseId(key: string) {
  return key.split("~", 1)[0]!;
}
export function itemFor(key: string): { product_id: string; selection?: Selection } {
  const product_id = baseId(key);
  return product_id === key
    ? { product_id }
    : {
        product_id,
        selection: selectionSchema.parse(JSON.parse(key.slice(product_id.length + 1))),
      };
}
export function resolveSelection<T extends Base>(product: T, config: Options, pick: Selection) {
  const variant = config.variants.find((v) => v.id === pick.variant);
  let valid =
    pick.version === config.version && (config.variants.length ? !!variant : pick.variant === null);
  let stock = Math.min(product.stock, variant?.stock ?? product.stock);
  let price = variant?.price ?? Math.min(product.price, product.sale_price ?? product.price);
  const labels = variant ? Object.values(variant.attrs) : [];
  let seen = 0;
  for (const group of config.groups) {
    let sum = 0;
    for (const id of group.ids) {
      const count = pick.addons[id];
      if (!count) continue;
      const extra = config.addons.find((a) => a.id === id);
      if (!extra?.enabled || !Number.isInteger(count) || count < 1) {
        valid = false;
        continue;
      }
      seen++;
      sum += count;
      price += extra.price * count;
      if (extra.stock != null) stock = Math.min(stock, Math.floor(extra.stock / count));
      labels.push(extra.name + " ×" + count);
    }
    if (sum < group.min || sum > group.max) valid = false;
  }
  const image = variant?.image;
  const value = {
    ...product,
    id: lineKey(product.id, pick),
    price,
    stock,
    sale_price: null,
    has_choices: false,
    images: image ? [image, ...product.images.filter((x) => x !== image)] : product.images,
    name: [product.name, ...labels].join(" · "),
  };
  return {
    value,
    valid: valid && seen === Object.keys(pick.addons).length && stock > 0 && price > 0,
  };
}
export function combinations(attrs: Record<string, string[]>) {
  let rows: Record<string, string>[] = [{}];
  for (const [name, values] of Object.entries(attrs)) {
    const unique = Array.from(new Set(values.map((x) => x.trim()).filter(Boolean)));
    if (!name.trim() || !unique.length || rows.length * unique.length > 100) return [];
    rows = rows.flatMap((row) => unique.map((v) => ({ ...row, [name.trim()]: v })));
  }
  return rows;
}
