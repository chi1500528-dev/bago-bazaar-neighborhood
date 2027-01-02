import { useEffect, useState } from "react";
import { useApp } from "@/lib/app-state";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMMK } from "@/lib/domain/rules";
import { toast } from "sonner";

export const providers = [
  "KBZPay",
  "WavePay",
  "AYA Pay",
  "CB Pay",
  "UAB Pay",
  "MMQR (Myanmar QR)",
  "KBZ mBanking",
  "AYA Mobile Banking",
  "CB Banking",
  "Yoma Bank Next",
  "UAB Mobile Banking",
  "MAB Mobile Banking",
  "A+ (A Bank)",
];
export type Method = { method: string; rev: number };
type Details = Method & {
  enabled: boolean;
  holder: string;
  account: string;
  note: string;
  qr: string;
};
type RecordView = Details & {
  state: string;
  amount: number;
  review: boolean;
  owner: boolean;
  wasPaid: boolean;
  reference: string | null;
  photo: string | null;
};
type Settings = { methods: Details[]; reviewers: string[] };
const box =
  "min-w-0 space-y-3 rounded-2xl border border-hairline bg-card p-3 text-sm leading-relaxed wrap-anywhere";
const chip =
  "min-h-11 max-w-full rounded-xl border border-hairline px-3 py-2 aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary";
async function rpc<T>(name: string, args: object): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
}
const shop = <T,>(s: string, op: string, a: object = {}) => rpc<T>("shop_pay_v1", { s, op, a });
function useText() {
  const { lang } = useApp();
  return (en: string, my: string) => (lang === "my" ? my : en);
}
export function MethodPicker({
  shopId,
  method,
  onChange,
  pickup,
}: {
  shopId: string;
  method: Method | null;
  onChange: (m: Method | null) => void;
  pickup: boolean;
}) {
  const { t } = useApp(),
    l = useText();
  const [options, set] = useState<Method[]>([]);
  useEffect(() => {
    let live = true;
    set([]);
    shop<Method[]>(shopId, "list")
      .then((rows) => {
        if (live && Array.isArray(rows)) set(rows);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [shopId]);
  return (
    <section className={box}>
      <h3 className="font-semibold">{t("checkout.payment")}</h3>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={chip}
          aria-pressed={!method}
          onClick={() => onChange(null)}
        >
          {t(pickup ? "checkout.pay_cod_pickup" : "checkout.pay_cod")}
        </button>
        {options.map((m) => (
          <button
            type="button"
            key={m.method}
            className={chip}
            aria-pressed={method?.method === m.method}
            onClick={() => onChange(m)}
          >
            {m.method}
          </button>
        ))}
      </div>
      {method && (
        <p>
          {l(
            "Place the order first. Transfer directly to the shop using the details on your order. Pay the courier separately.",
            "အော်ဒါအရင်တင်ပါ။ အော်ဒါတွင် ဖော်ပြထားသည့် ဆိုင်အကောင့်သို့ တိုက်ရိုက်ငွေလွှဲပါ။ ပို့ခ သီးခြားပေးပါ။",
          )}
        </p>
      )}
    </section>
  );
}
type Scope = {
  shop?: string | undefined;
  method?: string | undefined;
  ident?: string | undefined;
  code?: string | undefined;
  rev?: number;
};
const endpoint = "/api/guest-order";
const evidenceHeaders = { "x-payment-evidence": "1" };
async function evidence(scope: Scope, body: { jpeg: string } | { id: string }) {
  const session = scope.code ? null : (await supabase.auth.getSession()).data.session;
  const result = await fetch(endpoint, {
    method: "POST",
    cache: "no-store",
    headers: {
      ...evidenceHeaders,
      "Content-Type": "application/json",
      ...(session ? { Authorization: "Bearer " + session.access_token } : {}),
    },
    body: JSON.stringify({ ...scope, ...body }),
    signal: AbortSignal.timeout(30000),
  });
  if (!result.ok) throw Error();
  return result;
}
async function storeImage(value: string, scope: Scope) {
  if (value.length <= 36) return value;
  try {
    return (await (await evidence(scope, { jpeg: value })).json()).id as string;
  } catch {
    throw Error("MEDIA_FULL");
  }
}
function Picture({
  image,
  label,
  scope = {},
}: {
  image: string;
  label: string;
  scope?: Scope | undefined;
}) {
  const l = useText();
  const { ident, shop, code, method } = scope;
  const [url, set] = useState("");
  const [show, load] = useState(false);
  const [error, fail] = useState(false);
  const local = image.length > 36;
  useEffect(() => {
    if (local || !show) return;
    let active = true,
      blob = "";
    const clear = () => {
      active = false;
      if (blob) URL.revokeObjectURL(blob);
      set("");
    };
    const sub = code
      ? null
      : supabase.auth.onAuthStateChange((evt) => {
          if (evt === "SIGNED_OUT") clear();
        });
    void evidence({ ident, shop, code, method }, { id: image })
      .then((r) => r.blob())
      .then((b) => {
        if (active) {
          blob = URL.createObjectURL(b);
          set(blob);
        }
      })
      .catch(() => {
        if (active) {
          fail(true);
          load(false);
        }
      });
    return () => {
      clear();
      sub?.data.subscription.unsubscribe();
    };
  }, [image, local, ident, shop, code, method, show]);
  if (!local && !url)
    return (
      <Button type="button" variant="outline" disabled={show} onClick={() => load(true)}>
        {show ? "…" : error ? l("Unavailable · Retry", "မရရှိပါ · ထပ်စမ်းရန်") : label}
      </Button>
    );
  return (
    <img
      className="mx-auto max-h-96 max-w-full rounded-lg object-contain"
      src={local ? "data:image/jpeg;base64," + image : url}
      alt={label}
    />
  );
}
function Upload({
  scope,
  value,
  label,
  change,
}: {
  scope?: Scope | undefined;
  value: string;
  label: string;
  change: (s: string) => void;
}) {
  const l = useText();
  const [busy, set] = useState(false);
  const [open, allow] = useState(false);
  useEffect(() => {
    void fetch(endpoint, { headers: evidenceHeaders, cache: "no-store" })
      .then((r) => r.json())
      .then((x) => allow(x.open === true))
      .catch(() => {});
  }, []);
  if (!open && !value) return null;
  async function encode(file: File) {
    set(true);
    try {
      if (
        file.size > 5 * 1024 * 1024 ||
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      )
        throw Error();
      const img = await createImageBitmap(file);
      try {
        if (img.width * img.height > 20000000) throw Error();
        const canvas = document.createElement("canvas");
        const size = Math.min(1, 1280 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * size);
        canvas.height = Math.round(img.height * size);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.88, 0.77, 0.65, 0.52]) {
          const jpeg = canvas.toDataURL("image/jpeg", quality).split(",")[1];
          if (jpeg && jpeg.length <= 174760) {
            change(jpeg);
            return;
          }
        }
        throw Error();
      } finally {
        img.close();
      }
    } catch {
      toast.error(
        l(
          "Choose a smaller, readable PNG, JPEG or WebP (5 MiB max).",
          "ဖတ်ရလွယ်သော ပုံအသေးကို ရွေးပါ။ 5 MiB အများဆုံး။",
        ),
      );
    } finally {
      set(false);
    }
  }
  return (
    <div className="space-y-2">
      {open && (
        <label className="block">
          {label}
          <span className="mt-1 flex min-h-11 cursor-pointer items-center rounded-xl border border-hairline px-3 focus-within:ring-2 focus-within:ring-primary">
            {l("Choose image", "ပုံရွေးရန်")}
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void encode(f);
              }}
            />
          </span>
        </label>
      )}
      {busy && <p role="status">…</p>}
      {value && (
        <>
          <Picture scope={scope} label={label} image={value} />
          <Button type="button" variant="outline" onClick={() => change("")}>
            {l("Remove", "ဖယ်ရန်")}
          </Button>
        </>
      )}
    </div>
  );
}
export function PaymentSettings({ id }: { id: string }) {
  const l = useText(),
    { t } = useApp();
  const [rows, set] = useState<Details[]>(),
    [code, choose] = useState(providers[0]!),
    [draft, edit] = useState<Details>(),
    [busy, lock] = useState(false);
  const current = draft ??
    rows?.find((r) => r.method === code) ?? {
      method: code,
      rev: 0,
      enabled: false,
      holder: "",
      account: "",
      note: "",
      qr: "",
    };
  async function load() {
    const data = await shop<Settings>(id, "settings");
    set(data.methods);
    edit(undefined);
  }
  useEffect(() => {
    void load().catch(() => set(undefined));
  }, [id]);
  async function save() {
    lock(true);
    try {
      const qr = await storeImage(current.qr, { shop: id, method: code, rev: current.rev });
      await shop(id, "save", { ...current, qr });
      await load();
      toast.success(l("Saved", "သိမ်းပြီးပါပြီ"));
    } catch (error) {
      if (error instanceof Error && error.message === "MEDIA_FULL") {
        toast.error(
          l(
            "QR unavailable. Remove the image to save account details only.",
            "QR ပုံဖယ်ပြီး အကောင့်အချက်အလက်သာ သိမ်းပါ။",
          ),
        );
        return;
      }
      toast.error(
        l(
          "Could not save. Check details and reload before retrying.",
          "မသိမ်းနိုင်ပါ။ အချက်အလက်စစ်ပြီး ပြန်ဖွင့်ပါ။",
        ),
      );
    } finally {
      lock(false);
    }
  }
  return (
    <section className={box}>
      <h2 className="font-semibold">{l("Payment methods", "ငွေပေးချေနည်းများ")}</h2>
      {!rows ? (
        <Button variant="outline" onClick={() => load().catch(() => toast.error(t("err.generic")))}>
          {t("common.retry")}
        </Button>
      ) : (
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-2">
            {providers.map((method) => (
              <button
                type="button"
                key={method}
                className={chip}
                aria-pressed={code === method}
                onClick={() => {
                  if (
                    method !== code &&
                    (!draft || confirm(l("Discard changes?", "ပြင်ထားသည်များ ပယ်မလား။")))
                  ) {
                    choose(method);
                    edit(undefined);
                  }
                }}
              >
                {method}
                {rows.some((r) => r.method === method && r.enabled) ? " ✓" : ""}
              </button>
            ))}
          </div>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={current.enabled}
              onChange={(e) => edit({ ...current, enabled: e.target.checked })}
            />
            {l("Accept transfers via", "ငွေလွှဲလက်ခံရန်")} {code}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["holder", "account", "note"] as const).map((k, i) => (
              <label key={k}>
                {
                  [
                    l("Account holder", "အကောင့်ပိုင်ရှင်"),
                    l("Phone or account number", "ဖုန်း သို့မဟုတ် အကောင့်နံပါတ်"),
                    l("Short instructions", "ညွှန်ကြားချက်"),
                  ][i]
                }
                <Input
                  maxLength={[80, 64, 250][i]}
                  value={current[k]}
                  onChange={(e) => edit({ ...current, [k]: e.target.value })}
                />
              </label>
            ))}
            <Upload
              key={code}
              scope={{ shop: id, method: code }}
              value={current.qr}
              label={l("QR image (optional)", "QR ပုံ (မထည့်လည်းရပါသည်)")}
              change={(qr) => edit({ ...current, qr })}
            />
          </div>
          <Button
            type="button"
            disabled={!draft || !current.account.trim() || !current.holder.trim()}
            onClick={save}
          >
            {t("common.save")}
          </Button>
        </fieldset>
      )}
    </section>
  );
}
export function ReviewGrant({ id, member }: { id: string; member: string }) {
  const l = useText();
  const [has, set] = useState<boolean>(),
    [busy, lock] = useState(false);
  useEffect(() => {
    shop<string[]>(id, "grants")
      .then((x) => set(x.includes(member)))
      .catch(() => {});
  }, [member, id]);
  if (has === undefined) return null;
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input
        type="checkbox"
        disabled={busy}
        checked={has}
        onChange={async () => {
          lock(true);
          try {
            await shop(id, "reviewer", { member, enabled: !has });
            set(!has);
          } catch {
            toast.error(l("Refresh and try again", "ပြန်ဖွင့်ပြီး ထပ်ကြိုးစားပါ"));
          } finally {
            lock(false);
          }
        }}
      />
      {l("Review payments and private proof", "ငွေလွှဲအထောက်အထား စစ်ဆေးအတည်ပြုရန်")}
    </label>
  );
}

export function PaymentPanel({
  ident,
  code,
  pickup,
  staff = false,
}: {
  ident?: string;
  code?: string;
  pickup: boolean;
  staff?: boolean;
}) {
  const { lang, t } = useApp(),
    l = useText();
  const [record, set] = useState<RecordView | null>(),
    [busy, lock] = useState(false),
    [photo, image] = useState(""),
    [reference, type] = useState(""),
    [failed, fail] = useState(false);
  async function call(op: string, a: object = {}) {
    if (!code) return rpc<RecordView | null>("order_pay_v1", { ident, op, a });
    const res = await fetch("/api/guest-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "payment", code, op, a }),
      cache: "no-store",
    });
    if (res.status === 409 && (await res.json()).error === "MEDIA_FULL") throw Error("MEDIA_FULL");
    if (!res.ok) throw Error();
    return (await res.json()).payment as RecordView | null;
  }
  async function refresh() {
    try {
      set(await call("read"));
      fail(false);
    } catch {
      set(undefined);
      fail(true);
    }
  }
  useEffect(() => {
    let active = true;
    call("read")
      .then((r) => {
        if (active) set(r);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [ident, code]);
  const labels: Record<string, string> = {
    awaiting: l("Awaiting transfer", "ငွေလွှဲရန် စောင့်ဆိုင်းနေသည်"),
    pending: l("Pending verification", "စစ်ဆေးရန် စောင့်ဆိုင်းနေသည်"),
    rejected: l("Rejected", "ငြင်းပယ်ထားသည်"),
    resubmit: l("New proof requested", "အထောက်အထား ထပ်တင်ရန်"),
    paid: l("Paid", "ငွေရပြီး"),
    refund_review: l(
      "Cancelled · Check refund directly with the shop",
      "ပယ်ဖျက်ပြီး · ငွေပြန်အမ်းရန် ဆိုင်နှင့်စစ်ဆေးပါ",
    ),
    refunded: l("Refund recorded", "ငွေပြန်အမ်းပြီး"),
    no_transfer: l("No transfer received", "ငွေမရရှိပါ"),
    cancelled: l(
      "Cancelled · Contact shop if already transferred",
      "ပယ်ဖျက်ပြီး · ငွေလွှဲပြီးပါက ဆိုင်ကိုဆက်သွယ်ပါ",
    ),
  };
  async function act(op: string) {
    if (!record || busy) return;
    if (
      op !== "submit" &&
      !confirm(
        l(
          "Confirm this record after checking the actual transaction. No money is moved.",
          "ငွေလွှဲမှု အမှန်တကယ် စစ်ပြီးမှ အတည်ပြုပါ။ အက်ပ်မှ ငွေလွှဲမည်မဟုတ်ပါ။",
        ),
      )
    )
      return;
    lock(true);
    try {
      set(
        await call(op, {
          rev: record.rev,
          amount: record.amount,
          ...(op === "submit"
            ? { photo: await storeImage(photo, { ident, code, rev: record.rev }), reference }
            : {}),
        }),
      );
      image("");
      type("");
    } catch (error) {
      if (error instanceof Error && error.message === "MEDIA_FULL") {
        toast.error(
          l(
            "Receipt upload unavailable. Remove the screenshot and submit the reference only. Do not transfer again.",
            "ပြေစာပုံ မတင်နိုင်ပါ။ ပုံကိုဖယ်ပြီး ငွေလွှဲနံပါတ်သာ တင်ပါ။ ငွေထပ်မလွှဲပါနှင့်။",
          ),
        );
        return;
      }
      toast.error(
        l(
          "Not confirmed. Check status. Wait 30 seconds between submissions, up to five per order.",
          "အတည်မပြုနိုင်ပါ။ အခြေအနေစစ်ပါ။ စက္ကန့် ၃၀ ခြားပြီး ငါးကြိမ်အထိ တင်နိုင်သည်။",
        ),
      );
      await refresh();
    } finally {
      lock(false);
    }
  }
  if (failed)
    return staff ? null : (
      <Button type="button" variant="outline" onClick={refresh}>
        {t("checkout.payment")} · {t("common.retry")}
      </Button>
    );
  if (record === undefined) return null;
  if (!record)
    return staff ? null : <p>{t(pickup ? "checkout.pay_cod_pickup" : "checkout.pay_cod")}</p>;
  const r = record;
  const submit = !r.review && ["awaiting", "resubmit", "rejected"].includes(r.state);
  return (
    <fieldset disabled={busy} className={box}>
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <span>{r.method}</span>
        <span className="text-price">{formatMMK(r.amount, lang)}</span>
      </div>
      <p role="status" className="font-semibold">
        {labels[r.state]}
      </p>
      {!r.state.startsWith("refund") && !["cancelled", "no_transfer"].includes(r.state) && (
        <>
          <p>
            {r.holder} · <bdi>{r.account}</bdi>
          </p>
          <p>{r.note}</p>
        </>
      )}
      {submit && (
        <>
          <p>
            {l(
              "Transfer directly to this shop. Check the recipient and amount. If you already paid, do not send money again.",
              "ဆိုင်သို့ တိုက်ရိုက်ငွေလွှဲပါ။ အမည်နှင့် ပမာဏစစ်ပါ။ ငွေလွှဲပြီးပါက ထပ်မလွှဲပါနှင့်။",
            )}
          </p>
          {r.qr && <Picture scope={{ ident, code }} image={r.qr} label="QR" />}
          <label className="block">
            {l("Transfer reference (optional)", "ငွေလွှဲနံပါတ် (မထည့်လည်းရပါသည်)")}
            <Input maxLength={96} value={reference} onChange={(e) => type(e.target.value)} />
          </label>
          <Upload
            label={l("Receipt screenshot (optional)", "ပြေစာပုံ (မထည့်လည်းရပါသည်)")}
            value={photo}
            change={image}
          />
          <Button type="button" onClick={() => act("submit")}>
            {l("I transferred · Submit for review", "လွှဲပြီးပါပြီ · စစ်ဆေးရန် တင်မည်")}
          </Button>
        </>
      )}
      {r.reference && (
        <p>
          {l("Reference", "ငွေလွှဲနံပါတ်")} · {r.reference}
        </p>
      )}
      {r.photo && (
        <details>
          <summary className="cursor-pointer py-2">{l("Private receipt", "သီးသန့်ပြေစာ")}</summary>
          <Picture scope={{ ident, code }} image={r.photo} label={l("Receipt", "ပြေစာ")} />
        </details>
      )}
      {r.review && r.state === "pending" && (
        <>
          <p>
            {l(
              "Check the receiving account. A screenshot alone is insufficient.",
              "ငွေဝင်ကြောင်း အကောင့်တွင် စစ်ပါ။ ပြေစာပုံတစ်ခုတည်း မလုံလောက်ပါ။",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => act("paid")}>
              {l("Mark paid", "ငွေရပြီးဟု မှတ်ရန်")}
            </Button>
            <Button type="button" variant="outline" onClick={() => act("resubmit")}>
              {l("Request new proof", "ပြေစာ ထပ်တောင်းရန်")}
            </Button>
            <Button type="button" variant="outline" onClick={() => act("rejected")}>
              {l("Reject", "ငြင်းပယ်ရန်")}
            </Button>
          </div>
        </>
      )}
      {r.owner && r.state === "refund_review" && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => act("refunded")}>
            {l("Record external refund", "ငွေပြန်အမ်းပြီးမှတ်ရန်")}
          </Button>
          {!r.wasPaid && (
            <Button type="button" variant="outline" onClick={() => act("no_transfer")}>
              {labels["no_transfer"]}
            </Button>
          )}
        </div>
      )}
      <Button type="button" variant="outline" onClick={refresh}>
        {l("Refresh payment", "ငွေပေးချေမှု ပြန်စစ်ရန်")}
      </Button>
    </fieldset>
  );
}
