import { useDeskLayout } from "@/hooks/use-media-query";
import { validPriceRange } from "@/lib/domain/catalog-price";
import { Choice } from "@/components/ui/choice";
import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Capacitor } from "@capacitor/core";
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
  categoryMenu?: { open: boolean; setOpen: (open: boolean) => void };
};

// Keep the list in the sheet's scroll boundary, including on Android WebView.
function CategoryMenu({
  label,
  options,
  selected,
  onSelect,
  menu,
}: {
  label: string;
  options: { id: string; name: string }[];
  selected: string;
  onSelect: (id: string) => void;
  menu?: FilterFieldsProps["categoryMenu"];
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const { open, setOpen } = menu ?? { open: expanded, setOpen: setExpanded };
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div
      className="space-y-2 text-sm"
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          close();
        }
      }}
    >
      <span id={id} className="font-semibold">
        {label}
      </span>
      <button
        ref={trigger}
        type="button"
        aria-labelledby={id + " " + id + "-value"}
        aria-expanded={open}
        aria-controls={open ? id + "-items" : undefined}
        onClick={() => setOpen(!open)}
        className={control + " flex items-center justify-between gap-2 text-left text-foreground"}
      >
        <span id={id + "-value"}>
          {options.find((o) => o.id === selected)?.name ?? options[0]?.name}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      </button>
      {open && (
        <div
          id={id + "-items"}
          role="group"
          aria-labelledby={id}
          className="max-h-[min(30dvh,15rem)] overflow-y-auto overscroll-contain rounded-xl border bg-popover p-1 text-popover-foreground"
        >
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === selected}
              className="block min-h-11 w-full rounded-lg px-3 py-2 text-left leading-relaxed hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-primary-soft aria-pressed:font-semibold aria-pressed:text-primary"
              onClick={() => {
                onSelect(option.id);
                close();
              }}
            >
              {option.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CatalogFilterFields({
  filters,
  onChange,
  categories = [],
  shopCategories = false,
  categoryMenu,
}: FilterFieldsProps) {
  const { t } = useApp();
  return (
    <div className="space-y-5">
      {categories.length > 0 && (
        <CategoryMenu
          label={t(shopCategories ? "catalog.shop_categories" : "filter.category")}
          options={[{ id: "", name: t("filter.all") }, ...categories]}
          selected={filters.category}
          onSelect={(category) => onChange({ ...filters, category })}
          menu={categoryMenu}
        />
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
              placeholder={t(key === "min" ? "filter.min_eg" : "filter.max_eg")}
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
        <Choice
          aria-label={t("filter.method")}
          className={control}
          value={filters.method}
          onValueChange={(v) =>
            onChange({ ...filters, method: v as CatalogFilters["method"] })
          }
        >
          <option value="">{t("filter.all")}</option>
          <option value="delivery">{t("shop.delivery")}</option>
          <option value="pickup">{t("shop.pickup")}</option>
        </Choice>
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
}: Omit<FilterFieldsProps, "onChange" | "categoryMenu"> & {
  trigger: ReactElement;
  onApply: (filters: CatalogFilters) => void;
}) {
  const { t } = useApp();
  const wide = useDeskLayout();
  const [rangeError, setRangeError] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryVisible = useRef(false);
  useEffect(() => {
    categoryVisible.current = categoryOpen;
  }, [categoryOpen]);
  useEffect(() => {
    if (!open || Capacitor.getPlatform() !== "android") return;
    let active = true;
    const listener = import("@capacitor/app").then(({ App }) =>
      App.addListener("backButton", () => {
        if (!active) return;
        if (categoryVisible.current) setCategoryOpen(false);
        else setOpen(false);
      }),
    );
    return () => {
      active = false;
      void listener.then((handle) => handle.remove());
    };
  }, [open, categories.length]);
  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) { setDraft(filters); setRangeError(false); }
        setCategoryOpen(false);
        setOpen(nextOpen);
      }}
    >
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        onEscapeKeyDown={(e) => {
          if (categoryOpen) {
            e.preventDefault();
            setCategoryOpen(false);
          }
        }}
        aria-describedby={undefined}
        className={`catalog-filter-sheet flex max-h-[85dvh] flex-col gap-0 bg-card p-0 ${wide ? "catalog-filter-dialog" : "rounded-t-2xl"}`}
      >
        <div className="border-b px-5 py-4 pr-12">
          <SheetTitle className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" />
            {t("filter.title")}
          </SheetTitle>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5">
          {rangeError && <p role="alert" className="mb-3 text-sm text-destructive">{t("filter.range_error")}</p>}
          <CatalogFilterFields
            categoryMenu={{ open: categoryOpen, setOpen: setCategoryOpen }}
            filters={draft}
            onChange={setDraft}
            categories={categories}
            shopCategories={shopCategories}
          />
        </div>
        <div className="catalog-filter-footer grid grid-cols-2 gap-3 border-t bg-surface px-5 pt-4 [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCategoryOpen(false);
              setDraft(emptyCatalogFilters);
              setRangeError(false);
            }}
          >
            {t("filter.clear")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (!validPriceRange(draft.min, draft.max)) { setRangeError(true); return; }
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
