import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Upload, AlertTriangle } from "lucide-react";
import { newStockKey, submitImportStock } from "@/lib/stock";
import {
  readImportStock,
  reserveImportStock,
  updateImportStock,
  type ImportStockIntent,
} from "@/lib/csv-stock-recovery";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { shopCategoriesQuery } from "@/lib/queries";
import {
  CSV_EXAMPLE,
  CSV_FIELDS,
  CSV_MAX_ROWS,
  analyzeRows,
  unresolvedRows,
  activeSkips,
  importCounts,
  autoMap,
  parseCsv,
  rowValues,
  validateProduct,
  type CsvField,
  type ExistingProduct,
  type RowValues,
  type RowErr,
} from "@/lib/domain/products";
import type { TKey } from "@/lib/i18n/dict";

const errKey = (e: RowErr) => `pe.${e}` as TKey;

function useExisting(shopId: string) {
  return useQuery({
    queryKey: ["my-products-codes", shopId],
    queryFn: async () => {
      const all: ExistingProduct[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("products")
          .select("id,name,price,sale_price,stock,sku,barcode,description,shop_category_id")
          .eq("shop_id", shopId)
          .order("id")
          .range(from, from + 999);
        if (error) throw error;
        all.push(...(data as ExistingProduct[]));
        if (data.length < 1000) break;
      }
      return all;
    },
  });
}

async function ensureCategories(
  shopId: string,
  names: string[],
  existing: { id: string; name: string }[],
) {
  const map = new Map(existing.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const failed = new Set<string>();
  for (const n of [...new Set(names.map((x) => x.trim()).filter(Boolean))]) {
    if (map.has(n.toLowerCase())) continue;
    const { data, error } = await supabase
      .from("shop_categories")
      .insert({ shop_id: shopId, name: n.slice(0, 60), sort: map.size })
      .select("id")
      .single();
    if (data && !error) map.set(n.toLowerCase(), data.id);
    else failed.add(n.toLowerCase());
  }
  return { map, failed };
}

type FailReason =
  | "impf.category"
  | "impf.code"
  | "impf.sale"
  | "impf.other"
  | "impf.unconfirmed"
  | "impf.stock_storage";
type CsvImportProps = {
  shopId: string;
  onDone: () => void;
  onBusyChange?: (busy: boolean) => void;
};
function reason(e: { message?: string; code?: string } | null): FailReason {
  const m = `${e?.code ?? ""} ${e?.message ?? ""}`;
  if (m.includes("23505") || /duplicate|sku_uniq|barcode_uniq/i.test(m)) return "impf.code";
  if (m.includes("INVALID_SALE_PRICE")) return "impf.sale";
  if (!e?.code) return "impf.unconfirmed";
  return "impf.other";
}

export function CsvImport(props: CsvImportProps) {
  const { session } = useApp();
  const accountId = session?.user.id;
  return accountId ? (
    <ScopedCsvImport
      {...props}
      accountId={accountId}
      key={JSON.stringify([accountId, props.shopId])}
    />
  ) : null;
}

function ScopedCsvImport({
  shopId,
  onDone,
  onBusyChange,
  accountId,
}: CsvImportProps & { accountId: string }) {
  const { t } = useApp();
  const qc = useQueryClient();
  const existing = useExisting(shopId);
  const cats = useQuery(shopCategoriesQuery(shopId));
  const [file, setFile] = useState<string>("");
  const [cells, setCells] = useState<{ headers: string[]; body: string[][] } | null>(null);
  const [map, setMap] = useState<Partial<Record<CsvField, number>>>({});
  const [rows, setRows] = useState<RowValues[] | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [dupOk, setDupOk] = useState<Record<number, boolean>>({});
  const [rawSkip, setSkip] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const scope = useMemo(() => ({ accountId, shopId }), [accountId, shopId]);
  const [recovery, setRecovery] = useState<ImportStockIntent[] | "loading" | "unavailable">(
    "loading",
  );
  const [recovered, setRecovered] = useState(0);
  const [clearEmpty, setClearEmpty] = useState(false);
  const [result, setResult] = useState<{
    added: number;
    updated: number;
    failed: { line: number; name: string; why: FailReason }[];
    skipped: { line: number; name: string }[];
    historyErr: boolean;
  } | null>(null);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    readImportStock(scope).then(
      (rows) => {
        if (active) setRecovery(rows);
      },
      () => {
        if (active) setRecovery("unavailable");
      },
    );
    return () => {
      active = false;
      mounted.current = false;
      if (inFlight.current) onBusyChange?.(false);
    };
  }, [scope, onBusyChange]);

  const syncRecovery = async () => {
    const stored = await readImportStock(scope).catch(() => "unavailable" as const);
    if (mounted.current) setRecovery(stored);
    return stored;
  };

  const accessToken = async () => {
    const { data } = await supabase.auth.getSession();
    return mounted.current && data.session?.user.id === accountId
      ? data.session.access_token
      : null;
  };
  const importLock = `bm.csv-import:${JSON.stringify([accountId, shopId])}`;

  const attemptStock = async (key: string) => {
    const work = async () => {
      const intent = (await readImportStock(scope)).find((row) => row.key === key);
      if (intent?.phase !== "ready") return false;
      const token = await accessToken();
      if (!token) return false;
      const outcome = await submitImportStock(shopId, intent, token);
      if (outcome === "unconfirmed") return false;
      await updateImportStock(
        scope,
        intent,
        outcome === "saved" ? null : { ...intent, phase: outcome },
      );
      return outcome === "saved";
    };
    try {
      // IndexedDB prevents two tabs from reserving distinct keys for one product.
      // The server handles duplicate dispatches with the same key. Where available,
      // a browser lock also serializes the response handling across tabs.
      return await (navigator.locks
        ? navigator.locks.request(`bm.csv-stock:${key}`, work)
        : work());
    } catch {
      return false;
    }
  };
  const catNames = useMemo(
    () => Object.fromEntries((cats.data ?? []).map((c) => [c.id, c.name])),
    [cats.data],
  );
  const mapped = useMemo(() => CSV_FIELDS.filter((f) => map[f] !== undefined), [map]);

  const analyzed = useMemo(
    () =>
      rows
        ? analyzeRows(rows, existing.data ?? [], { clearEmpty, mapped, categoryNames: catNames })
        : [],
    [rows, existing.data, clearEmpty, mapped, catNames],
  );

  const skip = useMemo(() => activeSkips(analyzed, rawSkip), [analyzed, rawSkip]);

  const download = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + CSV_EXAMPLE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "bago-market-products-example.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const all = parseCsv(await f.text());
    if (all.length < 2) {
      toast.error(t("imp.empty"));
      return;
    }
    if (all.length - 1 > CSV_MAX_ROWS) {
      toast.error(t("imp.too_many", { n: CSV_MAX_ROWS }));
      return;
    }
    setFile(f.name);
    setCells({ headers: all[0]!, body: all.slice(1) });
    setMap(autoMap(all[0]!));
    setRows(null);
  };
  const edit = (i: number, k: keyof RowValues, v: string) =>
    setRows((r) => r!.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const saveRows = async () => {
    if (
      inFlight.current ||
      !rows ||
      !existing.isSuccess ||
      !cats.isSuccess ||
      unresolvedRows(analyzed, dupOk, skip).length
    )
      return;
    inFlight.current = true;
    onBusyChange?.(true);
    setBusy(true);
    try {
      if (!(await accessToken())) return;
      const stored = await syncRecovery();
      if (!mounted.current || (Array.isArray(stored) && stored.length)) return;
      const hasStockChanges = analyzed.some(
        (row) =>
          !skip[row.line] &&
          row.matchId &&
          row.changes.some((change) => change.field === "stock" && ticked[`${row.line}:stock`]),
      );
      if (hasStockChanges && stored === "unavailable") return;
      const failed: { line: number; name: string; why: FailReason }[] = [];
      let pendingStock = 0;
      const fresh = analyzed.filter(
        (r) =>
          !skip[r.line] &&
          !r.errors.length &&
          !r.matchId &&
          (!r.possibleDuplicate || dupOk[r.line]),
      );
      const skipped = analyzed
        .filter((r) => skip[r.line])
        .map((r) => ({ line: r.line, name: r.values.name }));
      const upds = analyzed.filter(
        (r) =>
          !skip[r.line] &&
          r.matchId &&
          !r.errors.length &&
          r.changes.some((c) => ticked[`${r.line}:${c.field}`]),
      );
      const catNamesNeeded = [
        ...fresh.map((r) => r.values.category),
        ...upds
          .filter((r) =>
            r.changes.some((c) => c.field === "category" && c.to && ticked[`${r.line}:category`]),
          )
          .map((r) => r.values.category),
      ];
      const { map: catMap, failed: catFailed } = await ensureCategories(
        shopId,
        catNamesNeeded,
        cats.data ?? [],
      );
      const catOf = (n: string) => (n.trim() ? (catMap.get(n.trim().toLowerCase()) ?? null) : null);
      const catBad = (n: string) => !!n.trim() && catFailed.has(n.trim().toLowerCase());
      let added = 0,
        updated = 0;
      const ok = fresh.filter((r) => {
        if (catBad(r.values.category)) {
          failed.push({ line: r.line, name: r.values.name, why: "impf.category" });
          return false;
        }
        return true;
      });
      const toRow = ({ values: v }: (typeof ok)[number]) => ({
        shop_id: shopId,
        name: v.name.slice(0, 200),
        price: Number(v.price),
        sale_price: v.sale_price ? Number(v.sale_price) : null,
        stock: v.stock ? Number(v.stock) : 0,
        sku: v.sku || null,
        barcode: v.barcode || null,
        description: v.description || null,
        shop_category_id: catOf(v.category),
        is_active: false,
      });
      for (let i = 0; i < ok.length; i += 100) {
        if (!mounted.current) return;
        const chunk = ok.slice(i, i + 100);
        const { error } = await supabase.from("products").insert(chunk.map(toRow));
        if (!error) {
          added += chunk.length;
          continue;
        }
        if (!/^(?:22|23)[0-9A-Z]{3}$|^P0001$/.test(error.code ?? "")) {
          for (const r of chunk)
            failed.push({ line: r.line, name: r.values.name, why: "impf.unconfirmed" });
          continue;
        }
        // One bad row must not sink the rest: retry this chunk one row at a time.
        for (const r of chunk) {
          if (!mounted.current) return;
          const { error: e1 } = await supabase.from("products").insert(toRow(r));
          if (e1) failed.push({ line: r.line, name: r.values.name, why: reason(e1) });
          else added++;
        }
      }
      for (const r of upds) {
        if (!mounted.current) return;
        const ch = r.changes.filter((c) => ticked[`${r.line}:${c.field}`]);
        const cur = existing.data!.find((p) => p.id === r.matchId)!;
        const upd: {
          name?: string;
          price?: number;
          sale_price?: number | null;
          stock?: number;
          description?: string | null;
          sku?: string | null;
          barcode?: string | null;
          shop_category_id?: string | null;
        } = {};
        let bad: FailReason | null = null;
        for (const c of ch) {
          if (c.field === "price" || c.field === "stock") upd[c.field] = Number(c.to);
          else if (c.field === "sale_price") upd.sale_price = c.to ? Number(c.to) : null;
          else if (c.field === "category") {
            if (catBad(c.to)) bad = "impf.category";
            else upd.shop_category_id = catOf(c.to);
          } else if (c.field === "description" || c.field === "sku" || c.field === "barcode")
            upd[c.field] = c.to || null;
          else upd.name = c.to;
        }
        const price = upd.price ?? cur.price;
        const sale = "sale_price" in upd ? upd.sale_price : cur.sale_price;
        if (!bad && sale != null && Number(sale) >= price) bad = "impf.sale";
        if (bad) {
          failed.push({ line: r.line, name: r.values.name, why: bad });
          continue;
        }
        const newStock = upd.stock;
        delete upd.stock;
        const hasDetails = Object.keys(upd).length > 0;
        let intent: ImportStockIntent | undefined;
        if (newStock != null && newStock !== cur.stock) {
          const draft: ImportStockIntent = {
            productId: cur.id,
            count: newStock,
            previous: cur.stock,
            key: newStockKey(),
            note: file.slice(0, 120),
            line: r.line,
            name: r.values.name,
            detailsSaved: false,
            phase: hasDetails ? "metadata" : "ready",
          };
          try {
            await reserveImportStock(scope, draft);
            intent = draft;
          } catch {
            failed.push({ line: r.line, name: r.values.name, why: "impf.stock_storage" });
            continue;
          }
        }
        if (hasDetails) {
          try {
            const token = await accessToken();
            if (!token) return;
            const { data, error } = await supabase
              .from("products")
              .update(upd)
              .eq("shop_id", shopId)
              .eq("id", cur.id)
              .select("id")
              .maybeSingle()
              .setHeader("Authorization", `Bearer ${token}`);
            if (error || !data) {
              if (intent) pendingStock++;
              else failed.push({ line: r.line, name: r.values.name, why: reason(error) });
              continue;
            }
            if (intent) {
              await updateImportStock(scope, intent, {
                ...intent,
                detailsSaved: true,
                phase: "ready",
              });
            }
          } catch {
            // This can include a lost metadata reply. Leave the row in review;
            // recovery neither rewrites the metadata nor guesses it succeeded.
            if (intent) pendingStock++;
            else failed.push({ line: r.line, name: r.values.name, why: "impf.unconfirmed" });
            continue;
          }
        }
        if (intent && !(await attemptStock(intent.key))) {
          pendingStock++;
          continue;
        }
        updated++;
      }
      if (!(await accessToken())) return;
      const { error: hErr } = await supabase.from("product_imports").insert({
        shop_id: shopId,
        file_name: file.slice(0, 200),
        added,
        updated,
        failed: importCounts(added, updated, failed.length + pendingStock, skipped.length).notSaved,
      });
      qc.invalidateQueries();
      if (!mounted.current) return;
      failed.sort((x, y) => x.line - y.line);
      setResult({
        added,
        updated,
        failed,
        skipped,
        historyErr: !!hErr,
      });
      if (mounted.current && !failed.length && !pendingStock && !skipped.length && !hErr) {
        toast.success(t("imp.done", { a: added, u: updated }));
        onDone();
      }
    } catch {
      if (mounted.current) toast.error(t("impf.unconfirmed"));
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        onBusyChange?.(false);
        setBusy(false);
        void syncRecovery();
      }
    }
  };

  const save = async () => {
    if (!navigator.locks) return saveRows();
    await navigator.locks.request(importLock, { ifAvailable: true }, async (lock) => {
      if (lock) await saveRows();
      else if (mounted.current) toast.warning(t("imp.stock_import_busy"));
    });
  };

  const retryStock = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    onBusyChange?.(true);
    setBusy(true);
    try {
      const rows = await syncRecovery();
      if (!Array.isArray(rows)) return;
      let saved = 0;
      for (const intent of rows) {
        if (!mounted.current) return;
        if (intent.phase === "ready" && (await attemptStock(intent.key))) saved++;
      }
      setRecovered((previous) => previous + saved);
      setResult((previous) => previous && { ...previous, updated: previous.updated + saved });
      void qc.invalidateQueries();
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        onBusyChange?.(false);
        setBusy(false);
        void syncRecovery();
      }
    }
  };

  const dismissStock = async (intent: ImportStockIntent) => {
    if (inFlight.current || intent.phase === "ready") return;
    inFlight.current = true;
    setBusy(true);
    try {
      const remove = async () => {
        if (await accessToken()) await updateImportStock(scope, intent, null);
      };
      if (navigator.locks) {
        await navigator.locks.request(importLock, { ifAvailable: true }, async (lock) => {
          if (lock) await remove();
          else if (mounted.current) toast.warning(t("imp.stock_import_busy"));
        });
      } else {
        await remove();
      }
    } catch {
      toast.error(t("imp.stock_storage_unavailable"));
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setBusy(false);
        void syncRecovery();
      }
    }
  };

  const stockStatus = (
    <>
      {recovery === "unavailable" && (
        <p role="status" className="text-sm text-destructive">
          {t("imp.stock_storage_unavailable")}
        </p>
      )}
      {!result && recovered > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("imp.stock_recovered", { n: recovered })}
        </p>
      )}
      {Array.isArray(recovery) && recovery.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("imp.stock_pending", { n: recovery.length })}</p>
          <p className="text-sm text-muted-foreground">{t("imp.stock_pending_help")}</p>
          <ul className="max-h-[30vh] divide-y overflow-y-auto rounded-lg border bg-card text-sm">
            {recovery.map((row) => (
              <li key={row.key} className="space-y-1 px-3 py-2">
                {t("imp.row", { n: row.line })} · {row.name}
                {row.detailsSaved && <p>{t("imp.details_saved")}</p>}
                {row.phase === "conflict" && <p>{t("imp.stock_changed")}</p>}
                {row.phase === "metadata" && <p>{t("imp.stock_metadata_review")}</p>}
                {row.phase === "review" && <p>{t("imp.stock_review")}</p>}
                {row.phase !== "ready" && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void dismissStock(row)}
                  >
                    {t("imp.stock_dismiss_reviewed")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {recovery.some((row) => row.phase === "ready") && (
            <Button variant="outline" onClick={retryStock} disabled={busy}>
              {busy ? t("common.loading") : t("imp.retry_stock")}
            </Button>
          )}
        </div>
      )}
    </>
  );

  if (result)
    return (
      <div className="space-y-3">
        <p className="font-semibold">{t("imp.result")}</p>
        <p className="text-sm">
          {t("imp.result_counts", {
            a: result.added,
            u: result.updated,
            f: result.failed.length,
            s: result.skipped.length,
          })}
        </p>
        {result.historyErr && <p className="text-sm text-destructive">{t("imp.history_failed")}</p>}
        {stockStatus}
        {result.skipped.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-medium">
              {t("imp.skipped_rows", { n: result.skipped.length })}
            </p>
            <ul className="max-h-[30vh] divide-y overflow-y-auto rounded-lg border bg-card text-sm">
              {result.skipped.map((f) => (
                <li key={f.line} className="p-2">
                  {t("imp.row", { n: f.line })} · {f.name || "—"}
                </li>
              ))}
            </ul>
          </div>
        )}
        {result.failed.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-medium text-destructive">{t("imp.failed_rows")}</p>
            <ul className="max-h-[40vh] divide-y overflow-y-auto rounded-lg border bg-card text-sm">
              {result.failed.map((f) => (
                <li key={f.line} className="p-2">
                  {t("imp.row", { n: f.line })} · {f.name || "—"} —{" "}
                  <span className="text-destructive">{t(f.why)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Button className="w-full" onClick={onDone} disabled={busy}>
          {t("imp.close")}
        </Button>
      </div>
    );

  if (recovery === "loading") return <p role="status">{t("common.loading")}</p>;
  if (Array.isArray(recovery) && recovery.length) {
    return (
      <div className="space-y-3">
        {stockStatus}
        <Button className="w-full" onClick={onDone} disabled={busy}>
          {t("imp.close")}
        </Button>
      </div>
    );
  }

  const nNew = analyzed.filter((r) => !r.errors.length && !r.matchId).length;
  const nUpd = analyzed.filter((r) => r.changes.length).length;
  const nErr = analyzed.filter((r) => r.errors.length).length;
  const pending = unresolvedRows(analyzed, dupOk, skip);

  return (
    <div className="space-y-4">
      {stockStatus}
      <p className="rounded-md bg-gold-soft p-3 text-sm text-gold-foreground">{t("imp.notice")}</p>
      {!cells && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={download}>
            <Download className="size-4" />
            {t("imp.example")}
          </Button>
          <Button asChild>
            <label className="cursor-pointer">
              <Upload className="size-4" />
              {t("imp.choose")}
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          </Button>
        </div>
      )}
      {cells && !rows && (
        <div className="space-y-3">
          <p className="font-semibold">
            {t("imp.map")} · {file}
          </p>
          {CSV_FIELDS.map((f) => (
            <div key={f} className="grid grid-cols-2 items-center gap-2">
              <Label>
                {f}
                {(f === "name" || f === "price") && " *"}
              </Label>
              <select
                className="h-10 rounded-md border bg-card px-2 text-sm"
                value={map[f] ?? ""}
                onChange={(e) =>
                  setMap({
                    ...map,
                    [f]: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              >
                <option value="">{t("imp.unmapped")}</option>
                {cells.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setCells(null)}>
              {t("imp.back")}
            </Button>
            <Button
              disabled={map.name === undefined || map.price === undefined}
              onClick={() => setRows(cells.body.map((c) => rowValues(c, map)))}
            >
              {t("imp.preview")}
            </Button>
          </div>
        </div>
      )}
      {rows && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t("imp.summary", { a: nNew, u: nUpd, e: nErr })}</p>
          <p className="text-xs text-muted-foreground">{t("imp.hidden_note")}</p>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={clearEmpty} onCheckedChange={(v) => setClearEmpty(v === true)} />
            {t("imp.clear_empty")}
          </label>
          <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-lg border bg-card">
            {analyzed.map((r, i) => (
              <li key={r.line} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {t("imp.row", { n: r.line })} · {r.values.name || "—"}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${r.errors.length ? "bg-destructive/10 text-destructive" : r.matchId ? "bg-gold-soft text-gold-foreground" : "bg-primary/10 text-primary"}`}
                  >
                    {r.errors.length
                      ? t("imp.error")
                      : r.matchId
                        ? r.changes.length
                          ? t("imp.update")
                          : t("imp.nochange")
                        : t("imp.new")}
                  </span>
                </div>
                {r.errors.map((e) => (
                  <p key={e} className="flex items-center gap-1 text-destructive">
                    <AlertTriangle className="size-3.5" />
                    {t(errKey(e))}
                  </p>
                ))}
                {r.errors.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {CSV_FIELDS.map((k) => (
                      <Input
                        key={k}
                        aria-label={k}
                        placeholder={k}
                        value={r.values[k]}
                        onChange={(e) => edit(i, k, e.target.value)}
                        className={`h-9 ${k === "description" ? "col-span-2 sm:col-span-4" : ""}`}
                      />
                    ))}
                  </div>
                )}
                {!r.errors.length && !r.matchId && r.values.price === "0" && (
                  <p className="text-xs text-muted-foreground">{t("imp.zero_warn")}</p>
                )}
                {!r.errors.length && r.possibleDuplicate && (
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={!!dupOk[r.line]}
                      onCheckedChange={(v) => setDupOk({ ...dupOk, [r.line]: !!v })}
                    />
                    {t("imp.possible_dup")}
                  </label>
                )}
                {(r.errors.length > 0 || (!r.matchId && r.possibleDuplicate)) && (
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={!!skip[r.line]}
                      onCheckedChange={(v) => setSkip({ ...rawSkip, [r.line]: !!v })}
                    />
                    {t("imp.skip_row")}
                  </label>
                )}
                {r.changes.map((c) => (
                  <label key={c.field} className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={!!ticked[`${r.line}:${c.field}`]}
                      onCheckedChange={(v) =>
                        setTicked({ ...ticked, [`${r.line}:${c.field}`]: !!v })
                      }
                    />
                    <span>
                      <b>{c.field}</b>: {c.from || "—"} → {c.to}
                    </span>
                  </label>
                ))}
              </li>
            ))}
          </ul>
          {pending.length > 0 && (
            <p className="flex items-center gap-1 text-sm text-destructive">
              <AlertTriangle className="size-4" />
              {t("imp.unresolved", { n: pending.length })}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setRows(null)} disabled={busy}>
              {t("imp.back")}
            </Button>
            <Button
              onClick={save}
              disabled={busy || !existing.isSuccess || !cats.isSuccess || pending.length > 0}
            >
              {busy ? t("common.loading") : t("imp.save")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ImportHistory({ shopId }: { shopId: string }) {
  const { t } = useApp();
  const q = useQuery({
    queryKey: ["product-imports", shopId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_imports")
        .select("*")
        .eq("shop_id", shopId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });
  if (!(q.data ?? []).length) return null;
  return (
    <details className="surface mb-5 p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{t("imp.history")}</summary>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        {q.data!.map((r) => (
          <li key={r.id}>
            {new Date(r.created_at).toLocaleString()} · {r.file_name} ·{" "}
            {t("imp.result_line", { a: r.added, u: r.updated, f: r.failed ?? 0 })}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function TemplatePicker({ shopId, onDone }: { shopId: string; onDone: () => void }) {
  const { t, pick } = useApp();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["product-templates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_templates")
        .select("*")
        .eq("is_active", true)
        .order("sort");
      if (error) throw error;
      return data;
    },
  });
  const [search, setSearch] = useState("");
  const [vals, setVals] = useState<Record<string, { price: string; stock: string }>>({});
  const [busy, setBusy] = useState(false);
  const list = (q.data ?? []).filter(
    (x) =>
      !search ||
      `${x.name_my} ${x.name_en} ${x.group_my} ${x.group_en}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  if (!q.isLoading && !(q.data ?? []).length)
    return (
      <p className="rounded-md bg-muted p-4 text-sm text-muted-foreground">{t("tpl.empty")}</p>
    );
  const ready = list.filter((x) => {
    const v = vals[x.id];
    return (
      v &&
      v.price &&
      v.stock !== "" &&
      !validateProduct({
        name: "x",
        price: v.price,
        sale_price: "",
        stock: v.stock,
        is_active: true,
      }).length
    );
  });
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from("products").insert(
      ready.map((x) => ({
        shop_id: shopId,
        name: pick(x.name_my, x.name_en),
        price: Number(vals[x.id]!.price),
        stock: Number(vals[x.id]!.stock),
        is_active: false,
      })),
    );
    setBusy(false);
    if (error) {
      toast.error(t("err.generic"));
      return;
    }
    qc.invalidateQueries();
    toast.success(t("imp.done", { a: ready.length, u: 0 }));
    onDone();
  };
  return (
    <div className="space-y-3">
      <Input
        placeholder={t("nav.search_placeholder")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        {t("tpl.fill")} · {t("imp.hidden_note")}
      </p>
      <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-lg border bg-card">
        {list.map((x) => (
          <li key={x.id} className="grid grid-cols-[1fr_6rem_5rem] items-center gap-2 p-2 text-sm">
            <span>
              <span className="block">{pick(x.name_my, x.name_en)}</span>
              <span className="text-xs text-muted-foreground">{pick(x.group_my, x.group_en)}</span>
            </span>
            <Input
              inputMode="numeric"
              placeholder={t("merchant.price")}
              value={vals[x.id]?.price ?? ""}
              onChange={(e) =>
                setVals({
                  ...vals,
                  [x.id]: {
                    price: e.target.value.replace(/\D/g, ""),
                    stock: vals[x.id]?.stock ?? "",
                  },
                })
              }
              className="h-9"
            />
            <Input
              inputMode="numeric"
              placeholder={t("merchant.stock")}
              value={vals[x.id]?.stock ?? ""}
              onChange={(e) =>
                setVals({
                  ...vals,
                  [x.id]: {
                    price: vals[x.id]?.price ?? "",
                    stock: e.target.value.replace(/\D/g, ""),
                  },
                })
              }
              className="h-9"
            />
          </li>
        ))}
      </ul>
      <Button onClick={save} disabled={busy || !ready.length} className="w-full">
        {t("imp.save")} ({ready.length})
      </Button>
    </div>
  );
}
