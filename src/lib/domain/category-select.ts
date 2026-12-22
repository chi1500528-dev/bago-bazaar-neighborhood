import { categoryScopeIds, type ShopFeedCategory } from "./shop-feed";

export type MarketCategory = ShopFeedCategory & { slug: string };

/**
 * Resolves a Marketplace category selection from page-address slugs.
 * `category` may be a main category or, from an older link, one of its subcategories; `sub` is a
 * subcategory of that main category. `ids` are the category IDs whose products match: the main
 * category with everything under it, or only the chosen subcategory. Nothing selected means all.
 */
export function selectCategory<T extends MarketCategory>(
  all: readonly T[],
  category?: string,
  sub?: string,
): { main?: T; sub?: T; children: T[]; ids: string[] } {
  const linked = category ? all.find((c) => c.slug === category) : undefined;
  const main = linked?.parent_id ? all.find((c) => c.id === linked.parent_id) : linked;
  if (!main || main.parent_id) return { children: [], ids: [] };
  const children = all.filter((c) => c.parent_id === main.id);
  const chosen =
    (sub ? children.find((c) => c.slug === sub) : undefined) ??
    (linked && linked.id !== main.id ? linked : undefined);
  return {
    main,
    ...(chosen ? { sub: chosen } : {}),
    children,
    ids: categoryScopeIds((chosen ?? main).id, all),
  };
}
