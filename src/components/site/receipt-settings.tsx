import { useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
  normalizeReceipt,
  HEADER_MAX,
  FOOTER_MAX,
  type ReceiptSettings,
} from "@/lib/domain/reports";
import { reports } from "@/lib/reports";
import { notInstalled } from "@/lib/pos";
import { ReceiptPaper, type PaperShop } from "@/components/site/receipt-paper";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type DraftState = { dirty: boolean; busy: boolean };
type ReceiptSettingsProps = {
  shopId: string;
  shop: PaperShop;
  onDraftState?: (state: DraftState) => void;
};

export function ReceiptSettingsCard(props: ReceiptSettingsProps) {
  const { session } = useApp();
  const accountId = session?.user.id;
  return (
    <ReceiptSettingsSession
      key={JSON.stringify([accountId, props.shopId])}
      {...props}
      accountId={accountId}
    />
  );
}

function ReceiptSettingsSession({
  shopId,
  shop,
  accountId,
  onDraftState,
}: ReceiptSettingsProps & { accountId: string | undefined }) {
  const { t } = useApp();
  const qc = useQueryClient();
  const queryKey = ["receipt-settings", shopId, accountId] as const;
  const q = useQuery({
    queryKey,
    enabled: !!accountId,
    queryFn: () => reports.receiptSettings(shopId),
  });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ReceiptSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const active = useRef(true);
  const notifyDraft = useRef(onDraftState);
  const fieldsId = useId();
  const dirty = draft !== null;

  useEffect(() => {
    notifyDraft.current = onDraftState;
    onDraftState?.({ dirty, busy });
  }, [onDraftState, dirty, busy]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      notifyDraft.current?.({ dirty: false, busy: false });
    };
  }, []);

  if (q.isPending && accountId)
    return (
      <section className="border-t py-6" aria-busy="true">
        <h2 className="mb-1 font-semibold">{t("rcpt.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
      </section>
    );
  if (!accountId || q.isError || !q.data || q.data.error)
    return (
      <section className="space-y-2 border-t py-6">
        <h2 className="font-semibold">{t("rcpt.title")}</h2>
        <p className="text-sm text-muted-foreground" role="status">
          {t(notInstalled(q.data?.error ?? null) ? "rep.setup" : "err.generic")}
        </p>
        {accountId && (
          <Button
            variant="outline"
            size="sm"
            disabled={q.isFetching}
            onClick={() => void q.refetch()}
          >
            {t("common.retry")}
          </Button>
        )}
      </section>
    );
  const loaded = normalizeReceipt(q.data.data);
  const s = draft ?? loaded;
  const set = <K extends keyof ReceiptSettings>(k: K, v: ReceiptSettings[K]) =>
    setDraft((current) => {
      const next = { ...(current ?? loaded), [k]: v };
      return JSON.stringify(next) === JSON.stringify(loaded) ? null : next;
    });
  const save = async () => {
    if (!editing || !dirty || saving.current || q.isFetching) return;
    saving.current = true;
    setBusy(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getSession();
      if (!active.current) return;
      if (authError || auth.session?.user.id !== accountId || !auth.session.access_token) {
        toast.error(t("err.generic"));
        return;
      }
      const values = normalizeReceipt(s);
      const { error } = await reports.saveReceiptSettings(
        shopId,
        values,
        auth.session.access_token,
      );
      if (!active.current) return;
      if (error) {
        toast.error(t("err.generic"));
        return;
      }
      await qc.cancelQueries({ queryKey, exact: true });
      if (!active.current) return;
      qc.setQueryData(queryKey, { data: values, error: null });
      setDraft(null);
      setEditing(false);
      toast.success(t("rcpt.saved"));
    } catch {
      if (active.current) toast.error(t("err.generic"));
    } finally {
      saving.current = false;
      if (active.current) setBusy(false);
    }
  };
  const toggle = (k: "show_logo" | "show_phone" | "show_address", label: string) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <Switch checked={s[k]} disabled={busy} onCheckedChange={(v) => set(k, v)} />
    </label>
  );
  return (
    <section className="grid min-w-0 gap-6 border-t pt-6 md:grid-cols-2">
      <div className="min-w-0">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{t("rcpt.title")}</h2>
          {!editing && (
            <Button variant="outline" className="min-h-11" onClick={() => setEditing(true)}>
              {t("common.edit")}
            </Button>
          )}
        </div>
        <fieldset className="min-w-0 space-y-4" disabled={!editing || busy}>
          {toggle("show_logo", t("rcpt.show_logo"))}
          {s.show_logo && !shop.logo_url && (
            <p className="text-xs text-muted-foreground">{t("rcpt.no_logo")}</p>
          )}
          <div className="space-y-1.5">
            <Label>{t("rcpt.lang")}</Label>
            <div className="flex gap-2">
              {(["my", "en"] as const).map((l) => (
                <Button
                  key={l}
                  type="button"
                  size="sm"
                  variant={s.lang === l ? "default" : "outline"}
                  disabled={busy}
                  aria-pressed={s.lang === l}
                  onClick={() => set("lang", l)}
                >
                  {l === "my" ? "မြန်မာ" : "English"}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>{t("pos.width")}</Label>
            <div className="flex gap-2">
              {([58, 80] as const).map((w) => (
                <Button
                  key={w}
                  type="button"
                  size="sm"
                  variant={s.paper_width === w ? "default" : "outline"}
                  disabled={busy}
                  aria-pressed={s.paper_width === w}
                  onClick={() => set("paper_width", w)}
                >
                  {w}mm
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldsId}-header`}>{t("rcpt.header")}</Label>
            <Textarea
              id={`${fieldsId}-header`}
              placeholder={t("ph.receipt_header")}
              rows={2}
              maxLength={HEADER_MAX}
              value={s.header_note}
              disabled={busy}
              onChange={(e) => set("header_note", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldsId}-footer`}>{t("rcpt.footer")}</Label>
            <Textarea
              id={`${fieldsId}-footer`}
              placeholder={t("ph.receipt_footer")}
              rows={2}
              maxLength={FOOTER_MAX}
              value={s.footer_note}
              disabled={busy}
              onChange={(e) => set("footer_note", e.target.value)}
            />
          </div>
          {toggle("show_phone", t("rcpt.show_phone"))}
          {toggle("show_address", t("rcpt.show_address"))}
          {editing && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(null);
                  setEditing(false);
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button onClick={save} disabled={!dirty || busy || q.isFetching}>
                {t("common.save")}
              </Button>
            </div>
          )}
        </fieldset>
      </div>
      <div>
        <p className="mb-2 text-sm text-muted-foreground">{t("rcpt.preview")}</p>
        <div className="overflow-x-auto rounded-2xl border bg-muted p-3">
          <ReceiptPaper
            shop={shop}
            s={s}
            sale={{
              sale_number: 1,
              created_at: new Date().toISOString(),
              status: "completed",
              payment_method: "cash",
              total: 5000,
              cash_received: 10000,
              change_due: 5000,
            }}
            items={[
              { id: "x", name: t("rcpt.sample"), quantity: 2, unit_price: 2500, line_total: 5000 },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
