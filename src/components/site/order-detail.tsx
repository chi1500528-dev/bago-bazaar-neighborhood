import {PaymentPanel} from "./manual-payments"
import { ShopAvatar } from "./shop-identity";
import { ChatWithShop } from "./chat";
import { Link } from "@tanstack/react-router";
import { workspace, staffWrite, type StaffScope } from "@/lib/staff-workspace";
import { orderTime } from "@/lib/order-events";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
  customerCanCancel,
  customerStatus,
  errorKey,
  formatMMK,
  merchantNextStatuses,
  type OrderStatus,
} from "@/lib/domain/rules";
import { BackArrow, ErrorBox, MediaImg, StatusBadge } from "./bits";
import { useTownshipName } from "./cards";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function OrderDetail({
  id,
  as,
  staff,
  merchantShopId,
  onMutationStateChange,
  embedded = false,
  backToList = false,
  backFallback,
}: {
  id: string;
  as: "customer" | "merchant" | "admin";
  staff?: StaffScope | undefined;
  merchantShopId?: string;
  onMutationStateChange?: (busy: boolean) => void;
  /** Shown beside its list: no Back arrow, and the two info cards stack. */
  embedded?: boolean;
  /** Opened from the order list: Back returns to that list as it was. */
  backToList?: boolean;
  /** Where Back goes when there is no list to return to in this tab's history. */
  backFallback?: () => void;
}) {
  const { t, lang, session } = useApp();
  const qc = useQueryClient();
  const tw = useTownshipName();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const isCustomer = as === "customer";
  const isAdmin = as === "admin";
  const managed = isCustomer || isAdmin || !!merchantShopId;
  const userId = session?.user.id;
  const queryKey = isAdmin
    ? ["admin", userId, "order", id]
    : isCustomer
      ? ["order", id, userId]
      : merchantShopId
        ? [
            "order",
            id,
            userId,
            merchantShopId,
            ...(staff
              ? [staff.shop.membership, staff.shop.orders, staff.shop.tools.includes("manage")]
              : []),
          ]
        : ["order", id];
  const q = useQuery({
    queryKey,
    enabled: !managed || !!userId,
    // A customer's remembered copy can be minutes old; always re-read it on open.
    ...(isCustomer ? { refetchOnMount: "always" as const } : {}),
    queryFn: async () => {
      if (staff) return workspace<NonNullable<typeof data>>(staff, "detail", { id });
      let order = supabase
        .from("orders")
        .select(
          "*, shops(name, slug, logo_url, phone, address, pickup_info), order_items(*), order_status_history(*)",
        )
        .eq("id", id);
      if (isCustomer && userId) order = order.eq("customer_id", userId);
      else if (merchantShopId) order = order.eq("shop_id", merchantShopId);
      const request = order.maybeSingle();
      if (isAdmin && session) request.setHeader("Authorization", `Bearer ${session.access_token}`);
      const { data, error } = await request;
      if (error) throw error;
      return data;
    },
  });
  // Live sockets are blocked on many Myanmar networks; poll instead.
  useEffect(() => {
    if (isAdmin) return;
    const t = setInterval(() => qc.invalidateQueries({ queryKey: ["order", id] }), 10000);
    return () => clearInterval(t);
  }, [id, isAdmin, qc]);

  // A customer never sees a remembered status: nothing below renders until this screen has
  // read the order itself. Once it has, a later failed refresh keeps the confirmed order.
  const confirmedNow = q.isFetchedAfterMount && q.isSuccess;
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (confirmedNow) setConfirmed(true);
  }, [confirmedNow]);
  const unconfirmed = isCustomer && !!userId && !confirmed && !confirmedNow;

  if (q.isLoading || (unconfirmed && (q.isFetching || !q.isError)))
    return (
      <p role="status" className="py-10 text-center text-sm text-muted-foreground">
        {t("common.loading")}
      </p>
    );
  if (unconfirmed) return <ErrorBox onRetry={() => q.refetch()} />;
  const o = q.data as
    | (typeof q.data & {
        guest?: boolean;
        guest_contact?: { name: string; phone: string; address: string | null } | null;
      })
    | null;
  const contact = staff?.shop.tools.includes("manage") && !q.isError ? o?.guest_contact : null;
  if (managed && q.isError && !o) return <ErrorBox onRetry={() => q.refetch()} />;
  if (!o)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        {t(merchantShopId ? "orders.unavailable" : "auth.forbidden")}
      </p>
    );
  const status = o.status as OrderStatus;
  const next = !isCustomer
    ? merchantNextStatuses(status, o.delivery_method).filter(
        (x) => !staff || (staff.shop.tools.includes("manage") && x !== "cancelled"),
      )
    : customerCanCancel(status)
      ? (["cancelled"] as OrderStatus[])
      : [];
  const confirmCancel = managed && next.includes("cancelled");
  const disabled = busy || (managed && q.isError);

  const change = async (s: OrderStatus) => {
    if (submitting.current || (managed && (q.isError || !next.includes(s)))) return;
    submitting.current = true;
    setBusy(true);
    onMutationStateChange?.(true);
    try {
      if (staff) {
        await staffWrite(staff, "advance", { number: o.order_no, expected: o.status, status: s });
        return;
      }
      const request = supabase.rpc("update_order_status", {
        p_order_id: o.id,
        p_status: s,
      });
      if (isAdmin && session) request.setHeader("Authorization", `Bearer ${session.access_token}`);
      const { error } = await request;
      if (error) toast.error(t(errorKey(error.message)));
      else if (isAdmin) toast.success(t("admin.saved"));
      else if (!managed) void qc.invalidateQueries();
    } catch {
      toast.error(t("err.generic"));
    } finally {
      // Read back the authoritative status even if the response was interrupted.
      if (isCustomer) {
        await Promise.all([
          qc.invalidateQueries({ queryKey, exact: true }),
          qc.invalidateQueries({ queryKey: ["my-orders", userId] }),
          qc.invalidateQueries({ queryKey: ["my-order-counts", userId] }),
        ]);
      } else if (merchantShopId || isAdmin) {
        // A cancellation can change the order, Today counts, and available stock.
        await qc.invalidateQueries();
      }
      submitting.current = false;
      setBusy(false);
      onMutationStateChange?.(false);
    }
  };

  const history = [...(o.order_status_history ?? [])].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const isShop = as === "merchant";
  const cancelDialog = confirmCancel && (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button disabled={disabled} variant="outline" className={isShop ? "ml-auto" : undefined}>
          {t("orders.cancel")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("orders.cancel_title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("orders.number", { n: o.order_no })}
            {(merchantShopId || isAdmin) && <> · {t("orders.cancel_inventory")}</>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction disabled={disabled} onClick={() => void change("cancelled")}>
            {t("orders.cancel")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  const nextButtons = isCustomer
    ? []
    : next
        .filter((x) => x !== "cancelled" || !confirmCancel)
        .map((x) => (
          <Button
            key={x}
            disabled={disabled}
            variant={x === "cancelled" ? "outline" : "default"}
            onClick={() => change(x)}
          >
            {t((isShop && x !== "cancelled" ? `oa.${x}` : `status.${x}`) as "status.pending")}
          </Button>
        ));
  if (isCustomer) return <div className="space-y-3 py-3">
    <div className="flex flex-wrap items-center gap-2"><span className="hidden desk:block"><BackArrow to="/orders" history={backToList} {...(backFallback ? { fallback: backFallback } : {})} /></span><h1 className="min-w-0 flex-1 text-lg font-bold text-heading">{t("orders.number", { n: o.order_no })}</h1><StatusBadge status={customerStatus(status)} /></div>
    <p className="text-xs text-muted-foreground">{t("orders.placed_time")} · {orderTime(o.created_at, lang)}</p>
    <div className="grid items-start gap-3 desk:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3">
        <section className="rounded-2xl border border-hairline bg-card p-3"><div className="flex items-center gap-2"><ShopAvatar path={o.shops?.logo_url ?? null} /><div className="min-w-0 flex-1"><Link to="/shops/$slug" params={{ slug: o.shops?.slug ?? "" }} className="block wrap-anywhere text-[15px] font-semibold text-heading">{o.shops?.name}</Link></div><ChatWithShop orderNumber={o.order_no} shopId={o.shop_id} shopName={o.shops?.name ?? ""} compactOnPhone className="rounded-full text-primary" /></div></section>
        <section className="rounded-2xl border border-hairline bg-card p-3"><h2 className="mb-2 text-sm font-bold text-heading">{t("orders.items")}</h2><ul className="divide-y divide-hairline">{o.order_items.map(it => <li key={it.id} className="flex gap-2.5 py-2"><MediaImg path={it.image_url} alt={it.name} className="size-16 shrink-0 rounded-xl object-cover" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-heading">{it.name}</p><p className="mt-1 text-xs text-muted-foreground">{formatMMK(it.unit_price, lang)} × {it.quantity}</p><p className="mt-1 text-base font-bold tabular-nums text-price">{formatMMK(it.line_total, lang)}</p></div></li>)}</ul></section>
        <section className="rounded-2xl border border-hairline bg-card p-3"><h2 className="mb-3 text-sm font-bold text-heading">{t("orders.history")}</h2><ol className="space-y-3 border-l-2 border-primary-soft pl-3">{history.map(h => <li key={h.id} className="flex flex-wrap justify-between gap-1 text-sm"><span>{t(`status.${customerStatus(h.status)}` as "status.pending")}</span><time className="text-xs text-muted-foreground">{orderTime(h.created_at, lang)}</time></li>)}</ol></section>
      </div>
      <div className="min-w-0 space-y-3">
        <section className="rounded-2xl border border-hairline bg-card p-3 text-sm leading-relaxed"><h2 className="mb-2 font-bold text-heading">{t(o.delivery_method === "delivery" ? "checkout.delivery" : "checkout.pickup")}</h2><p>{o.recipient_name}</p><p>{t("orders.recipient_phone")} · {o.phone}</p>{o.delivery_method === "delivery" ? <p>{[o.address, tw(o.township_id)].filter(Boolean).join(", ")}</p> : <p>{[o.shops?.address, o.shops?.pickup_info].filter(Boolean).join(" · ")}</p>}{o.note && <p className="mt-2 whitespace-pre-line text-muted-foreground">{o.note}</p>}{o.shops?.phone && <a className="mt-2 inline-flex min-h-11 items-center text-primary underline" href={`tel:${o.shops.phone}`}>{t("orders.shop_phone")} · {o.shops.phone}</a>}</section>
        <section className="rounded-2xl border border-hairline bg-card p-3 text-sm"><PaymentPanel key={o.id+o.status} ident={o.id} pickup={o.delivery_method==="pickup"}/><div className="flex justify-between border-t border-hairline pt-3 font-bold"><span>{t("cart.total").replace(/\s*\(.*\)/, "")}</span><span className="text-price">{formatMMK(o.subtotal, lang)}</span></div></section>
        {cancelDialog}
      </div>
    </div>
  </div>;
  return (
    <div className="space-y-5">
      {managed && q.isError && <ErrorBox onRetry={() => q.refetch()} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isCustomer && !embedded && (
          <BackArrow
            to="/orders"
            history={backToList}
            {...(backFallback ? { fallback: backFallback } : {})}
          />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold">
            {t("orders.number", { n: o.order_no })}
            {(o.guest || o.customer_id === null) && " · " + t("guest.label")}
          </h1>
          {(!staff || staff.shop.orders) && (
            <>
              {" "}
              <p className="text-sm text-muted-foreground">
                {o.shops?.name} · {t("orders.placed_time")} · {orderTime(o.created_at, lang)}
              </p>
            </>
          )}
        </div>
        <StatusBadge status={status} />
      </div>
      {contact && (
        <section className="break-words rounded-xl bg-card p-3">
          <b>
            {t(o.delivery_method === "delivery" ? "shop.delivery" : "shop.pickup")} · {contact.name}
          </b>
          <a
            className="flex min-h-11 items-center text-primary underline"
            href={"tel:" + contact.phone.replace(/[^+0-9]/g, "")}
          >
            {contact.phone}
          </a>
          {contact.address && <p>{contact.address}</p>}
        </section>
      )}
      {isAdmin && next.length > 0 && (
        <p className="text-sm font-medium">{t("admin.order_actions")}</p>
      )}
      {isShop ? (
        (nextButtons.length > 0 || confirmCancel) && (
          <div className="flex flex-wrap items-center gap-2">
            {nextButtons}
            {cancelDialog}
          </div>
        )
      ) : (
        <>
          {cancelDialog}
          {nextButtons.length > 0 && <div className="flex flex-wrap gap-2">{nextButtons}</div>}
        </>
      )}
      {!isAdmin&&(!staff||staff.shop.orders)&&<PaymentPanel key={o.id+o.status} ident={o.id} pickup={o.delivery_method==="pickup"} staff={!!staff}/>}
      {(!staff || staff.shop.orders) && (
        <>
          <div className={embedded ? "grid gap-4 2xl:grid-cols-2" : "grid gap-4 md:grid-cols-2"}>
            <div
              className={
                isCustomer
                  ? "surface space-y-2 p-4 text-sm leading-relaxed shadow-marketplace"
                  : "space-y-2 border-t py-4 text-sm leading-relaxed"
              }
            >
              <p className="font-semibold">
                {t(o.delivery_method === "delivery" ? "checkout.delivery" : "checkout.pickup")}
              </p>
              {!staff && (
                <>
                  {isCustomer ? (
                    <>
                      <p>{o.recipient_name}</p>
                      <p>
                        {t("orders.recipient_phone")} · {o.phone}
                      </p>
                      {o.shops?.phone?.trim() && (
                        <a
                          href={`tel:${o.shops.phone.trim()}`}
                          className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
                        >
                          {t("orders.shop_phone")} · {o.shops.phone.trim()}
                        </a>
                      )}
                    </>
                  ) : (
                    <p>
                      {o.recipient_name} ·{" "}
                      <a href={`tel:${o.phone}`} className="hover:underline">
                        {o.phone}
                      </a>
                    </p>
                  )}
                  {o.delivery_method === "delivery" ? (
                    <p>{[o.address, tw(o.township_id)].filter(Boolean).join(", ")}</p>
                  ) : (
                    <p className="text-muted-foreground">
                      {[o.shops?.address, o.shops?.pickup_info].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {o.note && <p className="text-muted-foreground">“{o.note}”</p>}
                </>
              )}

            </div>
            <div
              className={
                isCustomer
                  ? "surface p-4 text-sm shadow-marketplace"
                  : "border-t py-4 text-sm"
              }
            >
              <p className="mb-2 font-semibold">{t("orders.history")}</p>
              <ol className="space-y-3 border-l-2 border-primary-soft pl-3">
                {history.map((h) => (
                  <li key={h.id} className="flex justify-between gap-3">
                    <span>{t(`status.${h.status}` as "status.pending")}</span>
                    <span className="text-xs text-muted-foreground">
                      {t("orders.status_time")} · {orderTime(h.created_at, lang)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <div className={isCustomer ? "surface p-4 shadow-marketplace" : "border-y py-4"}>
            <p className="mb-3 font-semibold">{t("orders.items")}</p>
            <ul className="divide-y">
              {o.order_items.map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-2 text-sm">
                  <MediaImg
                    path={it.image_url}
                    alt={it.name}
                    className="size-12 shrink-0 rounded"
                  />
                  <span className="flex-1">
                    {it.quantity} × {it.name}
                  </span>
                  <span className="tabular-nums">{formatMMK(it.line_total, lang)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span>{t("cart.subtotal")}</span>
                <span className="tabular-nums">{formatMMK(o.subtotal, lang)}</span>
              </div>
              {o.delivery_fee > 0 && (
                <div className="flex justify-between">
                  <span>{t("cart.delivery_fee")}</span>
                  <span className="tabular-nums">{formatMMK(o.delivery_fee, lang)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold">
                <span>{t("cart.total").replace(/\s*\(.*\)/, "")}</span>
                <span className="text-primary tabular-nums">{formatMMK(o.total, lang)}</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
