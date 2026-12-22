import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Tag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { promotionDestination } from "@/lib/domain/admin-content";
import {
  filterNotices,
  groupByDay,
  isUnread,
  markAllRead,
  markRead,
  type Notice,
  type NoticeKind,
} from "@/lib/domain/notifications";
import { useNotificationReads } from "@/lib/notification-read";
import { orderTime } from "@/lib/order-events";
import { AccountLayout } from "@/components/site/account-layout";
import { BackArrow, EmptyState, ErrorBox } from "@/components/site/bits";
import { RequireAuth } from "@/components/site/shell";
import { ShoppingIcon } from "@/components/site/shopping-icon";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/notifications")({
  // The chosen chip lives in the address so Back from an order returns to the same list.
  validateSearch: (search: Record<string, unknown>): { kind?: NoticeKind } => {
    const kind = search["kind"];
    return kind === "orders" || kind === "promotions" ? { kind } : {};
  },
  head: () => ({
    meta: [
      { name: "robots", content: "noindex,nofollow" },
      { title: "Notifications · Bago Market" },
      { name: "description", content: "Your order updates and current Bago Market promotions." },
      { property: "og:title", content: "Notifications · Bago Market" },
      { property: "og:description", content: "Order updates and promotions for your account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <Notifications />
    </RequireAuth>
  ),
});

type OrderNotice = Notice & {
  kind: "orders";
  orderId: string;
  orderNo: number;
  status: string;
  shop: string;
};
type PromoNotice = Notice & {
  kind: "promotions";
  title: string;
  text: string | null;
  href: string | undefined;
};
type Item = OrderNotice | PromoNotice;

function Notifications() {
  const { t, lang, pick, session } = useApp();
  const { kind } = Route.useSearch();
  const navigate = Route.useNavigate();
  const me = session?.user.id;
  const reads = useNotificationReads(me);
  // Real status changes of this customer's own orders only (never orders of a shop they run).
  const orders = useQuery({
    queryKey: ["notifications", "orders", me],
    enabled: !!me,
    queryFn: async (): Promise<OrderNotice[]> => {
      const { data, error } = await supabase
        .from("order_status_history")
        .select("id, status, created_at, orders!inner(id, order_no, customer_id, shops(name))")
        .eq("orders.customer_id", me!)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        key: "order:" + row.id,
        kind: "orders" as const,
        at: row.created_at,
        orderId: row.orders.id,
        orderNo: row.orders.order_no,
        status: row.status,
        shop: row.orders.shops?.name ?? "",
      }));
    },
  });
  // Only promotions that are published and running now (the database hides every other one).
  const promos = useQuery({
    queryKey: ["notifications", "promotions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("promotions")
        .select("id, title_my, title_en, subtitle_my, subtitle_en, link, starts_at")
        .eq("is_home_banner", false)
        .order("starts_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });
  const promoItems: PromoNotice[] = (promos.data ?? []).map((p) => ({
    key: "promo:" + p.id,
    kind: "promotions" as const,
    at: p.starts_at,
    title: pick(p.title_my, p.title_en),
    text: p.subtitle_my || p.subtitle_en ? pick(p.subtitle_my ?? "", p.subtitle_en ?? "") : null,
    href: promotionDestination(p.link ?? "") ?? undefined,
  }));
  const all: Item[] = [...(orders.data ?? []), ...promoItems];
  const shown = filterNotices(all, kind);
  const days = groupByDay(shown, Date.now());
  const loading = orders.isLoading || promos.isLoading;
  const failed = (kind !== "promotions" && orders.isError) || (kind !== "orders" && promos.isError);
  const unread = reads.ready && shown.some((item) => isUnread(reads.state, item));
  const chips: [NoticeKind | undefined, string][] = [
    [undefined, t("notif.all")],
    ["orders", t("notif.orders")],
    ["promotions", t("notif.promotions")],
  ];
  const card =
    "flex min-w-0 items-start gap-3 rounded-2xl border border-hairline bg-card px-3.5 py-3 text-left transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <AccountLayout>
      <div className="mx-auto w-full max-w-3xl space-y-3">
        <div className="flex min-w-0 items-center gap-1">
          <BackArrow to="/account" />
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold text-heading desk:text-xl">
            {t("feed.alerts")}
          </h1>
          <button
            type="button"
            disabled={!unread}
            onClick={() => reads.update((state) => markAllRead(state, shown))}
            className="min-h-11 shrink-0 rounded-full px-2 text-sm font-semibold text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground disabled:hover:bg-transparent"
          >
            {t("notif.mark_all")}
          </button>
        </div>
        <div role="group" aria-label={t("notif.filter")} className="flex flex-wrap gap-2">
          {chips.map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={kind === value}
              onClick={() =>
                void navigate({
                  to: ".",
                  search: value ? { kind: value } : {},
                  replace: true,
                  resetScroll: false,
                })
              }
              className={cn(
                "relative h-8 rounded-full border px-3.5 text-xs font-bold after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring",
                kind === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-hairline bg-card text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {loading ? (
          <p role="status" className="py-10 text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : failed ? (
          <ErrorBox
            onRetry={() => {
              void orders.refetch();
              void promos.refetch();
            }}
          />
        ) : !days.length ? (
          <EmptyState
            text={t(
              kind === "orders"
                ? "notif.empty_orders"
                : kind === "promotions"
                  ? "notif.empty_promotions"
                  : "notif.empty",
            )}
          />
        ) : (
          days.map((day) => (
            <section key={day.day} className="space-y-2">
              <h2 className="px-1 text-xs font-semibold text-muted-foreground">
                {day.label === "date"
                  ? new Date(day.day + "T12:00:00+06:30").toLocaleDateString(
                      lang === "my" ? "my-MM" : "en-GB",
                      { timeZone: "Asia/Yangon", dateStyle: "medium" },
                    )
                  : t(day.label === "today" ? "notif.today" : "notif.yesterday")}
              </h2>
              <ul className="space-y-2">
                {day.items.map((item) => {
                  const fresh = reads.ready && isUnread(reads.state, item);
                  const read = () => reads.update((state) => markRead(state, item));
                  const body = (
                    <>
                      <span className="mt-0.5 shrink-0 text-primary [&_svg]:size-5">
                        {item.kind === "orders" ? (
                          <ShoppingIcon name="orders" />
                        ) : (
                          <Tag aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold leading-relaxed text-heading">
                          {item.kind === "orders"
                            ? item.status === "pending"
                              ? t("notif.order_placed")
                              : t(`status.${item.status}` as "status.confirmed")
                            : item.title}
                        </span>
                        <span className="block break-words text-xs leading-relaxed text-muted-foreground">
                          {item.kind === "orders"
                            ? t("notif.order_line", { no: item.orderNo, shop: item.shop })
                            : item.text}
                        </span>
                        <time dateTime={item.at} className="block text-xs text-muted-foreground">
                          {orderTime(item.at, lang)}
                        </time>
                      </span>
                      {fresh && (
                        <span
                          role="img"
                          aria-label={t("notif.unread")}
                          className="mt-1.5 size-2.5 shrink-0 rounded-full bg-primary"
                        />
                      )}
                    </>
                  );
                  return (
                    <li key={item.key}>
                      {item.kind === "orders" ? (
                        <Link
                          to="/orders/$id"
                          params={{ id: item.orderId }}
                          onClick={read}
                          className={card}
                        >
                          {body}
                        </Link>
                      ) : item.href ? (
                        <a href={item.href} onClick={read} className={card}>
                          {body}
                        </a>
                      ) : (
                        <button type="button" onClick={read} className={cn(card, "w-full")}>
                          {body}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
        <p className="px-1 text-xs leading-relaxed text-muted-foreground">
          {t("notif.device_note")}
        </p>
      </div>
    </AccountLayout>
  );
}
