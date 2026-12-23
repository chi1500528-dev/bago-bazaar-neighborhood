import { X } from "lucide-react";
import { useApp } from "@/lib/app-state";
import type { CatalogFilters } from "@/lib/catalog";
export function FilterChips({ filters, categories, onChange }: { filters: CatalogFilters; categories: { id: string; name: string }[]; onChange: (f: CatalogFilters) => void }) {
  const { t } = useApp();
  return <div aria-label={t("filter.applied")} className="flex flex-wrap gap-1.5">
    {Object.entries(filters).filter(([,v]) => !!v).map(([key,value]) => {
      const label = key === "category" ? categories.find(c => c.id === value)?.name : key === "inStock" ? t("filter.in_stock") : key === "method" ? t(value === "delivery" ? "shop.delivery" : "shop.pickup") : `${t(key === "min" ? "filter.min" : "filter.max")}: ${value}`;
      return <button key={key} type="button" aria-label={`${t("filter.remove")}: ${label}`} onClick={() => onChange({ ...filters, [key]: key === "inStock" ? false : "" })} className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-full bg-primary-soft px-2.5 text-xs text-primary">{label}<X aria-hidden className="size-3.5 shrink-0" /></button>;
    })}
  </div>;
}
