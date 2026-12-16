export type ShopFeedCategory = {
  id: string;
  parent_id: string | null;
  name_my: string;
  name_en: string;
};

export type ShopFeedProduct = {
  category_id: string | null;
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

/** Real public category names represented in this card's currently eligible products. */
export function shopCategoryOptions(
  products: readonly ShopFeedProduct[],
  categories: readonly ShopFeedCategory[],
) {
  const represented = new Set(products.map((product) => product.category_id).filter(Boolean));
  return categories.filter((category) => represented.has(category.id));
}

/** An empty selection is the card's local All; it never widens the server-provided scope. */
export function productsForShopCategory<T extends ShopFeedProduct>(
  products: readonly T[],
  selectedId: string | null,
) {
  return selectedId ? products.filter((product) => product.category_id === selectedId) : products;
}
