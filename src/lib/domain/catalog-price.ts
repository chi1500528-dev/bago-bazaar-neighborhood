// Selling price = sale price when one is set, else the regular price. The
// products_validate trigger rejects any sale price that is not below the regular
// price, so "has a sale price" and "sale price applies" are the same thing.

export type PriceBound = "min" | "max";

/** PostgREST `or` clause that keeps products whose selling price meets the bound. */
export function sellingPriceClause(bound: PriceBound, value: number) {
  const op = bound === "min" ? "gte" : "lte";
  return `sale_price.${op}.${value},and(sale_price.is.null,price.${op}.${value})`;
}

/** Same rule in plain code, for tests and any loaded-row check. */
export function sellingPriceWithin(
  p: { price: number; sale_price: number | null },
  min?: number,
  max?: number,
) {
  const selling = p.sale_price ?? p.price;
  return (min === undefined || selling >= min) && (max === undefined || selling <= max);
}

/** Parses a filter box value; empty or invalid means "no bound". */
export function priceBound(value: string): number | undefined {
  if (!/^\d{1,9}$/.test(value)) return undefined;
  return Number(value);
}

/** One logical expression: repeated .or() calls overwrite each other in PostgREST. */
export function catalogPriceSearchClause(q: string | undefined, min: string, max: string) {
  const terms: string[] = [];
  if (q) {
    const term = q.replace(/[%_,()."\\]/g, " ");
    terms.push(`or(name.ilike.%${term}%,description.ilike.%${term}%)`);
  }
  const lower = priceBound(min);
  const upper = priceBound(max);
  if (lower !== undefined) terms.push(`or(${sellingPriceClause("min", lower)})`);
  if (upper !== undefined) terms.push(`or(${sellingPriceClause("max", upper)})`);
  return terms.length ? `and(${terms.join(",")})` : undefined;
}

/** Empty bounds are allowed; committed ranges must not be inverted. */
export function validPriceRange(min: string, max: string) {
  const a = priceBound(min), b = priceBound(max);
  return a === undefined || b === undefined || a <= b;
}
