import {MethodPicker,type Method,PaymentPanel} from "@/components/site/manual-payments"
import {
  CheckoutCard,
  ItemsCard,
  MethodSwitch,
  PayableTotal,

  TotalsCard,
} from "@/components/site/checkout-section";

import { StickyActionBar } from "@/components/site/bits";
import { Label } from "@/components/ui/label";
import { Choice } from "@/components/ui/choice";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {itemFor} from "@/lib/domain/product-choices";
import { useApp } from "@/lib/app-state";
import { useCartShop } from "@/lib/queries";
import { formatMMK, type DeliveryMethod } from "@/lib/domain/rules";
import type { OrderIntent } from "@/lib/domain/checkout";
import { guestContactErrors, type guestStatusView } from "@/lib/domain/guest-checkout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShoppingIcon } from "./shopping-icon";
import { ErrorBox } from "./bits";

type Status = ReturnType<typeof guestStatusView>;
const panel = "surface mx-auto my-3 max-w-lg space-y-3 p-4 wrap-anywhere md:p-5";
async function send<T>(payload: unknown): Promise<T | { error: string }> {
  try {
    const r = await fetch("/api/guest-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      referrerPolicy: "no-referrer",
      credentials: "omit",
    });
    const value = await r.json();
    if (!r.ok) return { error: value?.error || "unavailable" };
    return value;
  } catch {
    return { error: "unavailable" };
  }
}
function trackingCode() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function SignIn({ shop }: { shop?: string }) {
  const { t } = useApp();
  return (
    <Link
      className="inline-flex min-h-11 items-center text-primary underline"
      to="/auth"
      search={{ returnTo: shop ? "/checkout?shop=" + shop : "/orders" }}
    >
      {t("nav.signin")}
    </Link>
  );
}
export function GuestOrders({ initial = "" }: { initial?: string }) {
  const { t, lang } = useApp(),
    en = lang === "en";
  const [code, setCode] = useState(initial),
    [verifiedCode,verify]=useState(""),
    [view, setView] = useState<Status>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function lookup() {
    setView(undefined);
    setError("");
    if (!/^[A-Za-z0-9_-]{43}$/.test(code.trim())) {
      setError("invalid");
      return;
    }
    setBusy(true);
    const response = await send<Status>({ action: "find", code: code.trim() });
    if ("error" in response) setError(response.error);
    else {verify(code.trim());setView(response);}
    setBusy(false);
  }
  const opened = useRef(false);
  useEffect(() => {
    if (initial && !opened.current) {
      opened.current = true;
      void lookup();
    }
    // Only open a receipt on first mount. Typing a code never submits it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  return (
    <section className={panel}>
      <h1 className="text-xl font-bold">{en ? "Find an order" : "အော်ဒါရှာရန်"}</h1>
      <form
        autoComplete="off"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void lookup();
        }}
      >
        <label className="block">
          {en ? "Tracking code" : "ခြေရာခံကုဒ်"}
          <Input
            className="mt-2 h-11"
            placeholder={t("guest.private_placeholder")}
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
            autoComplete="off"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setView(undefined);
              setError("");
            }}
          />
        </label>
        <Button disabled={busy} className="min-h-11 w-full">
          {busy ? t("common.loading") : en ? "Check status" : "အခြေအနေကြည့်ရန်"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm leading-relaxed text-destructive">
          {error === "invalid"
            ? en
              ? "Check the private code, not the order number."
              : "အော်ဒါနံပါတ်အစား သီးသန့်ကုဒ်ကို စစ်ဆေးပါ။"
            : error === "slow"
              ? en
                ? "Try again in a minute."
                : "တစ်မိနစ်အကြာတွင် ထပ်ကြိုးစားပါ။"
              : t("common.error")}
        </p>
      )}
      {view && (
        <div role="status" className="space-y-3 border-t border-hairline pt-3">
          <h2 className="text-lg font-bold">{view.shopName}</h2>
          <p className="rounded-xl bg-primary-soft p-3 font-semibold">
            {t(`status.${view.status}`)} ·{" "}
            {t(view.method === "delivery" ? "shop.delivery" : "shop.pickup")}
          </p>
          <PaymentPanel key={verifiedCode} code={verifiedCode} pickup={view.method==="pickup"}/>
          {view.items.map((i, k) => (
            <p key={k} className="flex flex-wrap justify-between gap-2 border-b border-hairline pb-2">
              <span>
                {i.name} × {i.quantity}
              </span>
              <span className="ml-auto font-medium tabular-nums">{formatMMK(i.lineTotal, lang)}</span>
            </p>
          ))}
          <strong className="block text-end text-lg tabular-nums text-price">{formatMMK(view.total, lang)}</strong>
          {view.method === "delivery" && <p>{t("cart.delivery_fee_note")}</p>}
          {view.shopSlug && (
            <Link
              className="flex min-h-11 items-center text-primary underline"
              to="/auth"
              search={{ returnTo: "/shops/" + view.shopSlug + "?chat=1" }}
            >
              {en ? "Sign in to chat" : "စကားပြောရန် အကောင့်ဝင်ပါ"}
            </Link>
          )}
          {view.callShop && (
            <Button asChild variant="outline">
              <a href={"tel:" + view.callShop.replace(/[^+0-9]/g, "")}>{t("guest.call_shop")}</a>
            </Button>
          )}
        </div>
      )}
      {!initial && <SignIn />}
    </section>
  );
}
// Read once per signed-out entry. The server rechecks on every submission.
export function useGuestMode(enabled: boolean) {
  const [mode, setMode] = useState<"off" | "tracking" | "open" | null>(null);
  useEffect(() => {
    if (!enabled) {
      setMode(null);
      return;
    }
    const controller = new AbortController();
    fetch("/api/guest-order", { cache: "no-store", signal: controller.signal })
      .then(async (r) => (r.ok ? (await r.json()).mode : "off"))
      .catch(() => "off")
      .then((m) => {
        if (!controller.signal.aborted) setMode(m === "open" || m === "tracking" ? m : "off");
      });
    return () => controller.abort();
  }, [enabled]);
  return mode;
}
export function GuestCheckout({ shopId }: { shopId: string }) {
  const { t, lang, cart, confirmPurchase } = useApp(),
    en = lang === "en";
  const shop = useCartShop(shopId);
  const [method, setMethod] = useState<DeliveryMethod>();
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [number, setNumber] = useState<number>();
  const [tracking, setTracking] = useState(false);
  // Shown choice only: anything but COD blocks placing the order and nothing about it is sent.
  const [pay, setPay] = useState<Method|null>(null);
  const request = useRef<{ code: string; intent: OrderIntent } | null>(null);
  const lines = cart.filter((l) => l.shopId === shopId);
  const mode = method ?? (shop.data?.offers_pickup ? "pickup" : "delivery");
  const [receiptCode, setReceiptCode] = useState("");
  const code = receiptCode || request.current?.code || "";
  if (number)
    return (
      <>
        <section className={panel}>
          <h1 role="status" className="flex flex-wrap items-center gap-2 text-xl font-bold">
            <ShoppingIcon name="orders" className="size-5 text-primary" />
            {en ? "Order" : "အော်ဒါ"} #{number}
          </h1>
          <p>
            {en
              ? "Save this private Tracking code. Share only the order number with the shop."
              : "ဤခြေရာခံကုဒ်ကို သီးသန့်သိမ်းထားပါ။ ဆိုင်ကို အော်ဒါနံပါတ်သာ ပေးပါ။"}
          </p>
          <code dir="ltr" className="block select-all break-all rounded-xl bg-primary-soft p-3 text-sm leading-relaxed text-heading">{code}</code>
          <Button
            className="min-h-11 w-full" variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code);
                toast.success(en ? "Copied" : "ကူးပြီးပါပြီ");
              } catch {
                toast.error(t("common.error"));
              }
            }}
          >
            {en ? "Copy" : "ကူးရန်"}
          </Button>
          <Button className="h-auto min-h-11 w-full whitespace-normal" onClick={() => setTracking(true)}>
            {en ? "View order status" : "အော်ဒါအခြေအနေကြည့်ရန်"}
          </Button>
        </section>
        {tracking && <GuestOrders initial={code} />}
      </>
    );
  if (shop.isPending) return <p role="status" className={panel}>{t("common.loading")}</p>;
  if (shop.isError) return <ErrorBox onRetry={() => shop.refetch()} />;
  const s = shop.data;
  if (!s || !lines.length || (!s.offers_delivery && !s.offers_pickup))
    return (
      <section className={panel}>
        <Link to="/cart">{t("nav.cart")}</Link>
        <SignIn shop={shopId} />
      </section>
    );
  const submit = async () => {
    if (busy) return;
    if (!request.current) {
      if (guestContactErrors({ name, phone, address, method: mode }).length) {
        setError(t("guest.required"));
        return;
      }
      const token = trackingCode();
      request.current = {
        code: token,
        intent: {
          accountId: "guest",
          shopName: s.name,
          saveAddress: false,
          defaultAddress: false,
          cartSnapshot: lines.map(({ productId, lineId, removed }) => ({
            productId,
            lineId,
            removed: removed ?? 0,
          })),
          payload: {
            p_shop_id: shopId,
            p_items: lines.map((l,index) => ({
              ...(index===0&&pay?{payment:{...pay,amount:total}}:{}),
              ...itemFor(l.productId),
              quantity: l.quantity,
              expected_unit_price: l.unitPrice,
            })),
            p_method: mode,
            p_recipient_name: name,
            p_phone: phone,
            p_address: mode === "delivery" ? address : "",
            p_township_id: null,
            p_note: "",
            p_idempotency_key: "guest-memory-only",
          },
        },
      };
    }
    const { code, intent } = request.current,
      p = intent.payload;
    setBusy(true);
    setError("");
    const res = await send<{ orderNo: number }>({
      action: "place",
      shop: shopId,
      code,
      name: p.p_recipient_name,
      phone: p.p_phone,
      address: p.p_address,
      method: p.p_method,
      items: p.p_items,
    });
    if ("error" in res) {
      if (res.error === "off") {
        setError(t("guest.paused"));
        setReceiptCode(code);
      } else if (res.error === "unavailable" || res.error === "slow")
        setError(
          en
            ? "Order not confirmed. Retry here with the same request."
            : "အော်ဒါအတည်ပြုချက် မရသေးပါ။ ဤနေရာတွင် ထပ်ကြိုးစားပါ။",
        );
      else {
        request.current = null;
        setError(
          res.error === "MEDIA_FULL" ? t("checkout.transfer_full") : res.error === "GUEST_LIMIT"
            ? en
              ? "Two orders are still open at this shop."
              : "ဤဆိုင်တွင် မပြီးသေးသောအော်ဒါနှစ်ခု ရှိပါသည်။"
            : res.error === "invalid"
              ? t("guest.required")
              : en
                ? "Review availability and prices in Cart."
                : "ဈေးခြင်းထဲတွင် ပစ္စည်းနှင့်ဈေးနှုန်းကို ပြန်စစ်ပါ။",
        );
      }
    } else if (res.orderNo) {
      setReceiptCode(code);
      request.current = null;
      setNumber(res.orderNo);if(pay)setTracking(true);
      confirmPurchase(intent);
      setName("");
      setPhone("");
      setAddress("");
    }
    setBusy(false);
  };
  const total = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const units = lines.reduce((sum, l) => sum + l.quantity, 0);
  const locked = busy || !!request.current;
  const blocked = busy;
  const placeLabel = busy
    ? t("common.loading")
    : request.current
      ? t("common.retry")
      : t("checkout.place");
  const items = (
    <ItemsCard
      shopName={s.name}
      lines={lines}
      note={t(mode === "delivery" ? "shop.delivery" : "shop.pickup")}
    />
  );
  return (
    <form
      autoComplete="off"
      className="mx-auto grid max-w-5xl items-start gap-3 pt-3 desk:grid-cols-[minmax(0,1fr)_20rem] desk:gap-5 desk:pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="desk:hidden">{items}</div>
      <div className="min-w-0 space-y-3">
        <fieldset disabled={locked} className="min-w-0 space-y-3">
          <MethodSwitch
            value={mode}
            offers={{ delivery: s.offers_delivery, pickup: s.offers_pickup }}
            onChange={setMethod}
          />
          <CheckoutCard title={t(mode === "delivery" ? "checkout.address" : "checkout.contact")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="guest-name">{t("guest.name")}</Label>
                <Input
                  id="guest-name"
                  className="h-11"
                  required
                  maxLength={100}
                  placeholder={t("ph.name")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="guest-phone">{t("guest.phone")}</Label>
                <Input
                  id="guest-phone"
                  className="h-11"
                  type="tel"
                  inputMode="tel"
                  required
                  maxLength={30}
                  placeholder={t("ph.phone")}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              {mode === "delivery" ? (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="guest-address">{t("guest.address")}</Label>
                  <Input
                    id="guest-address"
                    className="h-11"
                    required
                    maxLength={500}
                    placeholder={t("ph.address")}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-primary-soft p-3 text-sm sm:col-span-2">
                  <p className="font-bold">{t("checkout.pickup_info")}</p>
                  {s.address && <p>{s.address}</p>}
                  {s.pickup_info && <p className="text-muted-foreground">{s.pickup_info}</p>}
                  {s.phone && <p>{s.phone}</p>}
                </div>
              )}
            </div>
          </CheckoutCard>
          <MethodPicker shopId={shopId} method={pay} onChange={setPay} pickup={mode === "pickup"} />
        </fieldset>
        {error && (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-card p-3 text-sm">
            {error}
          </p>
        )}
        {request.current && error && (
          <p className="break-all text-sm">
            {en ? "Save this private code before leaving" : "မထွက်မီ သီးသန့်ကုဒ်ကို သိမ်းထားပါ"}
            <br />
            {code}
          </p>
        )}
        {receiptCode && request.current && <GuestOrders initial={receiptCode} />}
        {!request.current && <SignIn shop={shopId} />}
      </div>
      <aside className="min-w-0 space-y-3 desk:sticky desk:top-[calc(var(--shell-header-height)+1rem)]">
        <div className="hidden desk:block">{items}</div>
        <TotalsCard units={units} total={total} delivery={mode === "delivery"}>
          <Button
            className="mt-3 hidden h-11 w-full rounded-full text-sm font-bold desk:inline-flex"
            disabled={blocked}
          >
            {placeLabel}
          </Button>
        </TotalsCard>
      </aside>
      <StickyActionBar>
        <PayableTotal total={total} />
        <Button
          className="h-11 min-w-0 max-w-[58%] shrink rounded-full px-5 text-sm font-bold"
          disabled={blocked}
        >
          <span className="truncate">{placeLabel}</span>
        </Button>
      </StickyActionBar>
    </form>
  );
}
