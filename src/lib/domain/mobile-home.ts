import type { Database } from "@/integrations/supabase/types";
export type Banner = Database["public"]["Tables"]["promotions"]["Row"];
export const desktopArt = "@desktop";
export const shopTarget = "/?tab=shops";
// Admin and storefront order by sort, then ID. Later eligible rows are fallbacks.
export function currentBanner(rows: Banner[], now: number, exclude?: string) {
  return rows.find(
    (b) =>
      b.id !== exclude &&
      b.is_home_banner &&
      b.is_active &&
      Date.parse(b.starts_at) <= now &&
      (!b.ends_at || Date.parse(b.ends_at) > now),
  );
}

export const tabs = ["discover", "shops", "following", "saved"] as const;
export const directoryTabs = ["shops", "featured", "following"] as const;
export type DirectoryTab = (typeof directoryTabs)[number];
export function isDirectoryTab(tab: unknown): tab is DirectoryTab {
  return directoryTabs.some((key) => key === tab);
}
export type Tab = (typeof tabs)[number] | DirectoryTab;
export type Search = { tab?: Tab; view?: string; shop?: string; category?: string; sub?: string; q?: string; cat?: string };
export function feedSearch(raw: Record<string, unknown>): Search {
  const uuid = (v: unknown) =>
    typeof v === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(v);
  const slug = (v: unknown) => typeof v === "string" && /^[a-z0-9][a-z0-9-]{0,199}$/i.test(v);
  return {
    ...(typeof raw["q"] === "string" && raw["q"].trim() ? { q: raw["q"].trim().slice(0, 100) } : {}),
    ...(uuid(raw["cat"]) ? { cat: String(raw["cat"]) } : {}),
    // Home's own category filter: a Marketplace category slug and, inside it, a subcategory slug.
    ...(slug(raw["category"]) ? { category: String(raw["category"]) } : {}),
    ...(slug(raw["category"]) && slug(raw["sub"]) ? { sub: String(raw["sub"]) } : {}),
    ...(isDirectoryTab(raw["tab"]) || tabs.some((key) => key === raw["tab"])
      ? { tab: raw["tab"] as Tab }
      : {}),
    ...(uuid(raw["view"]) && uuid(raw["shop"])
      ? { view: String(raw["view"]), shop: String(raw["shop"]) }
      : {}),
  };
}
