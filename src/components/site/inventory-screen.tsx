import { InventoryFigures } from "./shop-parts";
import { MediaImg } from "./bits";
import { useApp } from "@/lib/app-state";
export function InventoryScreen<
  P extends {
    id: string;
    name: string;
    images?: string[];
    sku?: string | null;
    barcode?: string | null;
    is_active?: boolean;
    price: number;
    stock: number;
    sale_price: number | null;
  },
>({
  rows,
  actions,
  price,
  stock,
  online = false,
}: {
  rows: P[];
  actions: (p: P) => React.ReactNode;
  price: boolean;
  stock: boolean;
  online?: boolean;
}) {
  const { t } = useApp();
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="inventory-row gap-x-3 hidden border-b bg-muted/60 px-3 py-2 text-xs font-semibold text-muted-foreground xl:grid">
        <span>{t("merchant.products")}</span>

        <span className="text-right">{price && t("merchant.price")}</span>
        <span className="text-center">{stock && t("merchant.stock")}</span>
        <span className="text-center">{online && t("inv.online")}</span>
        <span className="text-right">{t("inv.actions")}</span>
      </div>
      <ul className="divide-y">
        {rows.map((p) => (
          <li key={p.id} className="px-3 py-2.5">
            <div className="inventory-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <MediaImg
                  path={p.images?.[0]}
                  alt={p.name}
                  className="size-11 shrink-0 rounded-lg border border-border/70 bg-card"
                />
                <div className="min-w-0">
                  <p className="line-clamp-2 wrap-anywhere text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground wrap-anywhere">
                    {p.sku || p.barcode}

                    {online && (
                      <>
                        {" "}
                        <span className="xl:hidden">
                          {p.sku || p.barcode ? " · " : ""}
                          {p.is_active ? t("common.active") : t("merchant.hidden")}
                        </span>
                      </>
                    )}
                  </p>
                  {price && p.is_active && p.price <= 0 && (
                    <p className="text-xs text-destructive">{t("merchant.zero_notice")}</p>
                  )}
                </div>
              </div>

              {!price && <span className="hidden xl:block" />}
              <InventoryFigures p={p} price={price} stock={stock} />
              {!stock && <span className="hidden xl:block" />}
              <span className="hidden text-sm xl:block xl:text-center">
                {online && (p.is_active ? t("common.active") : t("merchant.hidden"))}
              </span>
              <div className="flex justify-end max-xl:col-start-2 max-xl:row-start-1 max-xl:self-start">
                {actions(p)}{" "}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
