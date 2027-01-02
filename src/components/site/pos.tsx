import { availablePage } from "@/lib/domain/pos-availability";
import { ListFilter } from "@/components/site/list-filter";
import { fullDate, fullDateTime, shortTime } from "@/lib/domain/dates";
import { DateChoice } from "@/components/ui/date-choice";
import { staffDay, staffCatalog, staffCheckout, type StaffScope } from "@/lib/staff-workspace";
import { ShopTender } from "./shop-parts";
import { amounts, validExtras } from "@/lib/domain/ticket";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  History,
  Minus,
  Plus,
  Printer,
  Trash2,
  Ban,
  Maximize2,
  Minimize2,
} from "lucide-react";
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
  canApplyScan,
  confirmedPosRejection,
  decodePosDraft,
  decodePosRecovery,
  encodePosDraft,
  escapeExitsFullscreen,
  inputAfterFailedScan,
  leaveDecision,
  posDraftKey,
  posRecoveryKey,
  stockShortfalls,
  type PendingPosSale,
  type PosSaleLine,
} from "@/lib/domain/pos-session";
import type { TKey } from "@/lib/i18n/dict";
import { MediaImg, EmptyState } from "@/components/site/bits";
import {itemFor,baseId} from "@/lib/domain/product-choices"
import {choices,quoteChoices} from "@/lib/product-choices"
import {SaleOptions} from "./product-choices"
import { BarcodeScanner, type ScanOutcome } from "@/components/site/barcode-scanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

function readPendingSale(accountId: string, shopId: string) {
  const raw = window.localStorage.getItem(posRecoveryKey(accountId, shopId));
  return raw === null ? null : decodePosRecovery(raw, accountId, shopId);
}

function withRecoveryLock<T>(storageKey: string, work: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(storageKey, work) : Promise.resolve().then(work);
}

/** Saved unpaid draft for this account and shop only; a damaged or foreign draft is ignored. */
function readDraft(accountId: string, shopId: string) {
  try {
    return decodePosDraft(
      window.localStorage.getItem(posDraftKey(accountId, shopId)),
      accountId,
      shopId,
    );
  } catch {
    return null;
  }
}

/** Current sale state, read by merchant navigation so a sale being saved is never silently dropped. */
export const posGuard = { state: "idle" as "idle" | "dirty" | "busy" | "uncertain" };
/**
 * Returns true when it is safe to leave Counter POS. An unpaid draft is kept for this account and
 * shop, so only a sale that is being saved or has an unknown result holds staff here.
 */
export function confirmLeavePos(t: (k: TKey) => string) {
  if (leaveDecision(posGuard.state) === "block") {
    toast.error(t("pos.leave_blocked"));
    return false;
  }
  return true;
}
export const CASH_STEPS = [500, 1000, 5000, 10000, 20000] as const;

/**
 * Counter POS page: title, on-demand sales history and full screen around the selling session.
 * History lives outside the session, so opening it can never clear or remount the current sale.
 */
export function PosSell({ shopId, staff }: { shopId: string; staff?: StaffScope }) {
  const { session, t } = useApp();
  const accountId = session?.user.id;
  const [full, setFull] = useState(false);
  const [history, setHistory] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        escapeExitsFullscreen(full, !!document.querySelector('[role="dialog"][data-state="open"]'))
      )
        setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);
  return (
    <div
      className={
        full ? "pos-full fixed inset-0 z-50 overflow-y-auto bg-background p-3 md:p-5" : undefined
      }
      role={full ? "dialog" : undefined}
      aria-modal={full || undefined}
      aria-label={full ? t("pos.fullscreen") : undefined}
    >
      <div className={`pos-heading mb-3 items-center gap-2 ${full ? "flex" : "hidden md:flex"}`}>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-lg font-semibold md:text-2xl">
            {t("pos.tab")}
          </h1>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10 shrink-0 rounded-full"
          onClick={() => setHistory(true)}
        >
          <History className="size-4" />
          <span className="md:hidden">{t("pos.history_short")}</span>
          <span className="hidden md:inline">{t("pos.history")}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={`min-h-10 shrink-0 rounded-full ${full ? "" : "hidden md:inline-flex"}`}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          {full ? t("pos.exit_fullscreen") : t("pos.fullscreen")}
        </Button>
      </div>
      <PosSellSession
        key={JSON.stringify([accountId, shopId])}
        {...{ accountId, shopId, full, staff }}
        openHistory={() => setHistory(true)}
      />
      <Dialog open={history} onOpenChange={setHistory}>
        <DialogContent className="max-h-[88dvh] max-w-xl overflow-y-auto bg-card p-4 text-foreground">
          <DialogHeader>
            <DialogTitle>{t(staff ? "staff.mySales" : "pos.history")}</DialogTitle>
          </DialogHeader>
          {history && <PosDay shopId={shopId} staff={staff} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const POS_SEARCH_LIMIT = 24;

function PosSellSession({
  staff,
  accountId,
  shopId,
  full,
  openHistory,
}: {
  full: boolean;
  openHistory: () => void;
  accountId: string | undefined;
  shopId: string;
  staff: StaffScope | undefined;
}) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const products = useQuery({
    queryKey: ["pos-products", shopId],
    queryFn: async () => {
      const { data, error } = staff
        ? await staffCatalog(staff)
        : await supabase
            .from("products")
            .select("id,name,sku,barcode,price,sale_price,stock,images,has_choices")
            .eq("shop_id", shopId)
            .order("name");
      if (error) throw error;
      return data;
    },
  });
  const day = useQuery({
    queryKey: ["pos-day", shopId],
    queryFn: () => (staff ? staffDay(staff, yangonDay()) : pos.day(shopId)),
  });
  const [availability,setAvailability]=useState("");
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<PosSaleLine[]>([]);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [cash, setCash] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState<string[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const [recovery, setRecovery] = useState<"loading" | "ready" | "unavailable">("loading");
  const [done, setDone] = useState<{ id: string; n: number; change: number | null } | null>(null);
  // The saved draft is read once before anything is written back, so a restore is never overwritten.
  const [hydrated, setHydrated] = useState(false);
  const linesRef = useRef<PosSaleLine[]>([]);
  const scanQueue = useRef<Promise<void>>(Promise.resolve());
  const scanSequence = useRef(0);
  const locked = busy || uncertain;
  // Live lock: set synchronously when checkout starts so async scan results can't slip in before a render.
  const lockRef = useRef<"busy" | "uncertain" | null>(null);
  const pending = useRef<PendingPosSale | null>(null);
  const mounted = useRef(true);
  const qRef = useRef("");
  const syncGuard = useCallback(() => {
    posGuard.state = lockRef.current ?? (linesRef.current.length ? "dirty" : "idle");
  }, []);
  const updateLines = useCallback(
    (next: PosSaleLine[]) => {
      linesRef.current = next;
      setLines(next);
      syncGuard();
    },
    [syncGuard],
  );
  const updateQuery = (next: string) => {
    qRef.current = next;
    setQ(next);
  };
  const blank = { modifier: "", amount: "", discount: "", rate: "" };
  const [adjust, setAdjust] = useState(blank);
  const showPending = useCallback(
    (record: PendingPosSale) => {
      pending.current = record;
      lockRef.current = "uncertain";
      const e = record.payload.extras;
      setAdjust({
        modifier: e?.modifier ?? "",
        amount: String(e?.amount || ""),
        discount: String(e?.discount ?? ""),
        rate: String(e?.rate ?? ""),
      });
      updateLines(record.lines);
      setMethod(record.payload.payment);
      setCash(record.payload.cash === null ? "" : String(record.payload.cash));
      setChanged([]);
      setUncertain(true);
    },
    [updateLines],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      posGuard.state = "idle";
    };
  }, []);
  useEffect(() => {
    if (!accountId) {
      setRecovery("unavailable");
      return;
    }
    try {
      const record = readPendingSale(accountId, shopId);
      // A sale whose result is unknown always wins over an ordinary draft.
      if (record) showPending(record);
      else {
        const draft = readDraft(accountId, shopId);
        if (draft) {
          updateLines(draft.lines);
          setMethod(draft.payment);
          setCash(draft.cash);
        }
      }
      setRecovery("ready");
      setHydrated(true);
    } catch {
      setRecovery("unavailable");
    }
  }, [accountId, shopId, showPending, updateLines]);
  // Keep the unpaid selection for this account and shop. Browser storage only: no sale, no stock change.
  useEffect(() => {
    if (!hydrated || !accountId || uncertain) return;
    try {
      const raw = encodePosDraft({ accountId, shopId, lines, payment: method, cash });
      const key = posDraftKey(accountId, shopId);
      if (raw === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, raw);
    } catch {
      // Storage full or blocked: the sale on screen still works, it just will not survive leaving.
    }
  }, [hydrated, accountId, shopId, lines, method, cash, uncertain]);
  // Only a sale being saved or with an unknown result holds staff here; an unpaid draft is restored later.
  useBlocker({
    shouldBlockFn: () => !confirmLeavePos(t),
    enableBeforeUnload: () => leaveDecision(posGuard.state) === "block",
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

  const base = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const extras = {
    base,
    modifier: adjust.modifier.trim(),
    amount: Number(adjust.amount),
    discount: adjust.discount ? Number(adjust.discount) : null,
    rate: adjust.rate ? Number(adjust.rate) : null,
  };
  const adjusted = lines.length > 0 && Object.values(adjust).some(Boolean);
  const { total, discount, tax } = amounts({ ...extras, amount: lines.length ? extras.amount : 0 });
  useEffect(() => {
    if (!lines.length) setAdjust({ modifier: "", amount: "", discount: "", rate: "" });
  }, [lines.length]);
  const received = method === "cash" && cash ? Number(cash) : null;
  const change = cashChange(method, total, received);
  const needle = q.trim().toLowerCase();
  // Debounced, shop-scoped server search across the whole catalog (name/SKU); cached per term.
  const [term, setTerm] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setTerm(needle), 250);
    return () => clearTimeout(id);
  }, [needle]);
  const search = useQuery({
    queryKey: ["pos-products", shopId, "search", accountId ?? "", term, availability, staff?.shop.membership],
    enabled: !!term || !!availability,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const like = `%${term.replace(/[%_,()*\\]/g, " ")}%`;
      if (availability) {
        return availablePage(async (offset, limit) => {
          if (staff) return (await staffCatalog(staff, { q: term, offset, limit })).data;
          let query = supabase.from("products")
            .select("id,name,sku,barcode,price,sale_price,stock,images,has_choices")
            .eq("shop_id", shopId);
          if (term) query = query.or(`name.ilike.${like},sku.ilike.${like},barcode.ilike.${like}`);
          query = availability === "stock" ? query.gt("stock", 0) : query.lte("stock", 0);
          const { data, error } = await query.order("name").order("id")
            .range(offset, offset + limit - 1).abortSignal(signal);
          if (error) throw error;
          return data;
        }, availability, signal, term ? POS_SEARCH_LIMIT + 1 : Infinity);
      }
      const { data, error } = staff
        ? await staffCatalog(staff, { q: term, limit: POS_SEARCH_LIMIT + 1 })
        : await supabase
            .from("products")
            .select("id,name,sku,barcode,price,sale_price,stock,images,has_choices")
            .eq("shop_id", shopId)
            .or(`name.ilike.${like},sku.ilike.${like},barcode.ilike.${like}`)
            .order("name")
            .order("id")
            .limit(POS_SEARCH_LIMIT + 1)
            .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const narrowed = !!needle || !!availability;
  const settled = narrowed && needle === term && !search.isFetching;
  const matches = useMemo(
    () => (narrowed && needle === term ? (search.data ?? []) : []),
    [narrowed, needle, term, search.data],
  );

  const [options,setOptions]=useState<{product:P,variant?:string}|null>(null)
  type P = { has_choices?:boolean;
    id: string;
    name: string;
    price: number;
    sale_price: number | null;
    stock: number;
    images: string[];
  };
  /** Adds one unit; returns the reason when nothing was added. */
  const add = (p: P, clearSearch = true): string | null => {
    if (lockRef.current) return t("pos.leave_blocked");
    if(p.has_choices){setCamera(false);setOptions({product:p});return null}
    if (effectivePrice(p) <= 0) {
      const message = `${t("pos.zero_price")}: ${p.name}`;
      toast.error(message);
      return message;
    }
    const prev = linesRef.current;
    const cur = prev.find((l) => l.productId === p.id)?.quantity ?? 0;
    if (cur + 1 > p.stock) {
      const message = `${t("pos.no_stock")}: ${p.name}`;
      toast.error(message);
      return message;
    }
    const next = cur
      ? prev.map((l) => (l.productId === p.id ? { ...l, quantity: l.quantity + 1 } : l))
      : [
          ...prev,
          {
            productId: p.id,
            name: p.name,
            unitPrice: effectivePrice(p),
            quantity: 1,
            stock: p.stock,
          },
        ];
    updateLines(next);
    if (clearSearch) {
      updateQuery("");
      focusSearch();
    }
    return null;
  };
  // Scans are queued so rapid scanner input is processed one at a time against the latest sale lines.
  // Typed/USB codes and camera reads share this one lookup, so every safety rule applies to both.
  const scan = (code: string, fromCamera: boolean): Promise<ScanOutcome> => {
    const blocked: ScanOutcome = { ok: false, message: t("pos.leave_blocked") };
    if (!code || lockRef.current) return Promise.resolve(blocked);
    const sequence = fromCamera ? null : ++scanSequence.current;
    if (!fromCamera) updateQuery("");
    const scanShop = shopId;
    const fail = (message: string): ScanOutcome => {
      if (!mounted.current || lockRef.current) return blocked;
      // The camera dialog shows its own result, so only typed/USB scans raise a toast.
      if (!fromCamera) toast.error(message);
      if (sequence !== null && sequence === scanSequence.current)
        updateQuery(inputAfterFailedScan(qRef.current, code));
      return { ok: false, message };
    };
    const added = (p: P): ScanOutcome => {
      const problem = add(p, false);
      return problem
        ? { ok: false, message: problem }
        : { ok: true, message:p.has_choices?t("choice.select"): t("scan.added", { name: p.name }) };
    };
    const run = scanQueue.current
      .then(async (): Promise<ScanOutcome> => {
        // Authoritative exact barcode lookup across the whole shop catalog (barcodes stay strings).
        const { data, error } = staff
          ? await staffCatalog(staff, { barcode: code, limit: 2 })
          : await supabase
              .from("products")
              .select("id,name,price,sale_price,stock,images,has_choices")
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
          return blocked;
        }
        if (error) return fail(t("pos.lookup_failed"));
        if (data.length > 1) return fail(t("pos.ambiguous"));
        if (data.length === 1) return added(data[0]!);
        // Exact SKU (case-insensitive) across the whole shop catalog, independent of search results.
        const bySku = staff
          ? await staffCatalog(staff, { sku: code, limit: 2 })
          : await supabase
              .from("products")
              .select("id,name,price,sale_price,stock,images,has_choices")
              .eq("shop_id", scanShop)
              .ilike("sku", code.replace(/[\\%_]/g, "\\$&"))
              .order("id")
              .limit(2);
        const again = {
          ...live,
          lock: lockRef.current ?? posGuard.state,
          mounted: mounted.current,
        };
        if (!canApplyScan(again)) {
          if (mounted.current) toast.error(t("pos.leave_blocked"));
          return blocked;
        }
        if (bySku.error) return fail(t("pos.lookup_failed"));
        if (bySku.data.length > 1) return fail(t("pos.ambiguous"));
        if (bySku.data.length === 1) return added(bySku.data[0]!);
        const hit=await choices<{product:string,variant:string}|null>("scan",staff?staff.shop.membership:scanShop,
          {code,...(staff?{membership:staff.shop.membership,slug:staff.shop.slug}:{})})
        if(!hit)return fail(t("pos.not_found"))
        const found=staff? await staffCatalog(staff,{ids:[hit.product]}):await supabase.from("products")
         .select("id,name,price,sale_price,stock,images,has_choices").eq("shop_id",scanShop).eq("id",hit.product)
        if(!canApplyScan({...again,mounted:mounted.current,lock:lockRef.current??posGuard.state}))return blocked
        const product=found.data?.find(x=>x.id===hit.product)
        if(!product)return fail(t("pos.not_found"))
        setCamera(false);setOptions({product,variant:hit.variant})
        return {ok:true,message:t("choice.select")}
      })
      .catch(() => fail(t("pos.lookup_failed")));
    scanQueue.current = run.then(() => undefined);
    return run;
  };
  const onEnter = () => {
    const code = qRef.current.trim();
    if (code && !lockRef.current) void scan(code, false);
  };
  const [camera, setCamera] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        document.getElementById("pos-pay")?.focus();
      } else if ((e.key === "F8" || e.key === "F9") && !lockRef.current) {
        e.preventDefault();
        setMethod(e.key === "F8" ? "cash" : "kbzpay");
        if (e.key === "F9") setCash("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (notInstalled(day.data?.error ?? null)) return <EmptyState text={t("pos.setup")} />;
  const setQty = (id: string, n: number) => {
    if (lockRef.current) return;
    const line = linesRef.current.find((l) => l.productId === id);
    if (!line) return;
    // Never above the shelf count; a line that falls to zero is removed.
    const quantity = Math.min(n, line.stock);
    updateLines(
      quantity <= 0
        ? linesRef.current.filter((l) => l.productId !== id)
        : linesRef.current.map((l) => (l.productId === id ? { ...l, quantity } : l)),
    );
  };
  /** The one deliberate way to drop an unpaid draft; never offered while a sale is being saved. */
  const discard = () => {
    if (lockRef.current || !linesRef.current.length) return;
    if (!window.confirm(t("pos.discard_draft_confirm"))) return;
    updateLines([]);
    setCash("");
    setChanged([]);
    setCartOpen(false);
  };

  const finish = async () => {
    if (
      !accountId ||
      recovery !== "ready" ||
      lockRef.current === "busy" ||
      (change === "too_low" && !pending.current) ||
      !linesRef.current.length
    )
      return;
    const isRetry = pending.current !== null;
    const storageKey = posRecoveryKey(accountId, shopId);
    lockRef.current = "busy";
    syncGuard();
    setBusy(true);
    const release = async (record: PendingPosSale) => {
      // Another tab may already have resolved this sale and saved a different one.
      try {
        await withRecoveryLock(storageKey, () => {
          if (readPendingSale(accountId, shopId)?.payload.key === record.payload.key)
            window.localStorage.removeItem(storageKey);
        });
      } catch {
        if (mounted.current) setRecovery("unavailable");
      }
      lockRef.current = null;
      pending.current = null;
      if (mounted.current) setUncertain(false);
    };
    try {
      const draft = linesRef.current;
      if (!isRetry) {
        // Recheck even after price confirmation in case the catalog changed again.
        const { data: rawProducts, error } = staff
          ? await staffCatalog(staff, { ids: draft.map((l) => baseId(l.productId)) })
          : await supabase
              .from("products")
              .select("id,price,sale_price,stock,has_choices")
              .in(
                "id",
                draft.map((l) => baseId(l.productId)),
              );
        if (!mounted.current) return;
        if (error) {
          toast.error(t("pos.lookup_failed"));
          return;
        }
        const fresh=await quoteChoices<Pick<P,"id"|"price"|"sale_price"|"stock"|"has_choices">>(draft,rawProducts??[])
        if(!mounted.current)return
        const cur = Object.fromEntries((fresh ?? []).map((p) => [p.id, effectivePrice(p)]));
        const stockNow = Object.fromEntries((fresh ?? []).map((p) => [p.id, p.stock]));
        const diff = changedPrices(draft, cur);
        const short = stockShortfalls(draft, stockNow);
        if (diff.length || short.length) {
          // A restored draft can be hours old: show today's price and shelf count, then let staff decide.
          updateLines(
            draft.map((l) => ({
              ...l,
              unitPrice: cur[l.productId] ?? l.unitPrice,
              stock: stockNow[l.productId] ?? 0,
            })),
          );
          setChanged(diff.map((d) => d.productId));
          if (short.length) {
            qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
            toast.error(`${t("pos.no_stock")}: ${short.map((l) => l.name).join(", ")}`);
          } else toast.warning(t("pos.price_changed"));
          return;
        }
      }

      // Pin the checked account's bearer token to this RPC, including when the SDK awaits auth.
      const { data: auth } = await supabase.auth.getSession();
      if (!mounted.current) return;
      if (auth.session?.user.id !== accountId || !auth.session.access_token) {
        toast.error(t(pending.current ? "pos.retrying" : "err.generic"));
        if (pending.current) lockRef.current = "uncertain";
        return;
      }

      let record = pending.current;
      if (!record) {
        if (
          !validExtras(extras) ||
          !Number.isSafeInteger(total) ||
          total <= 0 ||
          (received !== null && !Number.isSafeInteger(received))
        ) {
          toast.error(t("err.generic"));
          return;
        }
        const proposed: PendingPosSale = {
          accountId,
          payload: {
            shopId,
            items: draft.map((l) => ({ ...itemFor(l.productId),quantity:l.quantity,...(l.productId.includes("~")?{expected_unit_price:l.unitPrice}:{}) })),
            payment: method,
            cash: received,
            expectedTotal: total,
            ...(adjusted ? { extras } : {}),
            key: crypto.randomUUID(),
          },
          lines: draft,
        };
        try {
          record = await withRecoveryLock(storageKey, () => {
            const existing = readPendingSale(accountId, shopId);
            if (existing) return existing;
            window.localStorage.setItem(storageKey, JSON.stringify(proposed));
            return proposed;
          });
        } catch {
          if (!mounted.current) return;
          setRecovery("unavailable");
          toast.error(t("pos.recovery_unavailable"));
          return;
        }
        if (!mounted.current) return;
        if (record !== proposed) {
          // Recover the other tab's sale only after the user has seen its frozen details.
          showPending(record);
          toast.warning(t("pos.locked"));
          return;
        }
        pending.current = record;
      }

      const { data, error, status } = staff
        ? await staffCheckout(staff, record, auth.session.access_token)
        : await pos.checkout(record.payload, auth.session.access_token);
      if (error) {
        const code = confirmedPosRejection(error, status, isRetry);
        if (!code) {
          if (mounted.current) {
            showPending(record);
            toast.error(
              t(error.message === "IDEMPOTENCY_MISMATCH" ? "pos.mismatch" : "pos.retrying"),
            );
          }
          return;
        }
        await release(record);
        if (!mounted.current) return;
        const pid = error.message.split(":")[1];
        if (code === "ZERO_PRICE") {
          toast.error(
            `${t("pos.zero_price")}: ${draft.find((l) => l.productId === pid)?.name ?? ""}`,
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
            `${t("pos.no_stock")}: ${draft.find((l) => l.productId === pid)?.name ?? ""}`,
          );
          return;
        }
        if (code === "CASH_TOO_LOW") {
          toast.error(t("pos.too_low"));
          return;
        }
        toast.error(t("err.generic"));
        return;
      }
      if (
        !data ||
        typeof data.sale_id !== "string" ||
        !data.sale_id ||
        !Number.isSafeInteger(data.sale_number) ||
        data.sale_number < 1 ||
        data.total !== record.payload.expectedTotal ||
        (data.change_due !== null && !Number.isSafeInteger(data.change_due))
      ) {
        throw new Error("Invalid POS checkout result");
      }
      await release(record);
      if (!mounted.current) return;
      setAdjust(blank);
      setDone({ id: data.sale_id, n: data.sale_number, change: data.change_due });
      updateLines([]);
      setCash("");
      setChanged([]);
      for (const key of ["ledger", "rep-pos"])
        void qc.invalidateQueries({ queryKey: [key, shopId] });
      qc.invalidateQueries({ queryKey: ["pos-day", shopId] });
      qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
      qc.invalidateQueries({ queryKey: ["my-products", shopId] });
    } catch {
      if (!mounted.current) return;
      if (pending.current) {
        showPending(pending.current);
        toast.error(t("pos.retrying"));
      } else {
        toast.error(t("pos.lookup_failed"));
      }
    } finally {
      if (mounted.current) {
        if (lockRef.current === "busy") lockRef.current = null;
        setBusy(false);
        syncGuard();
      }
    }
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
          {staff ? (
            <Button variant="outline" onClick={openHistory}>
              {t("pos.history")}
            </Button>
          ) : (
            <Button asChild variant="outline" className="h-11">
              <Link to="/receipt/$id" params={{ id: done.id }}>
                <Printer className="size-4" />
                {t("pos.receipt")}
              </Link>
            </Button>
          )}{" "}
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

  const thumbs = new Map((products.data ?? []).map((p) => [p.id, p.images[0]]));
  const itemCount = lines.reduce((a, l) => a + l.quantity, 0);
  const cartList = <SaleLines {...{ lines, thumbs, changed, locked, setQty }} />;
  // One panel for the desktop card and the phone sheet, so checkout logic cannot diverge.
  const checkoutPanel = (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex min-h-10 shrink-0 items-center justify-between gap-2">
        <p className="text-sm font-semibold">{t("pos.cart")}</p>
        {lines.length > 0 && !locked && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-10 rounded-full text-destructive hover:text-destructive"
            onClick={discard}
          >
            <Trash2 className="size-4" />
            {t("pos.discard")}
          </Button>
        )}
      </div>
      <div className="pos-sale-list min-h-28 flex-1 overflow-y-auto overscroll-contain md:-mr-2 md:pr-2">
        {cartList}
        {lines.length > 0 && !locked && (
          <p className="pb-1 pt-2 text-xs text-muted-foreground">{t("pos.draft_note")}</p>
        )}
      </div>
      <div className="shrink-0 space-y-3">
        {(!staff || staff.shop.tools.includes("adjust")) && lines.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-primary">
              {lang === "my" ? "ထပ်ဆောင်း၊ လျှော့ဈေးနှင့် အခွန်" : "Modifier, discount and tax"}
            </summary>
            <div className="grid grid-cols-2 gap-2">
              {(["modifier", "amount", "discount", "rate"] as const).map((k, i) => (
                <label className="text-xs" key={k}>
                  {
                    (lang === "my"
                      ? ["ထပ်ဆောင်းအမည်", "တန်ဖိုး (ကျပ်)", "လျှော့ဈေး %", "အခွန် %"]
                      : ["Modifier", "Amount (MMK)", "Discount %", "Tax %"])[i]
                  }
                  <input
                    className="block w-full rounded-md border bg-card p-2"
                    type={i ? "number" : "text"}
                    min={0}
                    step={i > 1 ? "0.01" : "1"}
                    disabled={locked}
                    value={adjust[k]}
                    onChange={(e) => setAdjust({ ...adjust, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          </details>
        )}
        {adjusted && (
          <div className="text-xs">
            {validExtras(extras)
              ? [adjust.modifier + " +" + extras.amount, "−" + discount, "+" + tax].join(" · ")
              : t("err.generic")}
          </div>
        )}
        <SalePayment {...{ total, method, setMethod, setCash, locked, cash, change }} />
        {uncertain && (
          <p role="status" className="notice bg-gold-soft text-sm text-gold-foreground">
            {t("pos.locked")}
          </p>
        )}
        {recovery === "unavailable" && (
          <p role="alert" className="text-sm text-destructive">
            {t("pos.recovery_unavailable")}
          </p>
        )}
        {changed.length > 0 && (
          <p className="text-sm text-gold-foreground">{t("pos.price_changed")}</p>
        )}
        <div className="pos-finish">
          <Button
            className="h-12 w-full text-base"
            disabled={recovery !== "ready" || busy || !lines.length || change === "too_low"}
            onClick={finish}
          >
            {uncertain ? t("pos.retry") : changed.length ? t("pos.confirm_new") : t("pos.finish")}
          </Button>
        </div>
      </div>
    </div>
  );
  const displayedProducts = needle ? matches.slice(0, POS_SEARCH_LIMIT) : availability ? matches : (products.data ?? []);
  return (
    <SaleScreen
      {...{ cartOpen, setCartOpen, itemCount, total, uncertain, checkoutPanel }}
      controls={
        <>
          {" "}
          <div
            className={`sticky-controls grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] ${full ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto_auto]"}`}
          >
            <div className="flex min-w-0 items-center"><Input
              ref={searchRef}
              aria-label={t("pos.search")}
              disabled={locked}
              className="h-12 rounded-xl text-base"
              placeholder={t("pos.search")}
              value={q}
              onChange={(e) => updateQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onEnter();
                }
              }}
            /><ListFilter disabled={locked} value={availability} options={[["stock",t("filter.in_stock")],["out",t("inv.out")]]} apply={setAvailability}/></div>
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              className="h-12 shrink-0 rounded-xl"
              aria-label={t("scan.button")}
              onClick={() => setCamera(true)}
            >
              <Camera className="size-5" />
              <span className={full ? "hidden sm:inline" : "pos-camera-label hidden md:inline"}>
                {t("scan.button")}
              </span>
            </Button>
            {!full && (
              <Button
                variant="outline"
                size="icon"
                className="size-12 rounded-xl md:hidden"
                aria-label={t("pos.history")}
                onClick={openHistory}
              >
                <History className="size-5" />
              </Button>
            )}
          </div>
          <Dialog open={!!options} onOpenChange={open=>{if(!open)setOptions(null)}}><DialogContent className="max-h-[85dvh] overflow-y-auto bg-card text-foreground">
           <DialogHeader><DialogTitle>{options?.product.name}</DialogTitle></DialogHeader>
           {options&&<SaleOptions key={options.product.id} p={options.product} initial={options.variant} add={product=>{if(!add(product))setOptions(null)}}/>}
           </DialogContent></Dialog>
          <BarcodeScanner
            open={camera}
            onClose={() => setCamera(false)}
            onRead={(code) => scan(code, true)}
          />
          {narrowed && !settled && (
            <p className="text-xs text-muted-foreground" role="status">
              {t("pos.searching")}
            </p>
          )}
          {settled && search.isError && (
            <p className="text-sm text-destructive" role="alert">
              {t("pos.search_failed")}{" "}
              <button type="button" className="underline" onClick={() => search.refetch()}>
                {t("pos.search_retry")}
              </button>
            </p>
          )}
          {settled && !search.isError && displayedProducts.length > 0 && (!needle || matches.length <= POS_SEARCH_LIMIT) && <p role="status" className="text-sm text-muted-foreground">{t("feed.products_n",{n:displayedProducts.length})}</p>}
          {settled && !search.isError && displayedProducts.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("pos.no_results")}</p>
          )}
          {needle && matches.length > POS_SEARCH_LIMIT && (
            <p className="text-xs text-muted-foreground">{t("pos.search_limit")}</p>
          )}
        </>
      }
      products={displayedProducts}
      locked={locked}
      quantity={(id) => lines.find((l) => l.productId === id)?.quantity ?? 0}
      add={add}
    />
  );
}
type CartEntry = {
  productId: string;
  name: string;
  quantity: number;
  stock: number;
  unitPrice: number;
};
export function SaleLines({
  lines,
  thumbs,
  changed = [],
  locked,
  setQty,
}: {
  lines: CartEntry[];
  thumbs?: ReadonlyMap<string, string | undefined | null>;
  changed?: string[];
  locked: boolean;
  setQty: (id: string, n: number) => void;
}) {
  const { lang, t } = useApp();
  const cartList = !lines.length ? (
    <p className="py-6 text-center text-sm text-muted-foreground">{t("pos.empty")}</p>
  ) : (
    <ul className="pos-cart divide-y divide-border/70">
      {lines.map((l) => {
        const short = l.quantity > l.stock;
        return (
          <li
            key={l.productId}
            className={`py-2.5 ${changed.includes(l.productId) ? "rounded bg-gold-soft/60 px-2" : ""}`}
          >
            <div className="flex items-start gap-2.5">
              <MediaImg
                path={thumbs?.get(l.productId)}
                alt=""
                className="size-11 shrink-0 rounded-lg bg-muted"
              />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-medium leading-snug">{l.name}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatMMK(l.unitPrice, lang)}
                </span>
                {short && (
                  <span className="block text-xs font-medium text-destructive tabular-nums">
                    {t("pos.no_stock")} · {t("pos.stock_n", { n: l.stock })}
                  </span>
                )}
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="size-10 shrink-0 rounded-xl text-muted-foreground"
                disabled={locked}
                onClick={() => setQty(l.productId, 0)}
                aria-label={t("pos.remove")}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center rounded-xl border border-border">
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-11 rounded-xl"
                  disabled={locked}
                  onClick={() => setQty(l.productId, l.quantity - 1)}
                  aria-label={t("pos.decrease")}
                >
                  <Minus className="size-4" />
                </Button>
                <span className="min-w-9 text-center text-base font-semibold tabular-nums">
                  {l.quantity}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-11 rounded-xl"
                  onClick={() => setQty(l.productId, l.quantity + 1)}
                  disabled={locked || l.quantity >= l.stock}
                  aria-label={t("pos.increase")}
                >
                  <Plus className="size-4" />
                </Button>
              </span>
              <b className="text-sm tabular-nums">{formatMMK(l.unitPrice * l.quantity, lang)}</b>
            </div>
          </li>
        );
      })}
    </ul>
  );
  return cartList;
}
export function SalePayment({
  total,
  method,
  setMethod,
  setCash,
  locked,
  cash,
  change,
}: {
  total: number;
  method: PayMethod;
  setMethod: (m: PayMethod) => void;
  setCash: (s: string) => void;
  locked: boolean;
  cash: string;
  change: ReturnType<typeof cashChange>;
}) {
  const { lang, t } = useApp();
  return (
    <>
      {" "}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 border-y border-border/70 py-2.5">
        <span className="font-semibold">{t("pos.total")}</span>
        <b className="text-2xl tabular-nums text-price">{formatMMK(total, lang)}</b>
      </div>
      <ShopTender method={method} setMethod={setMethod} setCash={setCash} locked={locked} />
      {method === "cash" && (
        <div className="space-y-2">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-center gap-2">
            <Label htmlFor="pos-cash" className="text-sm">
              {t("pos.received")}
            </Label>
            <Input placeholder={t("ph.price")} 
              id="pos-cash"
              inputMode="numeric"
              className="h-11 text-right tabular-nums"
              disabled={locked}
              value={cash}
              onChange={(e) => setCash(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CASH_STEPS.map((n) => (
              <Button
                key={n}
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9 rounded-full px-2.5 tabular-nums"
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
              className="min-h-9 rounded-full px-2.5"
              disabled={locked || !total}
              onClick={() => setCash(String(total))}
            >
              {t("pos.exact")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-9 rounded-full px-2.5"
              disabled={locked || !cash}
              onClick={() => setCash("")}
            >
              {t("pos.clear")}
            </Button>
          </div>
        </div>
      )}
      {typeof change === "number" && (
        <p className="flex items-center justify-between gap-2 rounded-xl bg-primary-soft px-3 py-2 text-sm">
          <span>{t("pos.change")}</span>
          <b className="text-base tabular-nums text-price">{formatMMK(change, lang)}</b>
        </p>
      )}
      {change === "too_low" && <p className="text-sm text-destructive">{t("pos.too_low")}</p>}
    </>
  );
}
export function SaleScreen<
  P extends {
    id: string;
    name: string;
    price: number;
    sale_price: number | null;
    stock: number;
    images?: string[];
    sku?: string | null;
  },
>({
  cartOpen,
  setCartOpen,
  itemCount,
  total,
  uncertain,
  checkoutPanel,
  controls,
  products,
  locked,
  quantity,
  add,
}: {
  cartOpen: boolean;
  setCartOpen: (v: boolean) => void;
  itemCount: number;
  total: number;
  uncertain: boolean;
  checkoutPanel: React.ReactNode;
  controls: React.ReactNode;
  products: P[];
  locked: boolean;
  quantity: (id: string) => number;
  add: (p: P) => void;
}) {
  const { lang, t } = useApp();
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(15rem,42%)] lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          {controls}
          {products.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((p) => {
                const inSale = quantity(p.id);
                return (
                  <li key={p.id}>
                    <button
                      disabled={locked || p.stock <= 0}
                      aria-label={t("pos.add_item", { name: p.name })}
                      onClick={() => add(p)}
                      className={`pos-tap relative flex h-full min-h-11 w-full flex-col gap-1 rounded-xl border bg-card p-2 text-left transition hover:border-primary/50 disabled:opacity-50 ${inSale ? "border-primary/60" : "border-border/70"}`}
                    >
                      <MediaImg
                        path={p.images?.[0]}
                        alt=""
                        className="aspect-[4/3] w-full rounded-lg bg-muted"
                      />
                      {inSale > 0 && (
                        <span className="absolute right-3 top-3 grid min-w-6 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold tabular-nums text-primary-foreground">
                          {inSale}
                        </span>
                      )}
                      <span className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug">
                        {p.name}
                      </span>
                      {p.sku && (
                        <span className="w-full truncate text-xs tabular-nums text-muted-foreground">
                          {p.sku}
                        </span>
                      )}
                      <span className="text-sm font-semibold tabular-nums text-price">
                        {formatMMK(effectivePrice(p), lang)}
                      </span>
                      <span className="mt-auto flex w-full items-center justify-between gap-1">
                        <span
                          className={`text-xs tabular-nums ${p.stock > 0 ? "text-muted-foreground" : "text-destructive"}`}
                        >
                          {t("pos.stock_n", { n: p.stock })}
                        </span>
                        <span
                          aria-hidden
                          className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"
                        >
                          <Plus className="size-4" />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div
          id="pos-checkout"
          className="pos-sale-panel hidden h-fit flex-col overflow-y-auto rounded-2xl border border-border/70 bg-card p-4 md:sticky md:flex"
        >
          <h2 className="mb-1 shrink-0 font-display text-lg font-semibold">
            {t("pos.current_sale")}
          </h2>
          {checkoutPanel}
        </div>
      </div>
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        {itemCount > 0 && (
          <div className="pos-checkout-bar fixed inset-x-0 z-40 border-t border-border bg-card p-3 md:hidden">
            <Button
              className="flex h-auto min-h-12 w-full flex-wrap justify-between gap-x-3 rounded-xl px-4 py-2.5"
              onClick={() => setCartOpen(true)}
            >
              <span className="tabular-nums">{t("pos.items_n", { n: itemCount })}</span>
              <span className="tabular-nums">
                {t(uncertain ? "pos.retry" : "pos.view_sale")} · {formatMMK(total, lang)}
              </span>
            </Button>
          </div>
        )}
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="pos-payment-sheet flex max-h-[88dvh] flex-col overflow-y-auto overscroll-contain rounded-t-2xl bg-card"
        >
          <SheetHeader className="mb-1 text-left">
            <SheetTitle>{t("pos.current_sale")}</SheetTitle>
          </SheetHeader>
          <div className="pos-sheet-body flex min-h-0 flex-1 flex-col">{checkoutPanel}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function PosDay({ shopId, staff }: { shopId: string; staff?: StaffScope | undefined }) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const today = yangonDay();
  const [d, setD] = useState(today);
  const q = useQuery({
    queryKey: d === today ? ["pos-day", shopId] : ["pos-day", shopId, d],
    queryFn: () => (staff ? staffDay(staff, d) : pos.day(shopId, d)),
  });
  const [voiding, setVoiding] = useState<string | null>(null);
  const day = q.data?.data;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="pos-day" className="font-semibold">
          {d === today ? t("pos.today") : t("rep.date")}
        </label>
        <DateChoice label={t("rep.date")}
          id="pos-day"
          className="h-11 w-auto max-w-full bg-background"
          value={d}
          max={today}
          onValueChange={(e) => setD(e || today)}
        />
      </div>
      {q.isPending ? (
        <p>{t("common.loading")}</p>
      ) : q.isError || q.data?.error || !day ? (
        <p role="alert">{t("err.generic")}</p>
      ) : null}
      {day && (
        <div className="surface space-y-2 p-3">
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-muted-foreground">{t("rep.total")}</p>
            <p className="text-xl font-semibold tabular-nums">{formatMMK(day.revenue, lang)}</p>
            <p className="text-xs text-muted-foreground">
              {t("pos.sales_n", { n: day.count })}
              {day.voided ? ` · ${t("pos.voided_n", { n: day.voided })}` : ""}
            </p>
          </div>
          {day.count > 0 && (
            <details>
              <summary className="cursor-pointer py-2 font-semibold">{t("rep.by_method")}</summary>
              <div className="grid grid-cols-2 gap-2">
                {PAY_METHODS.map((m) => (
                  <div key={m}>
                    <p className="text-xs text-muted-foreground">{t(`pay.${m}` as TKey)}</p>
                    <p className="font-medium tabular-nums">
                      {formatMMK(day.by_method[m] ?? 0, lang)}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      {day && !day.sales.length ? (
        <p className="text-sm text-muted-foreground">{t("pos.no_sales")}</p>
      ) : (
        <ul className="surface divide-y shadow-marketplace">
          {(day?.sales ?? []).map((s) => {
            const info = (
              <>
                {" "}
                <p
                  className={`font-medium ${s.status === "voided" ? "line-through opacity-60" : ""}`}
                >
                  #{s.sale_number} · {formatMMK(s.total, lang)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(`pay.${s.payment_method}` as TKey)} ·{" "}
                  {shortTime(s.created_at, lang)}
                  {s.status === "voided" ? ` · ${t("pos.voided")}` : ""}
                </p>
              </>
            );
            return (
              <li key={s.id} className="flex items-center gap-2 p-3">
                {staff ? (
                  <div className="min-w-0 flex-1">{info}</div>
                ) : (
                  <Link
                    to="/receipt/$id"
                    params={{ id: s.id }}
                    className="min-w-0 flex-1 hover:text-primary"
                  >
                    {info}
                  </Link>
                )}
                {!staff && s.status === "completed" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="min-h-11 text-destructive"
                    onClick={() => setVoiding(s.id)}
                  >
                    <Ban className="size-4" />
                    {t("pos.void")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <VoidDialog
        id={voiding}
        onClose={(ok) => {
          setVoiding(null);
          if (ok) {
            qc.invalidateQueries({ queryKey: ["pos-day", shopId] });
            qc.invalidateQueries({ queryKey: ["pos-products", shopId] });
            qc.invalidateQueries({ queryKey: ["my-products", shopId] });
          }
        }}
      />
    </div>
  );
}

function VoidDialog({ id, onClose }: { id: string | null; onClose: (ok: boolean) => void }) {
  const { t, lang } = useApp();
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
            <Textarea placeholder={t("ph.stock_note")} 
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
          <p className="notice bg-muted text-xs text-muted-foreground">{t("pos.void_note")}</p>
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
  const { t, lang } = useApp();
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
          {t("stock.since", { d: fullDate(first.created_at, lang) })}
        </p>
      )}
      <ul className="mt-2 divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex justify-between gap-2 py-1.5">
            <span>
              {t(`stock.r.${r.reason}` as TKey)}
              <span className="block text-xs text-muted-foreground">
                {fullDateTime(r.created_at, lang)}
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
