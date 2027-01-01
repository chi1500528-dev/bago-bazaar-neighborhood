import { BreakableLabel } from "./category-label";
import type { ComponentType, ReactNode, AriaAttributes } from "react";
import { useApp } from "@/lib/app-state";
export type ShopItem<K extends string> = {
  id: K;
  className: string;
  children: ReactNode;
  "aria-current": AriaAttributes["aria-current"];
};
export function ShopShell<K extends string>({
  active,
  tiles,
  Item,
  identity,
  header,
  actions,
  extra,
  children,
}: {
  active: K;
  tiles: { id: K; icon: ComponentType<{ className?: string }>; n: number; label: string }[];
  Item: ComponentType<ShopItem<K>>;
  identity: ReactNode;
  header: ReactNode;
  actions?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useApp(),
    onSell = active === "sell" || active === "pos";
  return (
    <div className="mx-auto min-w-0 py-4 md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:gap-5 md:py-6">
      {extra}
      <aside className="hidden md:block">
        <div className="merchant-sidebar surface sticky space-y-3 p-3 shadow-marketplace">
          <div className="flex min-w-0 items-center gap-2.5">{identity}</div>
          <nav aria-label={t("nav.my_shop")} className="grid gap-0.5">
            {tiles.map((x) => {
              const on = x.id === active;
              return (
                <Item
                  key={x.id}
                  id={x.id}
                  aria-current={on ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition ${
                    on
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <x.icon className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 wrap-anywhere leading-relaxed">{x.label}</span>
                  {x.n > 0 && (
                    <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
                      {x.n}
                    </span>
                  )}
                </Item>
              );
            })}
          </nav>
          {actions}
        </div>
      </aside>
      <div className="min-w-0">
        {header}{" "}
        <nav
          aria-label={t("nav.my_shop")}
          className={`merchant-tabs sticky z-20 mb-4 min-w-0 border-b border-hairline bg-page-canvas md:hidden ${onSell || active === "products" ? "merchant-tabs-unpinned" : ""}`}
        >
          <div className="grid grid-cols-3 gap-1 py-2">
            {tiles
              .filter((x) => x.id !== "staff")
              .map((x) => {
                const on = x.id === active;
                return (
                  <Item
                    key={x.id}
                    id={x.id}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-xs font-medium leading-relaxed transition ${
                      on
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      <x.icon aria-hidden className="size-4" />
                      {x.n > 0 && (
                        <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
                          {x.n}
                        </span>
                      )}
                    </span>
                    <span className="max-w-full text-balance wrap-anywhere">
                      <BreakableLabel name={x.label} />
                    </span>
                  </Item>
                );
              })}
          </div>
        </nav>
        {children}
      </div>
    </div>
  );
}
