import { rangeBounds, yangonToday } from "./reports";

type CategoryNode = { id: string; parent_id: string | null };

export function validCategoryParent(
  categories: CategoryNode[],
  id: string | undefined,
  parentId: string | null,
) {
  if (parentId === null) return true;
  return (
    id !== parentId &&
    categories.some((category) => category.id === parentId && category.parent_id === null) &&
    !categories.some((category) => category.parent_id === id)
  );
}

export function promotionDay(instant: string | null | undefined, exclusive = false) {
  const time = instant ? Date.parse(instant) : NaN;
  return Number.isFinite(time) ? yangonToday(new Date(time - Number(exclusive))) : "";
}

export function promotionDayBoundary(day: string, exclusive = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 10) !== day) return null;
  const { from, to } = rangeBounds({ start: day, end: day });
  return (exclusive ? to : from).toISOString();
}

export function validPromotionWindow(start: string | undefined, end: string | null | undefined) {
  const from = Date.parse(start ?? "");
  if (!Number.isFinite(from)) return false;
  return !end || Date.parse(end) > from;
}

export function promotionDestination(value: string) {
  const path = value.trim();
  if (!path || path === "#") return null;
  if (
    path.includes("\\") ||
    [...path].some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    })
  )
    return null;
  if (/^https:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      return url.hostname && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  try {
    const url = new URL(path, "https://storefront.invalid");
    if (url.origin !== "https://storefront.invalid") return null;
    return /^\/(?:categories\/?|search\/?|(?:c|shops|p)\/[^/]+\/?)?$/.test(url.pathname)
      ? `${url.pathname}${url.search}${url.hash}`
      : null;
  } catch {
    return null;
  }
}
