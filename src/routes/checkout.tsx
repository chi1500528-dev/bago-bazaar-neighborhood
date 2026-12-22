import { Choice } from "@/components/ui/choice";
import { GuestCheckout, useGuestMode } from "@/components/site/guest-order";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Truck, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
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
import { CheckoutSection } from "@/components/site/checkout-section";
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
    .select("id,shop_id,price,sale_price,stock,is_active")
    .eq("shop_id", shopId)
    .in(
      "id",
      cart.map((item) => item.productId),
    );
  if (error || !data) throw error ?? new Error("Missing product quote");
  return quoteCheckout(cart, data, shopId);
}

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
  const [sections, setSections] = useState({
    customer: null as boolean | null,
    address: true,
    note: false,
    payment: false,
    items: false,
  });
  const customerValid = !!form.name.trim() && /^[0-9+\-\s]{6,20}$/.test(form.phone.trim());
  const toggle = (section: "customer" | "address" | "note" | "payment" | "items") =>
    setSections((previous) => ({ ...previous, [section]: !(previous[section] ?? !customerValid) }));
  const [saveAddr, setSaveAddr] = useState(false);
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
    setSections((previous) => ({ ...previous, items: true }));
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
        toast.error(t(errorKey(rejection)));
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
            p_items: fresh.lines.map((line) => ({
              product_id: line.productId,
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
      setSections((previous) => ({
        ...previous,
        ...(e.name || e.phone ? { customer: true } : {}),
        ...(e.address || e.township ? { address: true } : {}),
      }));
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

  return (
    <div className="mx-auto grid max-w-[77rem] gap-6 py-6 lg:grid-cols-[1fr_22rem]">
      <fieldset disabled={busy} className="min-w-0 space-y-6">
        <h1 className="text-2xl font-bold">{t("checkout.title")}</h1>
        <ol className="flex flex-wrap gap-3 text-sm">
          <li className="text-muted-foreground">
            <Link to="/cart">1 · {t("cart.title")}</Link>
          </li>
          <li aria-current="step" className="font-bold text-primary">
            2 · {t("checkout.title")}
          </li>
          <li className="text-muted-foreground">3 · {t("shopping.complete")}</li>
        </ol>
        <p className="flex items-center gap-2 font-bold">
          <Store className="size-5 text-primary" />
          {s.name}
        </p>
        <section className="space-y-3">
          <h2 className="font-semibold">{t("checkout.method")}</h2>
          <p className="text-sm text-muted-foreground">{t("shopping.delivery_coverage")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["delivery", Truck, s.offers_delivery],
                ["pickup", Store, s.offers_pickup],
              ] as const
            ).map(([m, Icon, ok]) => (
              <button
                key={m}
                disabled={!ok}
                aria-pressed={method === m}
                onClick={() => setMethod(m)}
                className={cn(
                  "surface flex min-h-16 items-start gap-3 rounded-2xl p-4 text-left transition-colors disabled:opacity-40",
                  method === m && "border-primary ring-2 ring-primary/15",
                )}
              >
                <Icon className="mt-0.5 size-5 text-primary" />
                <span>
                  <span className="block font-medium">
                    {t(m === "delivery" ? "checkout.delivery" : "checkout.pickup")}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {m === "delivery" ? t("cart.delivery_fee_note") : s.name}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
        <CheckoutSection
          title={t("checkout.customer")}
          open={sections.customer ?? !customerValid}
          onToggle={() => toggle("customer")}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {field(
              "name",
              t("checkout.name"),
              <Input
                id="name"
                autoComplete="name"
                className="h-11"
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
                value={form.phone}
                onChange={(e) => change("phone", e.target.value)}
              />,
            )}
          </div>
        </CheckoutSection>
        <CheckoutSection
          title={t(method === "delivery" ? "checkout.address" : "checkout.pickup_info")}
          open={sections.address}
          onToggle={() => toggle("address")}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {method === "delivery" ? (
              <>
                {(addrs.data ?? []).length > 0 && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>{t("addr.saved")}</Label>
                    <div className="flex flex-wrap gap-2">
                      {(addrs.data ?? []).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => pickAddr(a)}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-xs",
                            addrId === a.id
                              ? "border-primary bg-primary-soft text-primary"
                              : "bg-card",
                          )}
                        >
                          {a.label || a.recipient_name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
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
                <div className="sm:col-span-2">
                  {field(
                    "address",
                    t("checkout.address"),
                    <Textarea
                      id="address"
                      autoComplete="street-address"
                      rows={2}
                      value={form.address}
                      onChange={(e) => {
                        setAddrId("");
                        change("address", e.target.value);
                      }}
                    />,
                  )}
                </div>
                {addrId === "" || !(addrs.data ?? []).length ? (
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={saveAddr}
                      onChange={(e) => setSaveAddr(e.target.checked)}
                    />
                    {t("addr.save_this")}
                  </label>
                ) : null}
              </>
            ) : (
              <div className="rounded-md bg-primary-soft p-3 text-sm sm:col-span-2">
                <p className="font-medium">{t("checkout.pickup_info")}</p>
                <p>{[s.address, twName(s.township_id)].filter(Boolean).join(", ")}</p>
                {s.pickup_info && <p className="text-muted-foreground">{s.pickup_info}</p>}
                {s.phone && <p>{s.phone}</p>}
              </div>
            )}
          </div>
        </CheckoutSection>
        <CheckoutSection
          title={`${t("checkout.note")} ${t("common.optional")}`}
          open={sections.note}
          onToggle={() => toggle("note")}
        >
          <div>
            {field(
              "note",
              `${t("checkout.note")} ${t("common.optional")}`,
              <Textarea
                id="note"
                rows={2}
                value={form.note}
                onChange={(e) => change("note", e.target.value)}
              />,
            )}
          </div>
        </CheckoutSection>
        <CheckoutSection
          title={t("checkout.payment")}
          open={sections.payment}
          onToggle={() => toggle("payment")}
        >
          <p className="text-sm">{t("checkout.payment_cod")}</p>
        </CheckoutSection>
      </fieldset>
      <aside className="h-fit space-y-4 lg:sticky lg:top-24">
        <h2 className="font-semibold">{t("checkout.summary")}</h2>
        <p className="text-sm text-muted-foreground">{s.name}</p>
        {reviewed && (
          <div role="status" className="surface space-y-2 p-3 text-sm">
            <p className="font-medium">{t("checkout.price_review")}</p>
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
        <CheckoutSection
          title={t("orders.items")}
          open={sections.items}
          onToggle={() => toggle("items")}
        >
          <ul className="space-y-1.5 text-sm">
            {displayLines.map((l) => (
              <li key={l.productId} className="flex justify-between gap-3">
                <span className="line-clamp-1">
                  {l.quantity} × {l.name}
                </span>
                <span className="shrink-0">{formatMMK(l.unitPrice * l.quantity, lang)}</span>
              </li>
            ))}
          </ul>
        </CheckoutSection>
        <div className="space-y-1 border-t pt-3 text-sm">
          <div className="flex justify-between pt-1 text-base font-bold">
            <span>{t("cart.total")}</span>
            <span className="text-price">{formatMMK(totals.total, lang)}</span>
          </div>
        </div>
        <Button
          size="lg"
          className="hidden w-full md:inline-flex"
          disabled={busy || !method}
          onClick={submit}
        >
          {busy ? t("checkout.placing") : placeLabel}
        </Button>
        <Link
          to="/cart"
          className="block py-2 text-center text-xs text-muted-foreground hover:underline"
        >
          {t("common.back")}
        </Link>
      </aside>
      <StickyActionBar>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted-foreground">{t("cart.total")}</span>
          <span className="text-lg font-bold text-price">{formatMMK(totals.total, lang)}</span>
        </span>
        <Button
          size="lg"
          className="min-h-12 max-w-[58%] shrink-0 whitespace-normal"
          disabled={busy || !method}
          onClick={submit}
        >
          {busy ? t("checkout.placing") : placeLabel}
        </Button>
      </StickyActionBar>
    </div>
  );
}
