// Presentation selection only; public eligibility stays with queries and RLS.
export function homeShopSections<T extends { category_id: string | null }>(
  shops: readonly T[],
  foodId: string | undefined,
) {
  const isFood = (shop: T) => !!foodId && shop.category_id === foodId;
  return {
    featured: shops.filter((shop) => !isFood(shop)).slice(0, 8),
    food: shops.filter(isFood).slice(0, 4),
  };
}

export function uniqueArrivals<T extends { id: string }>(products: readonly T[]) {
  return products.filter(
    (product, index) => products.findIndex((other) => other.id === product.id) === index,
  );
}
