import type { ReactNode } from "react";
import { useApp } from "@/lib/app-state";
import { formatMMK, type DeliveryMethod } from "@/lib/domain/rules";
import { paymentAvailable, PAYMENT_CHOICES, type PaymentChoice } from "@/lib/domain/checkout";
import { cn } from "@/lib/utils";
import { ShoppingIcon } from "./shopping-icon";

const card = "rounded-2xl border border-hairline bg-card p-3 sm:p-4";

/** One compact Checkout card. Used by signed-in Checkout and Guest Checkout alike. */
export function CheckoutCard({
  title,
  aside,
  children,
}: {
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={card}>
      {title && (
        <div className="mb-2 flex min-w-0 items-baseline justify-between gap-3">
          <h2 className="min-w-0 text-sm font-bold text-heading desk:text-base">{title}</h2>
          {aside && <span className="shrink-0 text-xs text-muted-foreground">{aside}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Delivery / Pickup on one row; a method the shop does not offer stays disabled. */
export function MethodSwitch({
  value,
  offers,
  onChange,
}: {
  value: DeliveryMethod | null;
  offers: Record<DeliveryMethod, boolean>;
  onChange: (method: DeliveryMethod) => void;
}) {
  const { t } = useApp();
  return (
    <section className="space-y-1.5">
      <h2 className="text-sm font-bold text-heading desk:text-base">{t("checkout.method")}</h2>
      <div className="grid grid-cols-2 gap-2">
        {(["delivery", "pickup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            disabled={!offers[m]}
            aria-pressed={value === m}
            onClick={() => onChange(m)}
            className={cn(
              "min-h-11 min-w-0 rounded-full border px-2 text-sm font-bold leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40",
              value === m
                ? "border-primary bg-primary text-primary-foreground"
                : "border-hairline bg-card text-foreground hover:border-primary/40",
            )}
          >
            {t(m === "delivery" ? "checkout.delivery" : "checkout.pickup")}
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * COD, KBZPay and WavePay as radio cards. Only COD can place an order: the other two explain
 * that online payment is not available yet, and the choice is never sent anywhere.
 */
export function PaymentCards({
  value,
  onChange,
  pickup,
}: {
  value: PaymentChoice;
  onChange: (choice: PaymentChoice) => void;
  pickup: boolean;
}) {
  const { t } = useApp();
  const label = (choice: PaymentChoice) =>
    t(choice === "cod" && pickup ? "checkout.pay_cod_pickup" : `checkout.pay_${choice}`);
  return (
    <CheckoutCard title={t("checkout.payment")}>
      <div
        role="radiogroup"
        aria-label={t("checkout.payment")}
        className="grid gap-2 desk:grid-cols-3"
      >
        {PAYMENT_CHOICES.map((choice) => (
          <label
            key={choice}
            className={cn(
              "flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-ring",
              value === choice
                ? "border-primary bg-primary-soft font-bold text-heading"
                : "border-hairline bg-card",
            )}
          >
            <span className="min-w-0 truncate">{label(choice)}</span>
            <input
              type="radio"
              name="payment-choice"
              value={choice}
              checked={value === choice}
              onChange={() => onChange(choice)}
              className="size-4 shrink-0 accent-primary"
            />
          </label>
        ))}
      </div>
      {!paymentAvailable(value) && (
        <p role="status" className="mt-2 rounded-xl bg-gold/15 px-3 py-2 text-xs leading-relaxed">
          {t("checkout.pay_unavailable")}
        </p>
      )}
    </CheckoutCard>
  );
}

type Line = { productId: string; name: string; quantity: number; unitPrice: number };

/** The shop and what is being bought from it. */
export function ItemsCard({
  shopName,
  note,
  lines,
}: {
  shopName: string;
  /** The chosen fulfilment, shown beside the shop name. */
  note?: string;
  lines: readonly Line[];
}) {
  const { lang } = useApp();
  return (
    <section className={card}>
      <div className="flex min-w-0 items-center gap-2 border-b border-hairline pb-2">
        <span className="shrink-0 text-primary [&_svg]:size-[18px]">
          <ShoppingIcon name="shop" />
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-heading">{shopName}</p>
        {note && <span className="shrink-0 text-xs font-semibold text-primary">{note}</span>}
      </div>
      <ul className="space-y-1.5 pt-2 text-sm">
        {lines.map((l) => (
          <li key={l.productId} className="flex justify-between gap-3">
            <span className="min-w-0 truncate" title={l.name}>
              {l.name} × {l.quantity}
            </span>
            <span className="shrink-0 tabular-nums">
              {formatMMK(l.unitPrice * l.quantity, lang)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Merchandise only: the app never adds a delivery fee. */
export function TotalsCard({
  units,
  total,
  delivery,
  children,
}: {
  units: number;
  total: number;
  delivery: boolean;
  children?: ReactNode;
}) {
  const { t, lang } = useApp();
  return (
    <CheckoutCard title={t("checkout.summary")}>
      <p className="flex justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{t("checkout.items_value", { n: units })}</span>
        <span className="tabular-nums">{formatMMK(total, lang)}</span>
      </p>
      {delivery && (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {t("cart.delivery_fee_note")}
        </p>
      )}
      <p className="mt-2 flex items-baseline justify-between gap-3 border-t border-hairline pt-2 font-bold">
        <span className="text-sm">{t("checkout.total_due")}</span>
        <span className="text-lg tabular-nums text-price">{formatMMK(total, lang)}</span>
      </p>
      {children}
    </CheckoutCard>
  );
}

/** The fixed bar's left side: what is payable now. */
export function PayableTotal({ total }: { total: number }) {
  const { t, lang } = useApp();
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-xs text-muted-foreground">{t("checkout.payable")}</span>
      <span className="block truncate text-lg font-bold tabular-nums text-price">
        {formatMMK(total, lang)}
      </span>
    </span>
  );
}
