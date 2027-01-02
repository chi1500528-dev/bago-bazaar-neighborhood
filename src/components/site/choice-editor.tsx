import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/lib/app-state";
import { choices } from "@/lib/product-choices";
import { combinations, type Options, type Variant, type Extra } from "@/lib/domain/product-choices";

type Axis = { name: string; values: string };
export function ChoiceEditor({
  pid,
  shop,
  price,
  images,
}: {
  pid: string;
  shop: string;
  price: number;
  images: string[];
}) {
  const { t } = useApp();
  const client = useQueryClient();
  const [busy, pending] = useState(false);
  const [saved, remember] = useState<Options>();
  const [draft, set] = useState<Options>();
  const [axes, change] = useState<Axis[]>([]);
  const key = "bm.options." + shop;
  async function load() {
    if (busy || draft) return;
    pending(true);
    try {
      const config = await choices("edit", pid);
      remember(config);
      set(config);
      change(
        Object.keys(config.variants[0]?.attrs ?? {}).map((name) => ({
          name,
          values: [...new Set(config.variants.map((v) => v.attrs[name]))].join(", "),
        })),
      );
    } catch {
      toast.error(t("choice.invalid"));
    } finally {
      pending(false);
    }
  }
  if (!draft)
    return (
      <Button
        type="button"
        disabled={busy}
        variant="outline"
        className="min-h-11 w-full whitespace-normal"
        onClick={load}
      >
        {t(busy ? "common.loading" : "choice.title")}
      </Button>
    );
  const { variants, groups, addons } = draft;
  const fixed = !!saved?.variants.length;
  const patch = (fields: Partial<Options>) => set({ ...draft, ...fields });
  const invalid = () => { toast.error(t("choice.invalid")); };
  function generate() {
    const spec = Object.fromEntries(axes.map((x) => [x.name.trim(), x.values.split(/[,၊]/)]));
    const rows = combinations(spec);
    if (!rows.length || Object.keys(spec).length !== axes.length) return invalid();
    const next = rows.map(
      (attrs) =>
        variants.find(
          (v) =>
            Object.keys(attrs).length === Object.keys(v.attrs).length &&
            Object.entries(attrs).every(([k, s]) => v.attrs[k] === s),
        ) ?? { id: crypto.randomUUID(), attrs, price, stock: 0 },
    );
    if (saved?.variants.some((v) => !next.some((x) => x.id === v.id))) return invalid();
    patch({ variants: next });
  }
  async function save() {
    if (!draft || busy) return;
    pending(true);
    try {
      await choices("save", pid, {
        ...draft,
        addons: addons.filter(
          (a) =>
            groups.some((g) => g.ids.includes(a.id)) &&
            JSON.stringify(a) !== JSON.stringify(saved?.addons.find((x) => x.id === a.id)),
        ),
      });
      if (axes.length)
        try {
          localStorage.setItem(key, JSON.stringify(axes));
        } catch {
          /* Optional preset */
        }
      set(undefined);
      remember(undefined);
      void client.invalidateQueries({
        predicate: (q) =>
          [
            "product-options",
            "my-products",
            "pos-products",
            "product",
            "products",
            "home",
          ].includes(String(q.queryKey[0])),
      });
      toast.success(t("choice.saved"));
    } catch (e) {
      const message = String(e);
      toast.error(
        t(
          message.includes("DUPLICATE_CODE")
            ? "choice.duplicate"
            : message.includes("OPEN_ORDER")
              ? "choice.open"
              : "choice.invalid",
        ),
      );
    } finally {
      pending(false);
    }
  }
  const field = (
    label: string,
    value: string | null | undefined,
    fn: (s: string) => void,
    numeric = false,
    locked = false,
  ) => (
    <label className="block min-w-0 text-xs leading-relaxed">
      {label}
      <Input
        className="mt-1"
        disabled={locked}
        inputMode={numeric ? "numeric" : "text"}
        value={value ?? ""}
        onChange={(e) =>
          fn(numeric ? e.target.value.replace(/\D/g, "").slice(0, 9) : e.target.value)
        }
      />
    </label>
  );
  const num = (label: string, value: number | null | undefined, fn: (n: number) => void) =>
    field(label, value == null ? "" : String(value), (s) => fn(Number(s)), true);
  const cost = (value: number | null | undefined, fn: (n: number | null) => void) =>
    field(
      t("choice.cost"),
      value == null ? "" : String(value),
      (s) => fn(s ? Number(s) : null),
      true,
    );
  const tile = "grid min-w-0 grid-cols-2 gap-2 rounded-xl border border-hairline bg-card p-2";
  return (
    <fieldset
      disabled={busy}
      className="min-w-0 space-y-3 rounded-2xl bg-muted/40 p-2 text-sm leading-relaxed"
    >
      <h3 className="font-semibold">{t("choice.title")}</h3>
      <p className="text-muted-foreground">{t("choice.info")}</p>
      {axes.map((x, n) => {
        const update = (patch: Partial<Axis>) =>
          change(axes.map((a, i) => (n === i ? { ...a, ...patch } : a)));
        return (
          <div className="grid gap-2 sm:grid-cols-2" key={n}>
            {field(t("choice.attribute"), x.name, (name) => update({ name }), false, fixed)}
            {field(t("choice.values"), x.values, (values) => update({ values }))}
            {!fixed && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => change(axes.filter((a) => a !== x))}
              >
                {t("choice.remove")}
              </Button>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-1">
        {!fixed && axes.length < 4 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => change([...axes, { name: "", values: "" }])}
          >
            + {t("choice.attribute")}
          </Button>
        )}
        {!fixed && !axes.length && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              try {
                const a = JSON.parse(localStorage.getItem(key) ?? "null");
                if (
                  Array.isArray(a) &&
                  a.length &&
                  a.length <= 4 &&
                  a.every((x) => typeof x.name === "string" && typeof x.values === "string")
                )
                  change(a);
                else invalid();
              } catch {
                invalid();
              }
            }}
          >
            {t("choice.reuse")}
          </Button>
        )}
        {!!axes.length && (
          <Button type="button" variant="outline" onClick={generate}>
            {t("choice.generate")}
          </Button>
        )}
      </div>
      {variants.map((v) => {
        const update = (x: Partial<Variant>) =>
          patch({ variants: variants.map((b) => (b === v ? { ...v, ...x } : b)) });
        return (
          <div key={v.id} className={tile}>
            <strong className="col-span-2 wrap-anywhere">
              {Object.values(v.attrs).join(" · ")}
            </strong>
            {num(t("merchant.price"), v.price, (price) => update({ price }))}
            {num(t("merchant.stock"), v.stock, (stock) => update({ stock }))}
            {field(t("merchant.sku"), v.sku, (sku) => update({ sku }))}
            {field(t("merchant.barcode"), v.barcode, (barcode) => update({ barcode }))}
            {cost(v.cost, (cost) => update({ cost }))}
            <div className="flex flex-wrap items-end">
              {images.map((im, i) => (
                <Button
                  type="button"
                  key={i}
                  variant={im === v.image ? "default" : "outline"}
                  onClick={() => update({ image: im === v.image ? null : im })}
                >
                  {t("choice.photo")} {i + 1}
                </Button>
              ))}
            </div>
          </div>
        );
      })}
      <p className="text-muted-foreground">{t("choice.shared")}</p>
      {groups.map((g, n) => {
        const update = (fields: Partial<typeof g>, all = addons) =>
          patch({ groups: groups.map((b) => (b === g ? { ...g, ...fields } : b)), addons: all });
        return (
          <div key={n} className="space-y-2 border-t border-hairline pt-2">
            {field(t("choice.label"), g.name, (name) => update({ name }))}
            <div className="grid grid-cols-2 gap-2">
              {num(t("choice.min"), g.min, (min) => update({ min }))}
              {num(t("choice.max"), g.max, (max) => update({ max }))}
            </div>
            {addons
              .filter((a) => !groups.some((b) => b !== g && b.ids.includes(a.id)))
              .map((a) => {
                const active = g.ids.includes(a.id);
                const edit = (x: Partial<Extra>) =>
                  patch({ addons: addons.map((b) => (b === a ? { ...a, ...x } : b)) });
                return (
                  <div key={a.id}>
                    <label className="flex min-h-11 items-center gap-2 wrap-anywhere">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() =>
                          update({
                            ids: active ? g.ids.filter((id) => id !== a.id) : [...g.ids, a.id],
                          })
                        }
                      />
                      {a.name || t("choice.option")}
                    </label>
                    {active && (
                      <div className={tile}>
                        {field(t("choice.label"), a.name, (name) => edit({ name }))}
                        {num(t("merchant.price"), a.price, (price) => edit({ price }))}
                        {cost(a.cost, (cost) => edit({ cost }))}
                        {a.stock != null &&
                          num(t("merchant.stock"), a.stock, (stock) => edit({ stock }))}
                        <label>
                          <input
                            type="checkbox"
                            checked={a.enabled}
                            onChange={() => edit({ enabled: !a.enabled })}
                          />{" "}
                          {t("choice.enabled")}
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            disabled={!!a.revision}
                            checked={a.stock != null}
                            onChange={() => edit({ stock: a.stock === null ? 0 : null })}
                          />{" "}
                          {t("choice.track")}
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const id = crypto.randomUUID();
                update({ ids: [...g.ids, id] }, [
                  ...addons,
                  { id, name: "", price: 0, enabled: true, stock: null },
                ]);
              }}
            >
              + {t("choice.option")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => patch({ groups: groups.filter((b) => b !== g) })}
            >
              {t("choice.remove")}
            </Button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        disabled={groups.length >= 12}
        onClick={() => patch({ groups: [...groups, { name: "", min: 0, max: 1, ids: [] }] })}
      >
        + {t("choice.group")}
      </Button>
      <Button type="button" className="min-h-11 w-full whitespace-normal" onClick={save}>
        {t("choice.save")}
      </Button>
      <Button type="button" variant="ghost" onClick={() => set(undefined)}>
        {t("common.cancel")}
      </Button>
    </fieldset>
  );
}
