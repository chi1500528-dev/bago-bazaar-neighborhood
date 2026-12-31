import { Check, CheckCheck } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/app-state";
import type { TKey } from "@/lib/i18n/dict";
import { PAY_METHODS, formatMMK, type PayMethod } from "@/lib/domain/rules";
import { isLowStock } from "@/lib/domain/rules";
export function ShopTender({
  method,
  setMethod,
  setCash,
  locked,
}: {
  method: PayMethod;
  setMethod: (v: PayMethod) => void;
  setCash: (s: string) => void;
  locked: boolean;
}) {
  const { t } = useApp();
  return (
    <>
      {" "}
      <p id="pos-pay" tabIndex={-1} className="sr-only">
        {t("pos.pay")}
      </p>
      <div
        role="group"
        aria-labelledby="pos-pay"
        className="grid grid-cols-4 gap-1.5 md:grid-cols-2 lg:grid-cols-4"
      >
        {PAY_METHODS.map((m) => (
          <Button
            variant={method === m ? "default" : "outline"}
            key={m}
            type="button"
            aria-pressed={method === m}
            className="min-h-11 whitespace-normal rounded-xl px-1.5 text-sm font-medium"
            disabled={locked}
            onClick={() => {
              setMethod(m);
              if (m !== "cash") setCash("");
            }}
          >
            {t(`pay.${m}` as TKey)}
          </Button>
        ))}
      </div>
    </>
  );
}
export function ShopBubble({
  mine,
  children,
  id,
  at,
  time,
  read,
}: {
  mine: boolean;
  children: ReactNode;
  id: string;
  at: string;
  time: string;
  read?: boolean | undefined;
}) {
  const { t } = useApp();
  const Tick = read ? CheckCheck : Check;
  return (
    <div data-chat-message={id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[88%] whitespace-pre-line break-words rounded-2xl px-3 py-2 text-[15px] leading-relaxed md:max-w-[72%]",
          mine
            ? "rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md border border-hairline bg-card text-foreground shadow-soft",
        )}
      >
        {children}
      </div>
      <div className="mt-0.5 flex items-center gap-1 px-1.5 text-xs text-muted-foreground">
        <time dateTime={at}>{time}</time>
        {mine && read !== undefined && (
          <Tick
            role="img"
            aria-label={t(read ? "chat.receipt_read" : "chat.receipt_sent")}
            className={cn("size-4 shrink-0", read && "text-primary")}
            strokeWidth={2.4}
          />
        )}
      </div>
    </div>
  );
}
export function ShopTotals({
  a,
  b,
  tax = 0,
}: {
  a: { completed_total: number; completed_count: number };
  b: { merchandise_subtotal: number; completed_count: number };
  tax?: number;
}) {
  const { lang, t } = useApp();
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-sm wrap-anywhere">
      <div>
        {t("pos.tab")}
        <b className="block">{formatMMK(a.completed_total - tax, lang)}</b>
        <span className="text-xs text-muted-foreground">
          {t("rep.tickets", { n: a.completed_count })}
        </span>
      </div>
      <div>
        {t("merchant.orders")}
        <b className="block">{formatMMK(b.merchandise_subtotal, lang)}</b>
        <span className="text-xs text-muted-foreground">
          {t("rep.orders_n", { n: b.completed_count })}
        </span>
      </div>
    </div>
  );
}
export function InventoryFigures({
  p,
  price = true,
  stock = true,
}: {
  p: { price: number; sale_price: number | null; stock: number };
  price?: boolean;
  stock?: boolean;
}) {
  const { lang, t } = useApp();
  return (
    <>
      {price && (
        <span className="text-sm font-semibold tabular-nums wrap-anywhere xl:text-right max-xl:pl-[3.375rem]">
          {formatMMK(p.sale_price ?? p.price, lang)}
        </span>
      )}
      {stock && (
        <span
          className={`w-fit xl:justify-self-center max-xl:justify-self-end rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
            p.stock <= 0
              ? "bg-destructive/10 text-destructive"
              : isLowStock(p)
                ? "bg-gold-soft text-gold-foreground"
                : "bg-primary-soft text-primary"
          }`}
        >
          <span className="xl:hidden">{t("merchant.stock")}: </span>
          {p.stock}
        </span>
      )}
    </>
  );
}
