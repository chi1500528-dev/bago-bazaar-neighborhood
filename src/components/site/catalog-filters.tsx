import { useState, type ReactElement } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { emptyCatalogFilters, type CatalogFilters } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const control =
  "min-h-11 w-full min-w-0 rounded-lg border border-input bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";

type FilterFieldsProps = {
  filters: CatalogFilters;
  onChange: (filters: CatalogFilters) => void;
  categories?: { id: string; name: string }[];
  shopCategories?: boolean;
};

export function CatalogFilterFields({
  filters,
  onChange,
  categories = [],
  shopCategories = false,
}: FilterFieldsProps) {
  const { t } = useApp();
  return (
    <div className="space-y-5">
      {categories.length > 0 && (
        <label className="block space-y-2 text-sm font-semibold">
          <span>{t(shopCategories ? "catalog.shop_categories" : "filter.category")}</span>
          <select
            aria-label={t("filter.category")}
            className={control}
            value={filters.category}
            onChange={(e) => onChange({ ...filters, category: e.target.value })}
          >
            <option value="">{t("filter.all")}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{t("filter.price")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["min", "max"] as const).map((key) => (
            <input
              key={key}
              aria-label={t(key === "min" ? "filter.min" : "filter.max")}
              inputMode="numeric"
              className={control}
              placeholder={t(key === "min" ? "filter.min" : "filter.max")}
              value={filters[key]}
              onChange={(e) => onChange({ ...filters, [key]: e.target.value.replace(/\D/g, "") })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm font-semibold">{t("filter.availability")}</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={filters.inStock}
            onChange={(e) => onChange({ ...filters, inStock: e.target.checked })}
          />
          {t("filter.in_stock")}
        </label>
      </fieldset>
      <label className="block space-y-2 text-sm font-semibold">
        <span>{t("filter.method")}</span>
        <select
          aria-label={t("filter.method")}
          className={control}
          value={filters.method}
          onChange={(e) =>
            onChange({ ...filters, method: e.target.value as CatalogFilters["method"] })
          }
        >
          <option value="">{t("filter.all")}</option>
          <option value="delivery">{t("shop.delivery")}</option>
          <option value="pickup">{t("shop.pickup")}</option>
        </select>
      </label>
    </div>
  );
}

export function CatalogFilterSheet({
  trigger,
  filters,
  onApply,
  categories = [],
  shopCategories = false,
}: Omit<FilterFieldsProps, "onChange"> & {
  trigger: ReactElement;
  onApply: (filters: CatalogFilters) => void;
}) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setDraft(filters);
        setOpen(nextOpen);
      }}
    >
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className="catalog-filter-sheet flex max-h-[85dvh] flex-col gap-0 rounded-t-2xl p-0"
      >
        <div className="border-b px-5 py-4 pr-12">
          <SheetTitle className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" />
            {t("filter.title")}
          </SheetTitle>
        </div>
        <div className="min-h-0 overflow-y-auto p-5">
          <CatalogFilterFields
            filters={draft}
            onChange={setDraft}
            categories={categories}
            shopCategories={shopCategories}
          />
        </div>
        <div className="catalog-filter-footer grid grid-cols-2 gap-3 border-t bg-surface px-5 pt-4">
          <Button type="button" variant="outline" onClick={() => setDraft(emptyCatalogFilters)}>
            {t("filter.clear")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              onApply(draft);
              setOpen(false);
            }}
          >
            {t("filter.apply")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
