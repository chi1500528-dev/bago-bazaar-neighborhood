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
const orderOrReceipt = /^\/(?:orders|receipt)\/[0-9a-f-]{36}$/i;

/** Only return to an application page that already has its own authenticated route guard. */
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
  if (url.origin !== origin || (!returnPages.has(pathname) && !orderOrReceipt.test(pathname))) {
    return undefined;
  }
  return pathname + url.search + url.hash;
}
