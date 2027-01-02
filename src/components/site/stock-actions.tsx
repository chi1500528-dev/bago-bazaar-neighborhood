import { staffWrite, type StaffScope } from "@/lib/staff-workspace";
import { useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { PackagePlus, ClipboardCheck, MoreHorizontal, Pencil } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { formatMMK } from "@/lib/domain/rules";
import {
  ADJUST_REASONS,
  validateAdjust,
  validateReceive,
  parseUnitCost,
  type AdjustReason,
} from "@/lib/domain/stock";
import { stock, newStockKey } from "@/lib/stock";
import type { TKey } from "@/lib/i18n/dict";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type P = { has_variants?:boolean; id: string; name: string; stock: number };
const digits = (s: string) => s.replace(/\D/g, "");
function errText(t: (k: TKey) => string, m: string) {
  const code = [
    "FORBIDDEN",
    "INVALID_QUANTITY",
    "INVALID_COST",
    "REASON_REQUIRED",
    "NOTE_REQUIRED",
    "NO_CHANGE",
  ].find((c) => m.includes(c));
  return code ? t(`stk.e.${code}` as TKey) : t("err.generic");
}

/** Current stock (read-only), current cost, and the only two ways to change stock. */
export function StockActions({
  product,
  shopId,
  onChanged,
  compact = false,
  staff,
  onEdit,
}: {
  product: P;
  shopId: string;
  onChanged?: () => void;
  compact?: boolean;
  staff?: StaffScope | undefined;
  onEdit?: (() => void) | undefined;
}) {
  const { t, lang, session } = useApp();
  const accountId = session?.user.id;
  const receiptScope =
    accountId && `bm.stock-receive.v1:${JSON.stringify([accountId, shopId, product.id])}`;
  const [mode, setMode] = useState<"receive" | "adjust" | "cost" | null>(null);
  const cost = useQuery({
    enabled: !staff,
    queryKey: ["product-cost", product.id],
    queryFn: () => stock.cost(product.id),
  });
  const c = cost.data?.data;
  if (product.has_variants || (staff && !staff.shop.tools.includes("stock")))
    return onEdit ? (
      <Button variant="outline" onClick={onEdit}>
        <Pencil />
        {t("common.edit")}
      </Button>
    ) : null;
  return (
    <div className={compact ? "w-full space-y-2" : "space-y-4 border-y py-4"}>
      {!staff && (
        <div className={compact ? "hidden" : "flex flex-wrap items-baseline justify-between gap-2"}>
          <p className="text-sm">
            {t("merchant.stock")}: <b className="tabular-nums">{product.stock}</b>
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
            {t("stk.cost_now")}: {c == null ? t("stk.cost_unknown") : formatMMK(c, lang)}
          </p>
        </div>
      )}
      {compact ? (
        <div className="flex items-center justify-end gap-1">
          {onEdit && (
            <>
              {" "}
              <Button className="hidden xl:flex min-h-11 px-2" variant="outline" onClick={onEdit}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
          )}
          {!staff && (
            <>
              {" "}
              <Button
                className="hidden xl:flex min-h-11 px-2"
                variant="outline"
                onClick={() => setMode("receive")}
              >
                <PackagePlus />
                {t("stk.receive")}
              </Button>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="size-11"
                size="icon"
                aria-label={t("inv.actions") + " · " + product.name}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onEdit && (
                <>
                  {" "}
                  <DropdownMenuItem className="min-h-11 xl:hidden" onSelect={() => onEdit?.()}>
                    <Pencil />
                    {t("common.edit")}
                  </DropdownMenuItem>
                </>
              )}
              {!staff && (
                <>
                  {" "}
                  <DropdownMenuItem
                    className="min-h-11 xl:hidden"
                    onSelect={() => setMode("receive")}
                  >
                    <PackagePlus />
                    {t("stk.receive")}
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem className="min-h-11" onSelect={() => setMode("adjust")}>
                <ClipboardCheck />
                {t("stk.adjust")}
              </DropdownMenuItem>
              {!staff && (
                <>
                  {" "}
                  <DropdownMenuItem className="min-h-11" onSelect={() => setMode("cost")}>
                    <Pencil />
                    {t("stk.set_cost")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal rounded-xl"
              onClick={() => setMode("receive")}
            >
              <PackagePlus className="size-4" />
              {t("stk.receive")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal rounded-xl"
              onClick={() => setMode("adjust")}
            >
              <ClipboardCheck className="size-4" />
              {t("stk.adjust")}
            </Button>
          </div>
          <CostEdit productId={product.id} current={c ?? null} />
        </>
      )}
      <Dialog open={!!mode} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {mode === "cost"
                ? t("stk.set_cost")
                : mode === "receive"
                  ? t("stk.receive")
                  : t("stk.adjust")}{" "}
              · {product.name}
            </DialogTitle>
          </DialogHeader>
          {mode === "cost" &&
            (cost.isError || cost.data?.error ? (
              <p role="alert">{t("err.generic")}</p>
            ) : cost.isPending ? (
              t("common.loading")
            ) : (
              <CostEdit productId={product.id} current={c ?? null} onSaved={() => setMode(null)} />
            ))}
          {mode === "receive" && (
            <ReceiveForm
              key={receiptScope ?? "signed-out"}
              scope={receiptScope}
              accessToken={session?.access_token}
              product={product}
              onDone={() => {
                setMode(null);
                onChanged?.();
              }}
            />
          )}
          {mode === "adjust" && (
            <AdjustForm
              staff={staff}
              product={product}
              onDone={() => {
                setMode(null);
                onChanged?.();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function useDone() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}

type ReceiptFields = { qty: string; unitCost: string; supplier: string; reference: string };
type ReceiptIntent = { key: string; fields: ReceiptFields };
type ReceiptRecovery = ReceiptIntent | null | "unavailable";

const emptyReceipt: ReceiptFields = { qty: "", unitCost: "", supplier: "", reference: "" };
const receiptIdPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function readReceipt(scope: string): ReceiptRecovery {
  try {
    const saved = localStorage.getItem(scope);
    if (saved === null) return null;
    const parsed = JSON.parse(saved) as Partial<ReceiptIntent> | null;
    const fields = parsed?.fields;
    if (
      typeof parsed?.key === "string" &&
      parsed.key.length >= 8 &&
      parsed.key.length <= 100 &&
      fields &&
      typeof fields.qty === "string" &&
      typeof fields.unitCost === "string" &&
      typeof fields.supplier === "string" &&
      typeof fields.reference === "string" &&
      validateReceive(fields).length === 0
    ) {
      return { key: parsed.key, fields };
    }
  } catch {
    // Keep an unreadable record intact. It can still represent a submitted receipt.
  }
  return "unavailable";
}

function withReceiptLock<T>(scope: string, update: () => T): Promise<T> {
  // Concurrent dialogs or tabs should reuse the durable intent already associated with the product.
  return navigator.locks ? navigator.locks.request(scope, update) : Promise.resolve().then(update);
}

async function releaseReceipt(scope: string, key: string) {
  await withReceiptLock(scope, () => {
    const saved = readReceipt(scope);
    if (saved === "unavailable") throw new Error("Receipt recovery is unavailable");
    if (saved?.key === key) localStorage.removeItem(scope);
  });
}

function ReceiveForm({
  product,
  scope,
  accessToken,
  onDone,
}: {
  product: P;
  scope: string | undefined;
  accessToken: string | undefined;
  onDone: () => void;
}) {
  const { t } = useApp();
  const done = useDone();
  const id = useId();
  const [pending, setPending] = useState<ReceiptRecovery>(() =>
    scope ? readReceipt(scope) : null,
  );
  const [draft, setDraft] = useState(emptyReceipt);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const recoveryUnavailable = !scope || !accessToken || pending === "unavailable";
  const current = pending === "unavailable" ? null : pending;
  const f = current?.fields ?? draft;
  const errs = validateReceive(f);
  const locked = busy || pending !== null;

  const go = async () => {
    if (!scope || !accessToken || recoveryUnavailable || submitting.current) return;
    if (errs.length) {
      toast.error(t(`stk.v.${errs[0]}` as TKey));
      return;
    }
    submitting.current = true;
    setBusy(true);
    let intent: ReceiptIntent | undefined;
    try {
      const { saved, needsReview } = await withReceiptLock(scope, () => {
        const stored = readReceipt(scope);
        if (stored) {
          return {
            saved: stored,
            needsReview: stored !== "unavailable" && stored.key !== current?.key,
          };
        }
        const request = current ?? {
          key: newStockKey(),
          fields: { ...f, supplier: f.supplier.trim(), reference: f.reference.trim() },
        };
        localStorage.setItem(scope, JSON.stringify(request));
        return { saved: request, needsReview: false };
      });
      if (!mounted.current) return;
      setPending(saved);
      if (saved === "unavailable" || needsReview) return;
      intent = saved;
      const { fields, key } = intent;
      const result = await stock.receive(
        product.id,
        Number(fields.qty),
        parseUnitCost(fields.unitCost),
        fields.supplier,
        fields.reference,
        key,
        accessToken,
      );
      const confirmed =
        !result.error && typeof result.data === "string" && receiptIdPattern.test(result.data);
      // The RPC checks for an existing receipt before these two exact validation errors.
      const rejected =
        result.data === null &&
        result.error?.code === "P0001" &&
        (result.error.message === "INVALID_QUANTITY" || result.error.message === "INVALID_COST");
      if (!confirmed && !rejected) return;
      if (confirmed) void done();
      try {
        await releaseReceipt(scope, key);
      } catch {
        if (mounted.current) {
          if (confirmed) toast.success(t("stk.received_ok"));
          setPending("unavailable");
        }
        return;
      }
      if (!mounted.current) return;
      setDraft(fields);
      setPending(null);
      if (confirmed) {
        toast.success(t("stk.received_ok"));
        onDone();
      } else if (result.error) {
        toast.error(errText(t, result.error.message));
      }
    } catch {
      if (mounted.current) {
        toast.error(t(intent || current ? "stk.receive_uncertain" : "stk.receive_storage"));
      }
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-qty`}>{t("stk.qty")}</Label>
          <Input placeholder={t("ph.quantity")} 
            id={`${id}-qty`}
            disabled={locked}
            inputMode="numeric"
            value={f.qty}
            onChange={(e) => setDraft({ ...f, qty: digits(e.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-unit-cost`}>{t("stk.unit_cost")}</Label>
          <Input
            id={`${id}-unit-cost`}
            disabled={locked}
            inputMode="numeric"
            placeholder={t("ph.price")}
            value={f.unitCost}
            onChange={(e) => setDraft({ ...f, unitCost: digits(e.target.value) })}
          />
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
        {t("stk.cost_hint")}
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-supplier`}>{t("stk.supplier")}</Label>
        <Input
          id={`${id}-supplier`}
          disabled={locked}
          maxLength={80}
          placeholder={t("ph.supplier")}
          value={f.supplier}
          onChange={(e) => setDraft({ ...f, supplier: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-reference`}>{t("stk.reference")}</Label>
        <Input
          id={`${id}-reference`}
          disabled={locked}
          maxLength={60}
          placeholder={t("ph.reference")}
          value={f.reference}
          onChange={(e) => setDraft({ ...f, reference: e.target.value })}
        />
      </div>
      {!pending && f.qty && !errs.length && (
        <p className="text-sm">{t("stk.after", { n: product.stock + Number(f.qty) })}</p>
      )}
      {recoveryUnavailable ? (
        <p role="status" className="text-sm text-destructive">
          {t("stk.receive_recovery_unavailable")}
        </p>
      ) : current && !busy ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("stk.receive_uncertain")}
        </p>
      ) : null}
      <Button
        className="h-11 w-full"
        disabled={busy || recoveryUnavailable || !!errs.length}
        onClick={go}
      >
        {busy ? t("common.loading") : current ? t("pos.retry") : t("stk.receive_save")}
      </Button>
    </div>
  );
}

function AdjustForm({
  staff,
  product,
  onDone,
}: {
  staff?: StaffScope | undefined;
  product: P;
  onDone: () => void;
}) {
  const { t } = useApp();
  const done = useDone();
  const [f, setF] = useState<{ count: string; reason: AdjustReason | ""; note: string }>({
    count: "",
    reason: staff ? "count_correction" : "",
    note: "",
  });
  const key = useRef(newStockKey());
  useEffect(() => {
    key.current = newStockKey();
  }, [f.count, f.reason]);
  const errs = validateAdjust(f, product.stock);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (errs.length) {
      toast.error(t(`stk.v.${errs[0]}` as TKey));
      return;
    }
    setBusy(true);
    const { error } = staff
      ? await staffWrite(staff, "count", {
          id: product.id,
          quantity: Number(f.count),
          expected: product.stock,
          note: f.note.trim(),
          key: key.current,
        })
          .then(() => ({ error: null }))
          .catch(() => ({ error: new Error() }))
      : await stock.adjust(
          product.id,
          Number(f.count),
          f.reason as AdjustReason,
          f.note.trim(),
          key.current,
        );
    setBusy(false);
    if (error) {
      toast.error(errText(t, error.message));
      return;
    }
    toast.success(t("stk.adjusted_ok"));
    done();
    onDone();
  };
  const diff = f.count ? Number(f.count) - product.stock : 0;
  return (
    <div className="space-y-5">
      <p className="text-sm">{t("stk.now", { n: product.stock })}</p>
      <div className="space-y-1.5">
        <Label>{t("stk.counted")}</Label>
        <Input placeholder={t("ph.quantity")} 
          inputMode="numeric"
          value={f.count}
          onChange={(e) => setF({ ...f, count: digits(e.target.value) })}
        />
      </div>
      {f.count && diff !== 0 && (
        <p className={`text-sm font-medium ${diff < 0 ? "text-destructive" : "text-primary"}`}>
          {diff > 0 ? `+${diff}` : diff}
        </p>
      )}
      <div className="space-y-1.5">
        <Label>{t("stk.reason")}</Label>
        <div className="flex flex-wrap gap-2">
          {ADJUST_REASONS.filter((r) => !staff || r === "count_correction").map((r) => (
            <Button
              variant="outline"
              key={r}
              type="button"
              aria-pressed={f.reason === r}
              onClick={() => setF({ ...f, reason: r })}
              className={`min-h-11 h-auto whitespace-normal rounded-xl px-3 py-2 text-sm ${f.reason === r ? "border-primary bg-primary/10 font-medium text-primary" : "bg-card"}`}
            >
              {t(`stk.r.${r}` as TKey)}
            </Button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>
          {t("stk.note")}
          {f.reason === "other" ? " *" : ""}
        </Label>
        <Textarea placeholder={t("ph.stock_note")} 
          rows={2}
          maxLength={200}
          value={f.note}
          onChange={(e) => setF({ ...f, note: e.target.value })}
        />
      </div>
      <Button className="h-11 w-full" disabled={busy || !!errs.length} onClick={go}>
        {busy ? t("common.loading") : t("stk.adjust_save")}
      </Button>
    </div>
  );
}

function CostEdit({
  productId,
  current,
  onSaved,
}: {
  productId: string;
  current: number | null;
  onSaved?: () => void;
}) {
  const { t } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(!!onSaved);
  const [v, setV] = useState("");
  useEffect(() => {
    setV(current == null ? "" : String(current));
  }, [current]);
  const save = async () => {
    const { error } = await stock.setCost(productId, parseUnitCost(v));
    if (error) {
      toast.error(errText(t, error.message));
      return;
    }
    toast.success(t("account.saved"));
    setOpen(false);
    onSaved?.();
    qc.invalidateQueries({ queryKey: ["product-cost", productId] });
  };
  if (!open)
    return (
      <Button
        variant="ghost"
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 rounded-xl text-primary"
      >
        {t("stk.set_cost")}
      </Button>
    );
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <Input
          inputMode="numeric"
          placeholder={t("stk.cost_unknown")}
          value={v}
          onChange={(e) => setV(digits(e.target.value))}
        />
        <Button type="button" variant="outline" onClick={save}>
          {t("common.save")}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
        {t("stk.cost_future")}
      </p>
    </div>
  );
}
