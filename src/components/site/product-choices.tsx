import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { choices } from "@/lib/product-choices";
import { resolveSelection, type Base } from "@/lib/domain/product-choices";
import { useApp } from "@/lib/app-state";
import { formatMMK } from "@/lib/domain/rules";
import { Button } from "@/components/ui/button";

export function useProductChoices<T extends Base>(p: T | undefined, initial?: string) {
  const { lang, t } = useApp();
  const q = useQuery({
    queryKey: ["product-options", p?.id],
    enabled: !!p?.has_choices,
    queryFn: () => choices("get", p!.id),
  });
  const [state, set] = useState<{
    pid: string;
    id: string | null;
    addons: Record<string, number>;
  }>();
  if (!p?.has_choices) return { valid: true, view: p, controls: null };
  const c = q.data;
  if (!c)
    return {
      valid: false,
      view: p,
      controls: q.isError ? (
        <Button type="button" variant="outline" onClick={() => q.refetch()}>
          {t("common.retry")}
        </Button>
      ) : (
        <p>{t("common.loading")}</p>
      ),
    };
  const current =
    state?.pid === p.id
      ? state
      : { pid: p.id, id: initial ?? null, addons: {} as Record<string, number> };
  const { id, addons } = current;
  const result = resolveSelection(p, c, { version: c.version, variant: id, addons });
  const controls = (
    <div className="min-w-0 space-y-3 text-sm leading-relaxed">
      {c.variants.length > 0 && (
        <fieldset>
          <legend className="mb-1 font-semibold">{t("choice.select")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {c.variants.map((v) => (
              <button
                type="button"
                key={v.id}
                disabled={!v.stock}
                aria-pressed={id === v.id}
                className="min-h-11 max-w-full wrap-anywhere rounded-xl border px-3 py-1 text-start aria-pressed:border-primary aria-pressed:bg-primary/10 disabled:opacity-50 disabled:line-through"
                onClick={() => set({ ...current, id: v.id })}
              >
                {Object.entries(v.attrs)
                  .map(([k, a]) => k + " · " + a)
                  .join(" / ")}{" "}
                <span className="text-price">{formatMMK(v.price, lang)}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {c.groups.map((g, index) => {
        const count = g.ids.reduce((n, k) => n + (addons[k] ?? 0), 0);
        return (
          <fieldset key={index}>
            <legend className="font-semibold wrap-anywhere">
              {g.name} · {g.min === g.max ? g.min : g.min + "–" + g.max} ({count})
            </legend>
            {g.ids.map((k) => {
              const a = c.addons.find((x) => x.id === k);
              if (!a) return null;
              const n = addons[k] ?? 0;
              function step(d: number) {
                const next = { ...addons };
                if (g.max === 1) for (const key of g.ids) delete next[key];
                if (n + d > 0) next[k] = n + d;
                else delete next[k];
                set({ ...current, addons: next });
              }
              return (
                <div key={k} className="flex items-center gap-1 border-b border-hairline py-1">
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {a.name}{" "}
                    {a.price > 0 && <span className="text-price">+{formatMMK(a.price, lang)}</span>}
                    {(!a.enabled || a.stock === 0) && (
                      <small className="block">{t("product.out_of_stock")}</small>
                    )}
                  </span>
                  <Button
                    type="button"
                    className="size-11"
                    variant="outline"
                    aria-label={a.name + " −"}
                    disabled={!n}
                    onClick={() => step(-1)}
                  >
                    −
                  </Button>
                  {n}
                  <Button
                    type="button"
                    className="size-11"
                    variant="outline"
                    aria-label={a.name + " +"}
                    disabled={
                      !a.enabled ||
                      n >= (a.stock ?? 30) ||
                      (count >= g.max && (g.max !== 1 || n > 0))
                    }
                    onClick={() => step(1)}
                  >
                    +
                  </Button>
                </div>
              );
            })}
          </fieldset>
        );
      })}
    </div>
  );
  return { view: result.value, valid: result.valid, controls };
}

export function SaleOptions<T extends Base>({
  p,
  initial,
  add,
}: {
  p: T;
  initial: string | undefined;
  add: (product: T) => void;
}) {
  const { t, lang } = useApp();
  const { view, controls, valid } = useProductChoices(p, initial);
  return (
    <>
      {controls}
      <Button className="min-h-11 w-full" disabled={!valid} onClick={() => add(view!)}>
        {t("choice.add")} · {formatMMK(view!.price, lang)}
      </Button>
    </>
  );
}
