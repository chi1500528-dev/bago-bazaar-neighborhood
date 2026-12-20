import { useEffect, useState, useCallback, useRef } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RequireAuth, WorkspaceSwitcher } from "./shell";
import { useApp } from "@/lib/app-state";
import { translate, type TKey } from "@/lib/i18n/dict";
import { formatMMK, type OrderStatus } from "@/lib/domain/rules";
import { StaffTools } from "./staff-tools";
import { staffAccess, useStaffShops } from "@/lib/staff-access";

type Row = {
  order_no: number;
  status: OrderStatus;
  created_at: string;
  delivery_method: string;
  total: number;
  items: { name: string; quantity: number; amount: number }[] | null;
};

export function StaffPage({ slug }: { slug: string }) {
  const { session, t } = useApp();
  const shops = useStaffShops(session?.user.id, true);
  const selected = shops.data?.find((s) => s.slug === slug);
  useEffect(() => {
    if (session && selected && !shops.isFetching && !shops.isError) {
      try {
        localStorage.setItem("bm.lastStaff." + session.user.id, selected.membership);
      } catch {
        /* storage optional */
      }
    }
  }, [session, selected, shops.isFetching, shops.isError]);
  return (
    <main className="min-h-screen bg-page-canvas px-4 pb-16 pt-[calc(1.5rem+env(safe-area-inset-top))]">
      <RequireAuth>
        <div className="mx-auto max-w-4xl space-y-5">
          <header className="flex items-center justify-between gap-3">
            <div className="min-w-0 wrap-anywhere">
              <p className="text-sm font-medium text-primary">{t("staff.workspace")}</p>
              {selected && (
                <>
                  <h1 className="text-xl font-bold">{selected.shop}</h1>
                  <p className="text-sm text-muted-foreground">{selected.name}</p>
                </>
              )}
            </div>
            <WorkspaceSwitcher active="staff" staffSlug={slug} />
          </header>
          {shops.isPending ? (
            <p>{t("common.loading")}</p>
          ) : shops.isError ? (
            <Button onClick={() => void shops.refetch()}>{t("common.retry")}</Button>
          ) : selected ? (
            <StaffTools key={selected.membership} shop={selected} account={session?.user.id ?? ""}>
              <StaffOrders slug={slug} />
            </StaffTools>
          ) : (
            <p>{t("staff.noAccess")}</p>
          )}
        </div>
      </RequireAuth>
    </main>
  );
}
function StaffOrders({ slug }: { slug: string }) {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<Row[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<TKey>();
  const sequence = useRef(0);
  const load = useCallback(
    async (before?: number) => {
      const version = ++sequence.current;
      setBusy(true);
      setError(undefined);
      try {
        const data = await staffAccess<{ orders: boolean; rows: Row[] }>("orders", {
          slug,
          before,
        });
        if (version !== sequence.current) return;
        if (!data?.orders) {
          setRows([]);
          setMore(false);
          setError("staff.denied");
          return;
        }
        setRows((prev) => [...(before ? prev : []), ...data.rows.slice(0, 20)]);
        setMore(data.rows.length > 20);
      } catch {
        if (version === sequence.current) {
          setRows([]);
          setMore(false);
          setError("common.error");
        }
      } finally {
        if (version === sequence.current) setBusy(false);
      }
    },
    [slug],
  );
  useEffect(() => {
    void load();
    const resume = () => {
      if (document.hidden) {
        sequence.current++;
        setRows([]);
        setMore(false);
        setBusy(true);
      } else void load();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      sequence.current++;
      document.removeEventListener("visibilitychange", resume);
    };
  }, [load]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("merchant.orders")}</h2>
        <Button disabled={busy} variant="outline" onClick={() => load()}>
          <RefreshCw />
          {t("staff.refresh")}
        </Button>
      </div>
      {error ? (
        <p role="alert">{t(error)}</p>
      ) : busy ? (
        <p>{t("common.loading")}</p>
      ) : (
        !rows.length && <p>{t("orders.empty")}</p>
      )}
      {rows.map((o) => (
        <article className="surface space-y-3 p-4" key={o.order_no}>
          <div className="flex flex-wrap justify-between gap-2 font-semibold">
            <h3>{translate(lang, "orders.number", { n: o.order_no })}</h3>
            <span className="text-primary">{t(`status.${o.status}`)}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {new Date(o.created_at).toLocaleString(lang === "my" ? "my-MM" : "en-GB", {
              timeZone: "Asia/Yangon",
            })}{" "}
            · {t(o.delivery_method === "pickup" ? "orders.pickup" : "orders.delivery")}
          </p>
          <ul className="space-y-2 border-y py-3 text-sm">
            {o.items?.map((i, n) => (
              <li className="flex justify-between gap-3 wrap-anywhere" key={n}>
                <span>
                  {i.quantity} × {i.name}
                </span>
                <span>{formatMMK(i.amount, lang)}</span>
              </li>
            ))}
          </ul>
          <p className="text-right font-bold text-price">{formatMMK(o.total, lang)}</p>
        </article>
      ))}
      {more && (
        <Button disabled={busy} onClick={() => load(rows.at(-1)?.order_no)}>
          {t("common.more")}
        </Button>
      )}
    </>
  );
}
