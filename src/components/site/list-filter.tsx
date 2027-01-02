import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useDeskLayout } from "@/hooks/use-media-query";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function ListFilter({
  value,
  label,
  options,
  apply,
  disabled = false,
}: {
  value: string;
  label?: string;
  options: [string, string][];
  apply: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useApp(),
    wide = useDeskLayout();
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(value);
  useEffect(() => {
    if (!open || Capacitor.getPlatform() !== "android") return;
    let active = true;
    const listener = import("@capacitor/app").then(({ App }) =>
      App.addListener("backButton", () => {
        if (active) setOpen(false);
      }),
    );
    return () => {
      active = false;
      void listener.then((handle) => handle.remove());
    };
  }, [open]);
  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (v) setDraft(value);
        setOpen(v);
      }}
    >
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={label ?? t("filter.title")}
          className="relative size-11 shrink-0 rounded-full text-primary [&_svg]:size-5"
        >
          <SlidersHorizontal strokeWidth={1.8} aria-hidden />
          {value && (
            <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full border border-card bg-gold" />
          )}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className={
          "catalog-filter-sheet flex max-h-[min(80dvh,36rem)] min-w-0 flex-col gap-2 overflow-hidden bg-card p-0 " +
          (wide ? "catalog-filter-dialog" : "rounded-t-2xl")
        }
      >
        <SheetTitle className="flex min-h-14 items-center pl-5 pr-14 pt-1 leading-relaxed wrap-anywhere">{label ?? t("filter.title")}</SheetTitle>
        <div
          role="group"
          aria-label={label ?? t("filter.title")}
          className="min-h-0 overflow-y-auto overscroll-contain px-4"
        >
          {[["", t("filter.all")], ...options].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={draft === id}
              onClick={() => setDraft(id!)}
              className="block min-h-11 w-full wrap-anywhere rounded-xl px-3 py-1.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring text-sm leading-relaxed aria-pressed:bg-primary-soft aria-pressed:font-bold aria-pressed:text-primary"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="catalog-filter-footer grid grid-cols-2 gap-2 border-t p-4 [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal">
          <Button type="button" variant="outline" onClick={() => setDraft("")}>
            {t("filter.clear")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              apply(draft);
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
