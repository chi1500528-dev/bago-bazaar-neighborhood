import { Choice } from "@/components/ui/choice";
import { useState } from "react";
import { Phone } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { guestContactErrors, guestStatusView } from "@/lib/domain/guest-checkout";
import { formatMMK } from "@/lib/domain/rules";
import { Button } from "@/components/ui/button";

/** Review-only UI. Not imported by any production route; fixtures supply all data.
 * Never creates an order, sends a request or generates a working private link. */
export function GuestCheckoutPreview({ order }: { order: Parameters<typeof guestStatusView>[0] }) {
  const { t, lang } = useApp();
  const [contact, setContact] = useState({ name: "", phone: "", address: "" });
  const [method, setMethod] = useState<"pickup" | "delivery">("pickup");
  const [reviewing, setReviewing] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const view = guestStatusView({ ...order, delivery_method: method });
  const control = "min-h-11 w-full rounded-xl border border-input bg-surface px-3 py-2 text-sm";
  return (
    <section className="surface mx-auto max-w-lg space-y-4 p-4 md:p-6">
      <h1 className="text-xl font-bold text-heading">{t("guest.preview")}</h1>
      <p role="note" className="rounded-xl bg-primary-soft p-3 text-sm text-heading">{t("guest.preview_notice")}</p>
      <h2 className="font-bold text-heading">{view.shopName}</h2>
      {!reviewing ? (
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          const errors = guestContactErrors({ ...contact, method });
          setInvalid(errors.length > 0);
          if (!errors.length) setReviewing(true);
        }}>
          <label className="block space-y-1 text-sm">{t("checkout.method")}
            <Choice aria-label={t("checkout.method")} className={control} value={method} onValueChange={(v) => setMethod(v === "delivery" ? "delivery" : "pickup")}>
              <option value="pickup">{t("shop.pickup")}</option>
              <option value="delivery">{t("shop.delivery")}</option>
            </Choice>
          </label>
          {(["name", "phone", ...(method === "delivery" ? ["address"] : [])] as const).map(field => (
            <label key={field} className="block space-y-1 text-sm">{t(field === "name" ? "guest.name" : field === "phone" ? "guest.phone" : "guest.address")}
              <input className={control} value={contact[field as keyof typeof contact]} onChange={e => setContact({ ...contact, [field]: e.target.value })} />
            </label>
          ))}
          {invalid && <p role="alert" className="text-sm text-destructive">{t("guest.required")}</p>}
          <Button type="submit" className="w-full">{t("guest.review")}</Button>
        </form>
      ) : (
        <div className="space-y-3">
          <h2 className="font-bold text-heading">{t("guest.status_preview")}</h2>
          <p>{t(`status.${view.status}`)}</p>
          <p>{t(method === "pickup" ? "shop.pickup" : "shop.delivery")}</p>
          {view.items.map((item, i) => <p key={i} className="flex justify-between gap-3 text-sm"><span>{item.name} × {item.quantity}</span><span>{formatMMK(item.lineTotal, lang)}</span></p>)}
          <p className="font-bold text-price">{formatMMK(view.total, lang)}</p>
          <p className="text-sm text-muted-foreground">{t("guest.confirm_call")}</p>
          <p className="text-sm text-muted-foreground">{t("guest.private_link")}</p>
          <p role="note" className="text-sm text-muted-foreground">{t("guest.link_pending")}</p>
          {view.callShop && <Button asChild variant="outline"><a href={`tel:${view.callShop}`}><Phone aria-hidden className="size-4" />{t("guest.call_shop")}</a></Button>}
        </div>
      )}
    </section>
  );
}
