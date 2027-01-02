import {MethodPicker,type Method} from "@/components/site/manual-payments"
import { Choice } from "@/components/ui/choice";
import { GuestCheckout, useGuestMode } from "@/components/site/guest-order";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
  cartCounts,
  cartTotals,
  errorKey,
  formatMMK,
  type CartLine,
  type DeliveryMethod,
} from "@/lib/domain/rules";
import {
  matchesOrderCart,
  orderRecoveryKey,
  orderRecoveryPrefix,
  orderRejection,

  parseOrderIntent,
  quoteCheckout,
  type OrderIntent,

} from "@/lib/domain/checkout";
import { townshipsQuery, useCartShop } from "@/lib/queries";
import { addressesQueryKey, addressesTable, fetchAddresses, type Address } from "@/lib/addresses";
import { EmptyState, StickyActionBar } from "@/components/site/bits";
import { useTownshipName } from "@/components/site/cards";
import { RequireAuth } from "@/components/site/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  CheckoutCard,
  ItemsCard,
  MethodSwitch,
  PayableTotal,

  TotalsCard,
} from "@/components/site/checkout-section";
import { addressTypeLabel } from "@/lib/domain/address";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/checkout")({
  validateSearch: z.object({ shop: z.string().optional() }),
  head: () => ({
    meta: [
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Checkout · Bago Market" },
      { name: "description", content: "Choose shop delivery or pickup and place your order." },
      { property: "og:title", content: "Checkout · Bago Market" },
      { property: "og:description", content: "Complete your Bago Market order." },
    ],
  }),
  component: Entry,
});
function Entry() {
  const { session, authReady } = useApp();
  const { shop } = Route.useSearch();
  const guest = authReady && !session;
  const mode = useGuestMode(guest);
  if (guest && mode === null) return null;
  if (guest && shop && mode === "open") return <GuestCheckout key={shop} shopId={shop} />;
  return (
    <RequireAuth>
      <Checkout />
    </RequireAuth>
  );
}

type Recovery = OrderIntent | "unavailable" | null;
const orderIdPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function readRecovery(accountId: string, shopId?: string): Recovery {
  try {
    const storage = window.sessionStorage;
    if (shopId) {
      const key = orderRecoveryKey(accountId, shopId);
      const raw = storage.getItem(key);
      return raw === null ? null : parseOrderIntent(raw, accountId, key);
    }
    const prefix = orderRecoveryPrefix(accountId);
    let intent: OrderIntent | null = null;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const raw = storage.getItem(key);
      if (intent || !raw) return "unavailable";
      intent = parseOrderIntent(raw, accountId, key);
    }
    return intent;
  } catch {
    return "unavailable";
  }
}

function sameCartItems(a: CartLine[], b: CartLine[]) {
  return (
    a.length === b.length &&
    a.every((line, i) => {
      const other = b[i];
      return (
        other?.productId === line.productId &&
        other.shopId === line.shopId &&
        other.quantity === line.quantity
      );
    })
  );
}

async function fetchQuote(cart: CartLine[], shopId: string) {
  const { data, error } = await supabase
    .from("products")
    .select("id,shop_id,price,sale_price,stock,is_active,has_choices")
    .eq("shop_id", shopId)
    .in(
      "id",
      cart.map((item) => baseId(item.productId)),
    );
  if (error || !data) throw error ?? new Error("Missing product quote");
  return quoteCheckout(cart, await quoteChoices(cart,data), shopId);
}

import {baseId,itemFor} from "@/lib/domain/product-choices";
import {quoteChoices} from "@/lib/product-choices"
function Checkout() {
  const { session, cart } = useApp();
  const accountId = session?.user.id;
  const { shop } = Route.useSearch();
  // Old links can open a single shop or recover a pending request, never buy a mixed cart.
  const [shopId] = useState(() =>
    cart.every((l) => l.shopId === cart[0]?.shopId) ? cart[0]?.shopId : undefined,
  );
  return accountId ? (
    <CheckoutForAccount
      key={accountId + ":" + shop}
      accountId={accountId}
      shopId={shop ?? shopId}
      scoped={shop !== undefined}
    />
  ) : null;
}

function CheckoutForAccount({
  accountId,
  shopId,
  scoped,
}: {
  accountId: string;
  shopId: string | undefined;
  scoped: boolean;
}) {
  const { t, lang, pick, cart: allLines, confirmPurchase, session, township } = useApp();
  // Additions after opening checkout belong to a later purchase. Respect removals.
  const [selection] = useState(() => allLines.filter((line) => line.shopId === shopId));
  const cart = selection.flatMap((original) => {
    const line = allLines.find(
      (l) =>
        l.shopId === shopId && l.productId === original.productId && l.lineId === original.lineId,
    );
    if (!line) return [];
    const removed = Math.max(0, (line.removed ?? 0) - (original.removed ?? 0));
    const quantity = Math.min(line.quantity, original.quantity - removed);
    return quantity > 0 ? [{ ...line, quantity, unitPrice: original.unitPrice }] : [];
  });
  const navigate = useNavigate();
  const shop = useCartShop(shopId);
  const towns = useQuery(townshipsQuery);
  const twName = useTownshipName();
  const [method, setMethod] = useState<DeliveryMethod | null>(null);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    township: township ?? "",
    address: "",
    note: "",
  });
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "phone" | "township" | "address" | "note", string>>
  >({});
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(false);
  const cartRef = useRef(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [recovery, setRecovery] = useState<Recovery>(() =>
    readRecovery(accountId, scoped ? shopId : undefined),
  );
  const [revised, setRevised] = useState<CartLine[] | null>(null);
  const [saveAddr, setSaveAddr] = useState(false);
  // Shown choice only: nothing about it is sent, and anything but COD blocks placing the order.
  const [pay, setPay] = useState<Method|null>(null);
  const [addrId, setAddrId] = useState<string | null>(null);
  const addrs = useQuery({
    queryKey: addressesQueryKey(session?.user.id),
    enabled: !!session,
    queryFn: fetchAddresses,
  });
  const edited = useRef(new Set<keyof typeof form>());
  function change(field: keyof typeof form, value: string) {
    edited.current.add(field);
    setForm((previous) => ({ ...previous, [field]: value }));
  }
  const pickAddr = (a: Address, automatic = false) => {
    setAddrId(a.id);
    setForm((f) => ({
      ...f,
      name: automatic && edited.current.has("name") ? f.name : a.recipient_name,
      phone: automatic && edited.current.has("phone") ? f.phone : a.phone,
      township: automatic && edited.current.has("township") ? f.township : (a.township_id ?? ""),
      address: a.address,
    }));
  };
  useEffect(() => {
    const d = addrs.data?.find((a) => a.is_default) ?? addrs.data?.[0];
    if (d && addrId === null) pickAddr(d, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addrs.data]);

  useEffect(() => {
    if (shop.data && method === null) {
      if (shop.data.offers_delivery) setMethod("delivery");
      else if (shop.data.offers_pickup) setMethod("pickup");
    }
  }, [shop.data, method]);
  useEffect(() => {
    if (!session) return;
    supabase
      .from("profiles")
      .select("full_name, phone")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data)
          setForm((f) => ({
            ...f,
            name: edited.current.has("name") ? f.name : f.name || data.full_name || "",
            phone: edited.current.has("phone") ? f.phone : f.phone || data.phone || "",
          }));
      });
  }, [session]);

  const s = shop.data;
  const reviewed = revised && sameCartItems(cart, revised) ? revised : null;
  const displayLines = reviewed ?? cart;
  const totals = cartTotals(displayLines);
  const placeLabel = t(reviewed ? "checkout.confirm_price" : "checkout.place");

  const showQuote = (lines: CartLine[]) => {
    setRevised(lines);
    toast.warning(t("checkout.price_review"));
  };

  const release = (intent: OrderIntent) => {
    try {
      const storage = window.sessionStorage;
      const key = orderRecoveryKey(accountId, intent.payload.p_shop_id);
      const raw = storage.getItem(key);
      if (
        raw &&
        parseOrderIntent(raw, accountId, key).payload.p_idempotency_key ===
          intent.payload.p_idempotency_key
      ) {
        storage.removeItem(key);
      }
      if (mounted.current) setRecovery(readRecovery(accountId, scoped ? shopId : undefined));
      return true;
    } catch {
      if (mounted.current) setRecovery("unavailable");
      return false;
    }
  };

  const dispatch = async (intent: OrderIntent, retry: boolean, token: string) => {
    const { data, error, status } = await supabase
      .rpc("place_order", {
        ...intent.payload,
        // The generated Supabase type does not express the RPC's nullable UUID argument.
        p_township_id: intent.payload.p_township_id as string,
      })
      .setHeader("Authorization", "Bearer " + token);
    if (error || typeof data !== "string" || !orderIdPattern.test(data)) {
      const rejection = error && orderRejection(error, status, retry);
      if (!rejection) {
        if (mounted.current) toast.warning(t("checkout.order_unconfirmed"));
        return;
      }
      release(intent);
      if (!mounted.current) return;
      if (rejection === "PRICE_CHANGED" && matchesOrderCart(cartRef.current, intent)) {
        try {
          const fresh = await fetchQuote(cartRef.current, intent.payload.p_shop_id);
          if (!mounted.current) return;
          if ("lines" in fresh) showQuote(fresh.lines);
          else toast.error(t(errorKey(fresh.error)));
        } catch {
          if (mounted.current) toast.error(t("err.generic"));
        }
      } else {
        toast.error(t(rejection === "MEDIA_FULL" ? "checkout.transfer_full" : errorKey(rejection)));
      }
      return;
    }

    if (!mounted.current) return;
    const current = (await supabase.auth.getSession()).data.session;
    if (current?.user.id !== accountId || !mounted.current) return;
    const cartPersisted = confirmPurchase(intent);
    const released = cartPersisted && release(intent);
    toast.success(t("checkout.success"));
    const { payload } = intent;
    if (released && intent.saveAddress && payload.p_method === "delivery") {
      try {
        const { error: addressError } = await addressesTable()
          .insert({
            user_id: accountId,
            recipient_name: payload.p_recipient_name.trim(),
            phone: payload.p_phone.trim(),
            township_id: payload.p_township_id,
            address: payload.p_address.trim(),
            is_default: intent.defaultAddress,
          })
          .setHeader("Authorization", "Bearer " + current.access_token);
        if (addressError && mounted.current) toast.warning(t("checkout.address_save_failed"));
      } catch {
        if (mounted.current) toast.warning(t("checkout.address_save_failed"));
      }
    } else if (intent.saveAddress && payload.p_method === "delivery") {
      toast.warning(t("checkout.address_save_failed"));
    }
    if (mounted.current) await navigate({ to: "/orders/$id", params: { id: data } });
  };

  const send = async (intent?: OrderIntent, quote?: CartLine[]) => {
    if (submitting.current || recovery === "unavailable") return;
    submitting.current = true;
    setBusy(true);
    let submitted = false;
    try {
      const current = (await supabase.auth.getSession()).data.session;
      if (current?.user.id !== accountId || !mounted.current || !current.access_token) return;
      const saved = readRecovery(accountId, scoped ? shopId : undefined);
      if (saved === "unavailable") {
        setRecovery(saved);
        return;
      }
      if (intent) {
        if (saved?.payload.p_idempotency_key !== intent.payload.p_idempotency_key) {
          setRecovery(saved);
          return;
        }
      } else {
        if (saved) {
          setRecovery(saved);
          return;
        }
        if (!s || !method || !quote) return;
        const fresh = await fetchQuote(quote, s.id);
        if (!mounted.current || !sameCartItems(quote, cartRef.current)) return;
        if ("error" in fresh) {
          toast.error(t(errorKey(fresh.error)));
          return;
        }
        if (fresh.lines.some((line, i) => line.unitPrice !== quote[i]?.unitPrice)) {
          showQuote(fresh.lines);
          return;
        }
        intent = {
          accountId,
          shopName: s.name,
          cartSnapshot: fresh.lines.map(({ productId, lineId, removed }) => ({
            productId,
            lineId,
            removed: removed ?? 0,
          })),
          saveAddress: saveAddr,
          defaultAddress: addrs.isSuccess && !addrs.data?.length,
          payload: {
            p_shop_id: s.id,
            p_items: fresh.lines.map((line,index) => ({
              ...(index===0&&pay?{payment:{...pay,amount:totals.total}}:{}),
              ...itemFor(line.productId),
              quantity: line.quantity,
              expected_unit_price: line.unitPrice,
            })),
            p_method: method,
            p_recipient_name: form.name,
            p_phone: form.phone,
            p_township_id: (method === "delivery" ? form.township : s.township_id) || null,
            p_address: method === "delivery" ? form.address : "",
            p_note: form.note,
            p_idempotency_key: crypto.randomUUID(),
          },
        };
        const key = orderRecoveryKey(accountId, s.id);
        try {
          const raw = JSON.stringify(intent);
          parseOrderIntent(raw, accountId, key);
          window.sessionStorage.setItem(key, raw);
        } catch {
          setRecovery("unavailable");
          return;
        }
        setRecovery(intent);
      }
      submitted = true;
      await dispatch(intent, !!saved, current.access_token);
    } catch {
      if (mounted.current) toast.error(t(submitted ? "checkout.order_unconfirmed" : "err.generic"));
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const submit = () => {
    if (submitting.current || !s || recovery) return;
    const e: { name?: string; phone?: string; address?: string; township?: string } = {};
    if (!form.name.trim()) e.name = t("checkout.required");
    if (!/^[0-9+\-\s]{6,20}$/.test(form.phone.trim())) e.phone = t("checkout.phone_invalid");
    if (method === "delivery" && !form.address.trim()) e.address = t("checkout.required");
    if (method === "delivery" && !form.township) e.township = t("checkout.required");
    setErrors(e);
    if (Object.keys(e).length || !method) {
      const first = e.name ? "name" : e.phone ? "phone" : e.township ? "township" : "address";
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return;
    }
    void send(undefined, displayLines);
  };

  if (recovery) {
    return (
      <section className="surface mx-auto my-8 max-w-lg space-y-4 p-5">
        <h1 className="text-xl font-bold">{t("checkout.title")}</h1>
        {recovery !== "unavailable" && <p className="font-medium">{recovery.shopName}</p>}
        <p role="status" className="text-sm">
          {t(
            recovery === "unavailable"
              ? "checkout.recovery_unavailable"
              : busy
                ? "checkout.placing"
                : "checkout.order_unconfirmed",
          )}
        </p>
        {recovery !== "unavailable" && (
          <Button disabled={busy} onClick={() => void send(recovery)}>
            {t("checkout.retry_order")}
          </Button>
        )}
        <Link to="/orders" className="block text-sm text-primary underline">
          {t("orders.title")}
        </Link>
      </section>
    );
  }
  if (cart.length === 0)
    return (
      <div className="py-10">
        <EmptyState
          text={t(allLines.length ? "cart.one_shop_hint" : "cart.empty")}
          action={
            <Button asChild>
              <Link to="/cart">{t("cart.title")}</Link>
            </Button>
          }
        />
      </div>
    );
  if (!s) {
    if (shop.isLoading)
      return (
        <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>
      );
    return (
      <div className="space-y-3 py-10 text-center">
        <p role="alert">{t("checkout.shop_unavailable")}</p>
        <Button variant="outline" onClick={() => void shop.refetch()}>
          {t("common.retry")}
        </Button>
        <Link to="/cart" className="block text-sm text-primary underline">
          {t("cart.title")}
        </Link>
      </div>
    );
  }

  const field = (k: keyof typeof form, label: string, el: React.ReactNode) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      {el}
      {errors[k] && (
        <p role="alert" id={`${k}-error`} className="text-xs text-destructive">
          {errors[k]}
        </p>
      )}
    </div>
  );

  const delivery = method === "delivery";
  const units = cartCounts(displayLines).units;
  const blocked = busy || !method;
  const place = (className: string) => (
    <Button className={className} disabled={blocked} onClick={submit}>
      <span className="min-w-0 whitespace-normal wrap-anywhere leading-relaxed">{busy ? t("checkout.placing") : placeLabel}</span>
    </Button>
  );
  const items = (
    <ItemsCard
      shopName={s.name}
      lines={displayLines}
      {...(method ? { note: t(delivery ? "shop.delivery" : "shop.pickup") } : {})}
    />
  );

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-3 pt-3 desk:grid-cols-[minmax(0,1fr)_20rem] desk:gap-5 desk:pt-5">
      <div className="desk:hidden">{items}</div>
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <MethodSwitch
          value={method}
          offers={{ delivery: s.offers_delivery, pickup: s.offers_pickup }}
          onChange={setMethod}
        />
        <CheckoutCard title={t(delivery ? "checkout.address" : "checkout.contact")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {delivery && (addrs.data ?? []).length > 0 && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>{t("addr.saved")}</Label>
                <div className="flex flex-wrap gap-2">
                  {(addrs.data ?? []).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => pickAddr(a)}
                      className={cn(
                        "min-h-9 rounded-full border px-3 py-1.5 text-xs font-semibold",
                        addrId === a.id
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-hairline bg-card",
                      )}
                    >
                      {addressTypeLabel(a.label, t) || a.recipient_name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {field(
              "name",
              t("checkout.name"),
              <Input
                id="name"
                autoComplete="name"
                className="h-11"
                placeholder={t("ph.name")}
                value={form.name}
                onChange={(e) => change("name", e.target.value)}
              />,
            )}
            {field(
              "phone",
              t("checkout.phone"),
              <Input
                id="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                className="h-11"
                placeholder={t("ph.phone")}
                value={form.phone}
                onChange={(e) => change("phone", e.target.value)}
              />,
            )}
            {delivery ? (
              <>
                <div className="sm:col-span-2">
                  {field(
                    "township",
                    t("checkout.township"),
                    <Choice
                      id="township"
                      value={form.township}
                      onValueChange={(v) => change("township", v)}
                      className="field-select w-full"
                    >
                      <option value="">—</option>
                      {towns.data?.map((x) => (
                        <option key={x.id} value={x.id}>
                          {pick(x.name_my, x.name_en)}
                        </option>
                      ))}
                    </Choice>,
                  )}
                </div>
                <div className="sm:col-span-2">
                  {field(
                    "address",
                    t("checkout.address"),
                    <Textarea
                      id="address"
                      autoComplete="street-address"
                      rows={2}
                      placeholder={t("ph.address")}
                      value={form.address}
                      onChange={(e) => {
                        setAddrId("");
                        change("address", e.target.value);
                      }}
                    />,
                  )}
                </div>
                {addrId === "" || !(addrs.data ?? []).length ? (
                  <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={saveAddr}
                      onChange={(e) => setSaveAddr(e.target.checked)}
                    />
                    {t("addr.save_this")}
                  </label>
                ) : null}
              </>
            ) : (
              method === "pickup" && (
                <div className="rounded-xl bg-primary-soft p-3 text-sm sm:col-span-2">
                  <p className="font-bold">{t("checkout.pickup_info")}</p>
                  <p>{[s.address, twName(s.township_id)].filter(Boolean).join(", ")}</p>
                  {s.pickup_info && <p className="text-muted-foreground">{s.pickup_info}</p>}
                  {s.phone && <p>{s.phone}</p>}
                </div>
              )
            )}
          </div>
        </CheckoutCard>
        <MethodPicker shopId={s.id} method={pay} onChange={setPay} pickup={method === "pickup"} />
        <CheckoutCard title={t("checkout.note")} aside={t("common.optional")}>
          <Label htmlFor="note" className="sr-only">
            {`${t("checkout.note")} ${t("common.optional")}`}
          </Label>
          <Textarea
            id="note"
            rows={2}
            placeholder={t("ph.order_note")}
            value={form.note}
            onChange={(e) => change("note", e.target.value)}
          />
        </CheckoutCard>
      </fieldset>
      <aside className="min-w-0 space-y-3 desk:sticky desk:top-[calc(var(--shell-header-height)+1rem)]">
        <div className="hidden desk:block">{items}</div>
        {reviewed && (
          <div role="status" className="space-y-2 rounded-2xl border border-gold bg-card p-3 text-sm">
            <p className="font-bold">{t("checkout.price_review")}</p>
            {reviewed.map((line, i) => (
              <p key={line.productId}>
                {line.name} · {formatMMK(line.unitPrice, lang)}
                {line.unitPrice !== cart[i]?.unitPrice && (
                  <del className="ml-2 text-muted-foreground">
                    {formatMMK(cart[i]!.unitPrice, lang)}
                  </del>
                )}
              </p>
            ))}
          </div>
        )}
        <TotalsCard units={units} total={totals.total} delivery={delivery}>
          {place("mt-3 hidden h-11 w-full rounded-full text-sm font-bold desk:inline-flex")}
        </TotalsCard>
      </aside>
      <StickyActionBar>
        <PayableTotal total={totals.total} />
        {place("h-auto min-h-11 min-w-0 max-w-[58%] shrink rounded-2xl px-3 text-sm font-bold")}
      </StickyActionBar>
    </div>
  );
}
