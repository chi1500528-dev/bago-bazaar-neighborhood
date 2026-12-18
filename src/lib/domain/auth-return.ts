const returnPages = new Set([
  "/account",
  "/addresses",
  "/admin",
  "/checkout",
  "/merchant",
  "/messages",
  "/orders",
  "/wishlist",
]);
const origin = "https://bago-market.invalid";
const shopOrProduct = /^\/(?:shops\/[a-z0-9][a-z0-9-]{0,199}|p\/[0-9a-f-]{36})$/i;
export const SHOP_CHAT_SEARCH = "?chat=1";
const orderOrReceipt = /^\/(?:orders|receipt)\/[0-9a-f-]{36}$/i;

/**
 * Only return to an application page that already has its own authenticated route
 * guard, or to a public shop/product page asking to reopen that shop's chat.
 */
export function authReturnPath(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    value.length > 1500 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\s]/.test(value)
  ) {
    return undefined;
  }
  const url = new URL(value, origin);
  const pathname = url.pathname.replace(/\/$/, "");
  if (url.origin !== origin) return undefined;
  // Only the exact Home tab destinations, never arbitrary query strings or actions.
  if (/^\/\?tab=(shops|featured|following|saved)$/.test(value)) return value;
  // Return to the same follow control without performing a follow on sign-in.
  if (
    /^\/categories(?:\?category=[a-z0-9][a-z0-9-]{0,199})?$/i.test(value) ||
    /^\/shops\/[a-z0-9][a-z0-9-]{0,199}\?follow=1$/i.test(value)
  )
    return value;
  // Otherwise a shop or product page is allowed only as "reopen this shop's chat".
  if (shopOrProduct.test(pathname)) {
    return url.search === SHOP_CHAT_SEARCH && !url.hash ? pathname + url.search : undefined;
  }
  if (!returnPages.has(pathname) && !orderOrReceipt.test(pathname)) return undefined;
  return pathname + url.search + url.hash;
}

/** Return address for "Chat with shop" pressed while signed out. */
export function shopChatReturn(path: string) {
  return authReturnPath(path.split(/[?#]/)[0] + SHOP_CHAT_SEARCH);
}
