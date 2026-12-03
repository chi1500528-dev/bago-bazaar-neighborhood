import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, Printer, Trash2, Ban, Maximize2, Minimize2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
  PAY_METHODS,
  type PayMethod,
  cashChange,
  changedPrices,
  effectivePrice,
  formatMMK,
  yangonDay,
} from "@/lib/domain/rules";
import { pos, notInstalled, type Movement } from "@/lib/pos";
import {
  afterCheckoutError,
  canApplyScan,
  escapeExitsFullscreen,
  inputAfterFailedScan,
  leaveDecision,
  payloadToSend,
  type CheckoutPayload,
} from "@/lib/domain/pos-session";
import type { TKey } from "@/lib/i18n/dict";
import { MediaImg, EmptyState } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type Line = {
  productId: string;
  name: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  stock: number;
};
const newKey = () => crypto.randomUUID();
/** No answer from the server (dropped connection, timeout, relay error): outcome unknown. */
const isNetwork = (e: { message: string; code?: string }) =>
  !e.code &&
  /failed to fetch|networkerror|network request failed|load failed|aborted/i.test(e.message ?? "");

/** Current sale state, read by merchant navigation so an unfinished sale is never silently dropped. */
export const posGuard = { state: "idle" as "idle" | "dirty" | "busy" | "uncertain" };
/** Returns true when it is safe to leave the Sell screen (asks before discarding an ordinary sale). */
export function confirmLeavePos(t: (k: TKey) => string) {
  const d = leaveDecision(posGuard.state);
  if (d === "block") {
    toast.error(t("pos.leave_blocked"));
    return false;
  }
  return d === "confirm" ? window.confirm(t("pos.leave_confirm")) : true;
}
export const CASH_STEPS = [500, 1000, 5000, 10000, 20000] as const;

export function PosSell({ shopId }: { shopId: string }) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const products = useQuery({
    queryKey: ["pos-products", shopId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,name,sku,barcode,price,sale_price,stock,images")
        .eq("shop_id", shopId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
  const day = useQuery({ queryKey: ["pos-day", shopId], queryFn: () => pos.day(shopId) });
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [cash, setCash] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState<string[]>([]);
  // true after a network failure with unknown outcome: the cart is frozen so the retry sends the exact same request.
  const [uncertain, setUncertain] = useState(false);
  const [done, setDone] = useState<{ id: string; n: number; change: number | null } | null>(null);
  const key = useRef(newKey()); // same key for this cart across retries
  const [full, setFull] = useState(false);
  const linesRef = useRef<Line[]>([]);
  linesRef.current = lines;
  const scanQueue = useRef<Promise<void>>(Promise.resolve());
  const locked = busy || uncertain;
  // Live lock: set synchronously when checkout starts so async scan results can't slip in before a render.
  const lockRef = useRef<"busy" | "uncertain" | null>(null);
  const pending = useRef<CheckoutPayload | null>(null);
  const mounted = useRef(true);
  const qRef = useRef("");
  qRef.current = q;
  const syncGuard = () => {
    posGuard.state = lockRef.current ?? (linesRef.current.length ? "dirty" : "idle");
  };
  useEffect(syncGuard, [uncertain, busy, lines.length]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      posGuard.state = "idle";
    };
  }, []);
  // Covers merchant tabs, storefront/market links, header links and browser back; refresh/close gets the browser prompt.
  useBlocker({
    shouldBlockFn: () => !confirmLeavePos(t),
    enableBeforeUnload: () => posGuard.state !== "idle",
  });
  const searchRef = useRef<HTMLInputElement>(null);
  // Only desktop pointers get auto-focus; on phones it pops the keyboard.
  const focusSearch = () => {
    if (window.matchMedia("(pointer: fine) and (min-width: 768px)").matches)
      searchRef.current?.focus();
  };
  useEffect(() => {
    focusSearch();
  }, []);

  const total = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const received = method === "cash" && cash ? Number(cash) : null;
  const change = cashChange(method, total, received);
  const needle = q.trim().toLowerCase();
  const matches = useMemo(
    () =>
      !needle
        ? []
        : (products.data ?? [])
            .filter(
              (p) =>
                p.name.toLowerCase().includes(needle) ||
                (p.sku ?? "").toLowerCase().includes(needle) ||
                (p.barcode ?? "").includes(needle),
            )
            .slice(0, 8),
    [needle, products.data],
  );

  type P = {
    id: string;
    name: string;
    price: number;
    sale_price: number | null;
    stock: number;
    images: string[];
  };
  const add = (p: P) => {
    if (lockRef.current) return;
    if (effectivePrice(p) <= 0) {
      toast.error(`${t("pos.zero_price")}: ${p.name}`);
      return;
    }
    const prev = linesRef.current;
    const cur = prev.find((l) => l.productId === p.id)?.quantity ?? 0;
    if (cur + 1 > p.stock) {
      toast.error(`${t("pos.no_stock")}: ${p.name}`);
      return;
    }
    const next = cur
      ? prev.map((l) => (l.productId === p.id ? { ...l, quantity: l.quantity + 1 } : l))
      : [
          ...prev,
          {
            productId: p.id,
            name: p.name,
            image: p.images[0] ?? null,
            unitPrice: effectivePrice(p),
            quantity: 1,
            stock: p.stock,
          },
        ];
    linesRef.current = next;
    setLines(next);
    setQ("");
    focusSearch();
  };
  // Scans are queued so rapid scanner input is processed one at a time against the latest sale lines.
  const onEnter = () => {
    const code = q.trim();
    if (!code || lockRef.current) return;
    setQ("");
    const scanShop = shopId;
    const fail = (msg: string) => {
      toast.error(msg);
      setQ(inputAfterFailedScan(qRef.current, code));
    };
    scanQueue.current = scanQueue.current
      .then(async () => {
        // Authoritative exact barcode lookup across the whole shop catalog (barcodes stay strings).
        const { data, error } = await supabase
          .from("products")
          .select("id,name,price,sale_price,stock,images")
          .eq("shop_id", shopId)
          .eq("barcode", code)
          .order("id")
          .limit(2);
        const live = {
          lock: posGuard.state,
          mounted: mounted.current,
          scanShopId: scanShop,
          activeShopId: shopId,
        };
        if (!canApplyScan({ ...live, lock: lockRef.current ?? live.lock })) {
          if (mounted.current) toast.error(t("pos.leave_blocked"));
          return;
        }
        if (error) return fail(t("pos.lookup_failed"));
        if (data.length > 1) return fail(t("pos.ambiguous"));
        if (data.length === 1) return add(data[0]!);
        const lc = code.toLowerCase();
        const sku = (products.data ?? []).filter((p) => (p.sku ?? "").toLowerCase() === lc);
        const hit = sku.length === 1 ? sku[0] : matches.length === 1 ? matches[0] : undefined;
        if (hit) add(hit);
        else fail(t("pos.not_found"));
      })
      .catch(() => fail(t("pos.lookup_failed")));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        document.getElementById("pos-pay")?.focus();
      } else if ((e.key === "F8" || e.key === "F9") && !locked) {
        e.preventDefault();
        setMethod(e.key === "F8" ? "cash" : "kbzpay");
        if (e.key === "F9") setCash("");
      } else if (
        e.key === "Escape" &&
        escapeExitsFullscreen(full, !!document.querySelector('[role="dialog"][data-state="open"]'))
      ) {
        setFull(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, full]);
  if (notInstalled(day.data?.error ?? null)) return <EmptyState text={t("pos.setup")} />;
  const setQty = (id: string, n: number) =>
    !lockRef.current &&
    setLines(
      n <= 0
        ? lines.filter((l) => l.productId !== id)
        : lines.map((l) => (l.productId === id ? { ...l, quantity: Math.min(n, l.stock) } : l)),
    );

  const finish = async () => {
    if (lockRef.current === "busy" || (change === "too_low" && !pending.current) || !lines.length)
      return;
    const wasUncertain = lockRef.current === "uncertain";
    lockRef.current = "busy";
    syncGuard();
    setBusy(true);
    const unlock = () => {
      lockRef.current = null;
      pending.current = null;
      setUncertain(false);
    };
    try {
      if (!changed.length && !wasUncertain) {
        // Refresh prices first; if any differ, show them and ask before selling.
        const { data: fresh, error } = await supabase
          .from("products")
          .select("id,price,sale_price,stock")
          .in(
            "id",
            lines.map((l) => l.productId),
          );
        if (error) {
          // Nothing was sent to the sale RPC yet: safe to unlock and try again.
          unlock();
          toast.error(t("pos.lookup_failed"));
          return;
        }
        const cur = Object.fromEntries((fresh ?? []).map((p) => [p.id, effectivePrice(p)]));
        const diff = changedPrices(lines, cur);
        if (diff.length) {
          setLines(lines.map((l) => ({ ...l, unitPrice: cur[l.productId] ?? l.unitPrice })));
          setChanged(diff.map((d) => d.productId));
          key.current = newKey();
          toast.warning(t("pos.price_changed"));
          return;
        }
      }
      // Freeze the exact request before sending; an uncertain retry resends it verbatim.
      const payload = payloadToSend(pending.current, () => ({
        shopId,
        items: lines.map((l) => ({ product_id: l.productId, quantity: l.quantity })),
        payment: method,
        cash: received,
        expectedTotal: total,
        key: key.current,
      }));
      pending.current = payload;
      const { data, error } = await pos.checkout(payload as Parameters<typeof pos.checkout>[0]);
      if (error) {
        if (isNetwork(error)) throw error;
        const code = error.message.split(":")[0] ?? "";
        const pid = error.message.split(":")[1];
        const next = afterCheckoutError(code);
        if (!next.unlock) {
          // A sale may already exist under this key: stay locked, keep the key, never discard silently.
          lockRef.current = "uncertain";
          setUncertain(true);
          toast.error(t("pos.mismatch"));
          return;
        }
        unlock();
        if (next.newKey) key.current = newKey();
        if (code === "ZERO_PRICE") {
          toast.error(
            `${t("pos.zero_price")}: ${lines.find((l) => l.productId === pid)?.name ?? ""}`,
          );
          return;
        }
        if (code === "PRICE_CHANGED") {
          setChanged([]);
          toast.warning(t("pos.price_changed"));
          qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
          return;
        }
        if (code === "OUT_OF_STOCK") {
          qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
          qc.invalidateQueries({ queryKey: ["my-products", shopId] });
          toast.error(
            `${t("pos.no_stock")}: ${lines.find((l) => l.productId === pid)?.name ?? ""}`,
          );
          return;
        }
        if (code === "CASH_TOO_LOW") {
          toast.error(t("pos.too_low"));
          return;
        }
        console.error("pos_checkout", error);
        toast.error(`${t("err.generic")} (${error.code || ""} ${error.message})`.trim());
        return;
      }
      setDone({ id: data!.sale_id, n: data!.sale_number, change: data!.change_due });
      setLines([]);
      setCash("");
      setChanged([]);
      unlock();
      key.current = newKey();
      qc.invalidateQueries({ queryKey: ["pos-day", shopId] });
      qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
      qc.invalidateQueries({ queryKey: ["my-products", shopId] });
    } catch (e) {
      console.error("pos_checkout network", e);
      lockRef.current = "uncertain";
      setUncertain(true); // frozen payload and key kept: retry returns the saved sale instead of a second one
      toast.error(
        `${t("pos.retrying")} (${e instanceof Error ? e.message : ((e as { message?: string })?.message ?? "")})`,
      );
    } finally {
      if (lockRef.current === "busy") lockRef.current = null;
      setBusy(false);
      syncGuard();
    }
  };
  // Explicit, confirmed release of an unresolved sale after the cashier checked today's sales list.
  const discardUnresolved = () => {
    if (!window.confirm(t("pos.discard_confirm"))) return;
    lockRef.current = null;
    pending.current = null;
    key.current = newKey();
    setUncertain(false);
    setLines([]);
    setCash("");
    setChanged([]);
    qc.invalidateQueries({ queryKey: ["pos-day", shopId] });
    setTimeout(syncGuard, 0);
  };

  if (done)
    return (
      <div className="surface mx-auto max-w-md space-y-4 p-6 text-center">
        <p className="font-display text-2xl font-semibold">{t("pos.done", { n: done.n })}</p>
        {done.change != null && (
          <p className="text-lg">
            {t("pos.change")}: <b className="tabular-nums">{formatMMK(done.change, lang)}</b>
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" className="h-11">
            <Link to="/receipt/$id" params={{ id: done.id }}>
              <Printer className="size-4" />
              {t("pos.receipt")}
            </Link>
          </Button>
          <Button
            className="h-11"
            onClick={() => {
              setDone(null);
              setTimeout(focusSearch, 0);
            }}
          >
            {t("pos.new_sale")}
          </Button>
        </div>
      </div>
    );

  const cartList = !lines.length ? (
    <p className="py-6 text-center text-sm text-muted-foreground">{t("pos.empty")}</p>
  ) : (
    <ul className="pos-cart divide-y">
      {lines.map((l) => (
        <li
          key={l.productId}
          className={`flex items-center gap-2 py-2 ${changed.includes(l.productId) ? "rounded bg-gold-soft/60 px-2" : ""}`}
        >
          <span className="min-w-0 flex-1">
            <span className="line-clamp-1 text-sm font-medium">{l.name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatMMK(l.unitPrice, lang)}
            </span>
          </span>
          <Button
            size="icon"
            variant="outline"
            className="size-11 rounded-xl"
            disabled={locked}
            onClick={() => setQty(l.productId, l.quantity - 1)}
            aria-label={t("pos.decrease")}
          >
            <Minus className="size-4" />
          </Button>
          <span className="w-7 text-center tabular-nums">{l.quantity}</span>
          <Button
            size="icon"
            variant="outline"
            className="size-11 rounded-xl"
            onClick={() => setQty(l.productId, l.quantity + 1)}
            disabled={locked || l.quantity >= l.stock}
            aria-label={t("pos.increase")}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-11 rounded-xl"
            disabled={locked}
            onClick={() => setQty(l.productId, 0)}
            aria-label={t("pos.remove")}
          >
            <Trash2 className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
  const checkoutPanel = (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm font-semibold">{t("pos.cart")}</p>
        {cartList}
      </div>
      <div className="border-t border-border/70" />
      <p id="pos-pay" tabIndex={-1} className="text-sm font-semibold outline-hidden">
        {t("pos.pay")}
      </p>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {PAY_METHODS.map((m) => (
          <Button
            variant="ghost"
            key={m}
            type="button"
            aria-pressed={method === m}
            className={`min-h-11 whitespace-normal rounded-xl px-2 text-sm font-medium transition disabled:opacity-50 ${method === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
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
      {method === "cash" && (
        <div className="space-y-1.5">
          <Label htmlFor="pos-cash" className="text-xs">
            {t("pos.received")}
          </Label>
          <Input
            id="pos-cash"
            inputMode="numeric"
            className="h-11"
            disabled={locked}
            value={cash}
            onChange={(e) => setCash(e.target.value.replace(/\D/g, ""))}
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {CASH_STEPS.map((n) => (
              <Button
                key={n}
                type="button"
                size="sm"
                variant="outline"
                className="min-h-10 rounded-full px-3 tabular-nums"
                disabled={locked}
                onClick={() => setCash(String(Number(cash || 0) + n))}
              >
                +{n.toLocaleString("en-US")}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-10 rounded-full px-3"
              disabled={locked || !total}
              onClick={() => setCash(String(total))}
            >
              {t("pos.exact")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-10 rounded-full px-3"
              disabled={locked || !cash}
              onClick={() => setCash("")}
            >
              {t("pos.clear")}
            </Button>
          </div>
        </div>
      )}
      <div className="flex items-baseline justify-between border-t pt-3">
        <span>{t("pos.total")}</span>
        <b className="text-2xl tabular-nums">{formatMMK(total, lang)}</b>
      </div>
      {typeof change === "number" && (
        <p className="flex justify-between text-sm">
          <span>{t("pos.change")}</span>
          <b className="tabular-nums">{formatMMK(change, lang)}</b>
        </p>
      )}
      {change === "too_low" && <p className="text-sm text-destructive">{t("pos.too_low")}</p>}
      {uncertain && (
        <div className="space-y-2 rounded-md bg-gold-soft/60 p-2 text-sm">
          <p>{t("pos.locked")}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-10"
            disabled={busy}
            onClick={discardUnresolved}
          >
            {t("pos.discard_unresolved")}
          </Button>
        </div>
      )}
      {changed.length > 0 && (
        <p className="text-sm text-gold-foreground">{t("pos.price_changed")}</p>
      )}
      <div className="pos-finish">
        <Button
          className="h-12 w-full text-base"
          disabled={busy || !lines.length || change === "too_low"}
          onClick={finish}
        >
          {uncertain ? t("pos.retry") : changed.length ? t("pos.confirm_new") : t("pos.finish")}
        </Button>
      </div>
    </div>
  );
  const displayedProducts = needle ? matches : (products.data ?? []);
  const itemCount = lines.reduce((a, l) => a + l.quantity, 0);
  return (
    <div
      className={
        full
          ? "pos-full fixed inset-0 z-[70] overflow-y-auto bg-background p-3 md:p-5"
          : "space-y-5"
      }
      role={full ? "dialog" : undefined}
      aria-modal={full || undefined}
      aria-label={full ? t("pos.fullscreen") : undefined}
    >
      <div className="mb-3 flex justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10 rounded-full"
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          {full ? t("pos.exit_fullscreen") : t("pos.fullscreen")}
        </Button>
      </div>
      <div
        className={`grid grid-cols-1 gap-4 ${lines.length ? "pb-40" : "pb-24"} md:grid-cols-[minmax(0,1fr)_22rem] md:pb-0`}
      >
        <div className="min-w-0 space-y-3">
          <Input
            ref={searchRef}
            disabled={locked}
            className="h-12 rounded-xl text-base"
            placeholder={t("pos.search")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onEnter();
              }
            }}
          />
          {needle && matches.length >= 8 && (
            <p className="text-xs text-muted-foreground">{t("pos.search_limit")}</p>
          )}
          {displayedProducts.length > 0 && (
            <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">
              {displayedProducts.map((p) => (
                <li key={p.id}>
                  <button
                    disabled={locked || p.stock <= 0}
                    aria-label={t("pos.add_item", { name: p.name })}
                    onClick={() => add(p)}
                    className="pos-tap flex h-full min-h-11 w-full flex-col gap-1 rounded-xl border border-border/70 bg-card p-1.5 text-left transition hover:border-primary/50 disabled:opacity-50"
                  >
                    <MediaImg
                      path={p.images[0]}
                      alt=""
                      className="aspect-[4/3] w-full rounded-lg bg-card"
                    />
                    <span className="line-clamp-2 min-h-[2.25rem] text-xs font-medium leading-snug sm:text-sm">
                      {p.name}
                    </span>
                    <span className="mt-auto flex w-full flex-wrap items-center justify-between gap-1">
                      <span className="text-xs font-semibold tabular-nums sm:text-sm">
                        {formatMMK(effectivePrice(p), lang)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${p.stock > 0 ? "bg-primary-soft text-primary" : "bg-muted text-muted-foreground"}`}
                      >
                        {p.stock}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div
          id="pos-checkout"
          className="hidden h-fit rounded-2xl border border-border/70 bg-card p-4 md:sticky md:top-36 md:block"
        >
          {checkoutPanel}
        </div>
      </div>
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        {lines.length > 0 && (
          <div className="pos-checkout-bar fixed inset-x-0 z-40 border-t border-border bg-card p-3 md:hidden">
            <Button
              className="flex min-h-12 h-auto w-full flex-wrap justify-between rounded-xl px-4 py-3"
              onClick={() => setCartOpen(true)}
            >
              <span className="tabular-nums">
                {t("pos.items_n", { n: itemCount })} · {formatMMK(total, lang)}
              </span>
              <span>{t("pos.finish")}</span>
            </Button>
          </div>
        )}
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="pos-payment-sheet flex max-h-[85dvh] flex-col overflow-y-auto overscroll-contain rounded-t-2xl bg-card"
        >
          <SheetHeader className="mb-4 text-left">
            <SheetTitle>{t("pos.cart")}</SheetTitle>
          </SheetHeader>
          <div className="pos-sheet-body">{checkoutPanel}</div>
        </SheetContent>
      </Sheet>
      <PosDay shopId={shopId} />
    </div>
  );
}

function PosDay({ shopId }: { shopId: string }) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const today = yangonDay();
  const [d, setD] = useState(today);
  const q = useQuery({
    queryKey: d === today ? ["pos-day", shopId] : ["pos-day", shopId, d],
    queryFn: () => pos.day(shopId, d),
  });
  const [voiding, setVoiding] = useState<string | null>(null);
  const day = q.data?.data;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{d === today ? t("pos.today") : t("pos.history")}</h3>
        <Input
          type="date"
          className="h-10 w-auto"
          value={d}
          max={today}
          onChange={(e) => setD(e.target.value || today)}
        />
      </div>
      {day && (
        <div className="surface grid grid-cols-2 gap-3 p-4 sm:grid-cols-5">
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-muted-foreground">{t("pos.total")}</p>
            <p className="text-xl font-semibold tabular-nums">{formatMMK(day.revenue, lang)}</p>
            <p className="text-xs text-muted-foreground">
              {t("pos.sales_n", { n: day.count })}
              {day.voided ? ` · ${t("pos.voided_n", { n: day.voided })}` : ""}
            </p>
          </div>
          {PAY_METHODS.map((m) => (
            <div key={m}>
              <p className="text-xs text-muted-foreground">{t(`pay.${m}` as TKey)}</p>
              <p className="font-medium tabular-nums">{formatMMK(day.by_method[m] ?? 0, lang)}</p>
            </div>
          ))}
        </div>
      )}
      {day && !day.sales.length ? (
        <EmptyState text={t("pos.no_sales")} />
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {(day?.sales ?? []).map((s) => (
            <li key={s.id} className="flex items-center gap-2 p-3">
              <Link
                to="/receipt/$id"
                params={{ id: s.id }}
                className="min-w-0 flex-1 hover:text-primary"
              >
                <p
                  className={`font-medium ${s.status === "voided" ? "line-through opacity-60" : ""}`}
                >
                  #{s.sale_number} · {formatMMK(s.total, lang)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(`pay.${s.payment_method}` as TKey)} ·{" "}
                  {new Date(s.created_at).toLocaleTimeString(undefined, {
                    timeZone: "Asia/Yangon",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {s.status === "voided" ? ` · ${t("pos.voided")}` : ""}
                </p>
              </Link>
              {s.status === "completed" && (
                <Button size="sm" variant="ghost" onClick={() => setVoiding(s.id)}>
                  <Ban className="size-4" />
                  {t("pos.void")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <VoidDialog
        id={voiding}
        onClose={(ok) => {
          setVoiding(null);
          if (ok) {
            qc.invalidateQueries({ queryKey: ["pos-day", shopId] });
            qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
          }
        }}
      />
    </div>
  );
}

function VoidDialog({ id, onClose }: { id: string | null; onClose: (ok: boolean) => void }) {
  const { t } = useApp();
  const [reason, setReason] = useState("");
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason("");
    setBack(false);
  }, [id]);
  const go = async () => {
    setBusy(true);
    const { error } = await pos.void(id!, reason, back);
    setBusy(false);
    if (error && !/ALREADY_VOIDED/.test(error.message)) {
      toast.error(t("err.generic"));
      return;
    }
    toast.success(t("pos.void_ok"));
    onClose(true);
  };
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("pos.void")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("pos.void_reason")}</Label>
            <Textarea
              rows={2}
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={back}
              onCheckedChange={(v) => setBack(v === true)}
              className="mt-0.5"
            />
            {t("pos.void_back")}
          </label>
          <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
            {t("pos.void_note")}
          </p>
          <Button
            variant="destructive"
            className="h-11 w-full"
            disabled={busy || !back || !reason.trim()}
            onClick={go}
          >
            {t("pos.void")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function StockHistory({ productId }: { productId: string }) {
  const { t } = useApp();
  const q = useQuery({
    queryKey: ["stock-moves", productId],
    queryFn: () => pos.movements(productId),
  });
  if (!q.data || notInstalled(q.data.error) || !q.data.data.length) return null;
  const rows: Movement[] = q.data.data;
  const first = rows.find((r) => r.reason === "opening_balance");
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{t("stock.history")}</summary>
      {first && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("stock.since", { d: new Date(first.created_at).toLocaleDateString() })}
        </p>
      )}
      <ul className="mt-2 divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex justify-between gap-2 py-1.5">
            <span>
              {t(`stock.r.${r.reason}` as TKey)}
              <span className="block text-xs text-muted-foreground">
                {new Date(r.created_at).toLocaleString()}
              </span>
            </span>
            <span className="text-right tabular-nums">
              <b className={r.delta < 0 ? "text-destructive" : "text-primary"}>
                {r.delta > 0 ? `+${r.delta}` : r.delta}
              </b>
              <span className="block text-xs text-muted-foreground">= {r.stock_after}</span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
