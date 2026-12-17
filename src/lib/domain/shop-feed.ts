export type ShopFeedCategory = {
  id: string;
  parent_id: string | null;
  name_my: string;
  name_en: string;
};

/** A selected marketplace category includes products assigned to any of its descendants. */
export function categoryScopeIds(
  selectedId: string,
  categories: readonly ShopFeedCategory[],
) {
  if (!selectedId) return [];
  const included = new Set([selectedId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const category of categories) {
      if (category.parent_id && included.has(category.parent_id) && !included.has(category.id)) {
        included.add(category.id);
        changed = true;
      }
    }
  }
  return [
    selectedId,
    ...categories
      .filter((category) => category.id !== selectedId && included.has(category.id))
      .map((category) => category.id),
  ];
}

/** A shop's own category, as its owner named it. */
export type ShopOwnCategory = { id: string; name: string; sort?: number | null };

/**
 * Chips for one shop card. `categories` are the shop's own categories that hold at least one
 * eligible product. The row is dropped when it is empty, or when its single chip would show
 * exactly what All already shows (the whole eligible catalog is loaded and all of it is in it).
 */
export function shopCategoryChips(
  categories: readonly ShopOwnCategory[] | null | undefined,
  loaded: readonly { shop_category_id: string | null }[],
  loadLimit: number,
) {
  const seen = new Set<string>();
  const chips = (categories ?? []).filter((category) => {
    if (!category.name.trim() || seen.has(category.id)) return false;
    seen.add(category.id);
    return true;
  });
  const only = chips.length === 1 ? chips[0] : undefined;
  if (
    only &&
    loaded.length < loadLimit &&
    loaded.every((product) => product.shop_category_id === only.id)
  )
    return [];
  return chips;
}

/** An empty selection is the card's local All; it never widens the server-provided scope. */
export function productsForShopCategory<T extends { shop_category_id: string | null }>(
  products: readonly T[],
  selectedId: string | null,
) {
  return selectedId
    ? products.filter((product) => product.shop_category_id === selectedId)
    : products;
}
