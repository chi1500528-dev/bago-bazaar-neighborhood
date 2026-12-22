import { Choice } from "@/components/ui/choice";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { useCartShop } from "@/lib/queries";
import { formatMMK, type DeliveryMethod } from "@/lib/domain/rules";
import type { OrderIntent } from "@/lib/domain/checkout";
import { guestContactErrors, type guestStatusView } from "@/lib/domain/guest-checkout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBox } from "./bits";

type Status = ReturnType<typeof guestStatusView>;
const panel = "surface mx-auto my-5 max-w-lg space-y-4 p-4 md:p-6";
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
    else setView(response);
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
        <p role="alert">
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
        <div className="space-y-3">
          <h2 className="font-bold">{view.shopName}</h2>
          <p className="rounded-xl bg-primary-soft p-3 font-semibold">
            {t(`status.${view.status}`)} ·{" "}
            {t(view.method === "delivery" ? "shop.delivery" : "shop.pickup")}
          </p>
          {view.items.map((i, k) => (
            <p key={k} className="flex justify-between gap-2">
              <span>
                {i.name} × {i.quantity}
              </span>
              <span>{formatMMK(i.lineTotal, lang)}</span>
            </p>
          ))}
          <strong className="block text-price">{formatMMK(view.total, lang)}</strong>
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
  const request = useRef<{ code: string; intent: OrderIntent } | null>(null);
  const lines = cart.filter((l) => l.shopId === shopId);
  const mode = method ?? (shop.data?.offers_pickup ? "pickup" : "delivery");
  const [receiptCode, setReceiptCode] = useState("");
  const code = receiptCode || request.current?.code || "";
  if (number)
    return (
      <>
        <section className={panel}>
          <h1 className="text-xl font-bold">
            {en ? "Order" : "အော်ဒါ"} #{number}
          </h1>
          <p>
            {en
              ? "Save this private Tracking code. Share only the order number with the shop."
              : "ဤခြေရာခံကုဒ်ကို သီးသန့်သိမ်းထားပါ။ ဆိုင်ကို အော်ဒါနံပါတ်သာ ပေးပါ။"}
          </p>
          <code className="block break-all rounded-xl bg-primary-soft p-3">{code}</code>
          <Button
            variant="outline"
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
          <Button className="w-full" onClick={() => setTracking(true)}>
            {en ? "View order status" : "အော်ဒါအခြေအနေကြည့်ရန်"}
          </Button>
        </section>
        {tracking && <GuestOrders initial={code} />}
      </>
    );
  if (shop.isPending) return <p>{t("common.loading")}</p>;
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
            p_items: lines.map((l) => ({
              product_id: l.productId,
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
          res.error === "GUEST_LIMIT"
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
      setNumber(res.orderNo);
      confirmPurchase(intent);
      setName("");
      setPhone("");
      setAddress("");
    }
    setBusy(false);
  };
  return (
    <section className={panel}>
      <h1 className="text-xl font-bold">
        {t("checkout.title")} · {s.name}
      </h1>
      {lines.map((l) => (
        <p key={l.productId} className="flex justify-between gap-3">
          <span>
            {l.name} × {l.quantity}
          </span>
          <span>{formatMMK(l.unitPrice * l.quantity, lang)}</span>
        </p>
      ))}
      <strong className="block text-price">
        {t("cart.total")} ·{" "}
        {formatMMK(
          lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0),
          lang,
        )}
      </strong>
      <p className="text-sm text-muted-foreground">{t("checkout.payment_cod")}</p>
      <form
        autoComplete="off"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy || !!request.current} className="min-w-0 space-y-3">
          <label className="block">
            {t("checkout.method")}
            <Choice
              aria-label={t("checkout.method")}
              className="min-h-11 w-full rounded-xl border bg-surface px-3"
              value={mode}
              onValueChange={(v) => setMethod(v as DeliveryMethod)}
            >
              {s.offers_pickup && <option value="pickup">{t("shop.pickup")}</option>}
              {s.offers_delivery && <option value="delivery">{t("shop.delivery")}</option>}
            </Choice>
          </label>
          <label className="block">
            {t("guest.name")}
            <Input
              className="h-11"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block">
            {t("guest.phone")}
            <Input
              className="h-11"
              type="tel"
              required
              maxLength={30}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          {mode === "delivery" && (
            <>
              <label className="block">
                {t("guest.address")}
                <Input
                  className="h-11"
                  required
                  maxLength={500}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </label>
              <p>{t("cart.delivery_fee_note")}</p>
            </>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {request.current && error && (
          <p className="break-all text-sm">
            {en ? "Save this private code before leaving" : "မထွက်မီ သီးသန့်ကုဒ်ကို သိမ်းထားပါ"}
            <br />
            {code}
          </p>
        )}
        <Button className="min-h-11 w-full" disabled={busy}>
          {busy ? t("common.loading") : request.current ? t("common.retry") : t("checkout.place")}
        </Button>
      </form>
      {receiptCode && request.current && <GuestOrders initial={receiptCode} />}
      {!request.current && <SignIn shop={shopId} />}
    </section>
  );
}
