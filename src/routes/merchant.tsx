import { mapEmbed, mapLink, type PublicShopFields } from "@/lib/domain/shop-location";
import { ChatInbox } from "@/components/site/chat";
import { useUnreadCounts } from "@/lib/notify";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  MessageCircle,
  Package,
  Receipt,
  Settings2,
  Eye,
  Store,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  AlertTriangle,
  BarChart3,
  MoreHorizontal,
  Camera,
  Printer,
  Barcode,
  Link2,
  Menu,
  CalendarDays,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { siteUrl } from "@/lib/site";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { categoriesQuery, shopCategoriesQuery, townshipsQuery } from "@/lib/queries";
import {
  formatMMK,
  slugify,
  isLowStock,
  LOW_STOCK_AT,
  defaultMerchantOrderTab,
  merchantTabCounts,
  orderTabStatuses,
  type HistoryStatus,
  type MerchantOrderTab,
} from "@/lib/domain/rules";
import {
  HistoryStatusFilter,
  ORDER_SPLIT_QUERY,
  OrderCardBody,
  OrderPager,
  OrderTabs,
  orderCardClass,
  orderPaneClass,
} from "@/components/site/order-list";
import { useMediaQuery } from "@/hooks/use-media-query";
import { presetRange, rangeBounds } from "@/lib/domain/reports";
import { pos } from "@/lib/pos";
import { reports } from "@/lib/reports";
import { MediaImg, StatusBadge, EmptyState, ErrorBox, LoadingGrid } from "@/components/site/bits";
import { RequireAuth } from "@/components/site/shell";
import { ImageField } from "@/components/site/upload";
import { CsvImport, ImportHistory, TemplatePicker } from "@/components/site/product-import";
import {
  validateProduct,
  draftDescription,
  applyDraft,
  type DescDetails,
  type DraftLang,
} from "@/lib/domain/products";
import type { TKey } from "@/lib/i18n/dict";
import { OrderDetail } from "@/components/site/order-detail";
import { BarcodeScanner, type ScanOutcome } from "@/components/site/barcode-scanner";
import { BarcodeLabelDialog } from "@/components/site/barcode-label";
import { canPrintLabel, generateInternalBarcode, scanNeedsConfirm } from "@/lib/domain/barcode";
import { PosSell, StockHistory, confirmLeavePos } from "@/components/site/pos";
import {
  INVENTORY_FILTERS,
  INVENTORY_PAGE_SIZE,
  inventoryQuery,
  type InventoryFilter,
} from "@/lib/domain/pos-session";
import { StockActions } from "@/components/site/stock-actions";
import { MerchantReports } from "@/components/site/reports";
import { ReceiptSettingsCard } from "@/components/site/receipt-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Database } from "@/integrations/supabase/types";

type ShopRow = Database["public"]["Tables"]["shops"]["Row"] & PublicShopFields;
type ProductRow = Database["public"]["Tables"]["products"]["Row"];
type DraftState = { dirty: boolean; busy: boolean };
const emptyDraftState: DraftState = { dirty: false, busy: false };
const TABS = ["sell", "orders", "products", "reports", "chat", "shop"] as const;
type Tab = (typeof TABS)[number];
type OrderView = "today" | "pending";
type ReportChannel = "pos" | "mkt";
type MerchantSearch = { tab?: Tab; low?: boolean; orderView?: OrderView; channel?: ReportChannel };

/** Copies the shop's public address (never a My Shop address) for sharing. */
async function copyShopLink(
  slug: string,
  t: (key: "merchant.link_copied" | "merchant.link_copy_failed", vars?: { url: string }) => string,
) {
  const url = siteUrl(`/shops/${encodeURIComponent(slug)}`);
  try {
    await navigator.clipboard.writeText(url);
    toast.success(t("merchant.link_copied"));
  } catch {
    toast.error(t("merchant.link_copy_failed", { url }), { duration: 15000 });
  }
}

export const Route = createFileRoute("/merchant")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Shop dashboard · Bago Market" },
      {
        name: "description",
        content: "Open your shop, manage products and handle orders on Bago Market.",
      },
      { property: "og:title", content: "Sell on Bago Market" },
      {
        property: "og:description",
        content: "Open a shop and reach customers across Bago Region.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): MerchantSearch => ({
    tab: TABS.includes(s["tab"] as Tab) ? (s["tab"] as Tab) : "sell",
    ...(s["low"] === true || s["low"] === "1" || s["low"] === 1 ? { low: true } : {}),
    ...(s["tab"] === "orders" && (s["orderView"] === "today" || s["orderView"] === "pending")
      ? { orderView: s["orderView"] }
      : {}),
    ...(s["tab"] === "reports" && (s["channel"] === "pos" || s["channel"] === "mkt")
      ? { channel: s["channel"] }
      : {}),
  }),
  component: () => (
    <RequireAuth>
      <Merchant />
    </RequireAuth>
  ),
});

function Merchant() {
  const { session } = useApp();
  const uid = session?.user.id;
  return uid ? <MerchantWorkspace key={uid} uid={uid} /> : null;
}

function MerchantWorkspace({ uid }: { uid: string }) {
  const { t } = useApp();
  const shops = useQuery({
    queryKey: ["my-shops", uid],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shops")
        .select("*")
        .eq("owner_id", uid)
        .order("created_at");
      if (error) throw error;
      if (!data) throw new Error("Missing shop list");
      return data;
    },
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    try {
      setPicked(localStorage.getItem(`bm.shop.${uid}`));
    } catch {
      // Shop selection still works when the browser does not allow storage.
    }
  }, [uid]);
  const pick = (id: string) => {
    setPicked(id);
    setCreating(false);
    try {
      localStorage.setItem(`bm.shop.${uid}`, id);
    } catch {
      // This preference is optional for the current workspace.
    }
  };
  if (shops.isError) return <ErrorBox onRetry={() => void shops.refetch()} />;
  if (shops.isLoading)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  const list = shops.data ?? [];
  if (list.length === 0 || creating)
    return (
      <div className="mx-auto max-w-2xl py-6">
        {creating && (
          <button
            onClick={() => setCreating(false)}
            className="mb-3 text-sm text-muted-foreground hover:text-primary"
          >
            ← {t("nav.my_shop")}
          </button>
        )}
        <h1 className="text-xl font-bold">{t("merchant.create")}</h1>
        <p className="mb-5 text-sm text-muted-foreground">{t("merchant.create_sub")}</p>
        <ShopForm onCreated={(id) => pick(id)} />
      </div>
    );
  const s = list.find((x) => x.id === picked) ?? list[0]!;
  return <Dash key={s.id} s={s} shops={list} onPick={pick} onNew={() => setCreating(true)} />;
}

function ShopSwitcher({
  s,
  shops,
  onPick,
  onNew,
}: {
  s: ShopRow;
  shops: ShopRow[];
  onPick: (id: string) => void;
  onNew: () => void;
}) {
  const { t } = useApp();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {t("merchant.switch_shop")}
      </span>
      {shops.map((x) => (
        <button
          key={x.id}
          onClick={() => onPick(x.id)}
          aria-pressed={x.id === s.id}
          className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition ${x.id === s.id ? "border-primary bg-primary/10 font-medium text-primary" : "bg-card hover:border-primary/40"}`}
        >
          <span className="size-6 overflow-hidden rounded-full bg-muted">
            <MediaImg path={x.logo_url} alt="" className="size-full" />
          </span>
          {x.name}
        </button>
      ))}
      <button
        onClick={onNew}
        className="flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-sm text-muted-foreground hover:text-primary"
      >
        <Plus className="size-3.5" />
        {t("merchant.new_shop")}
      </button>
    </div>
  );
}

function TodaySummary({ shopId, unread }: { shopId: string; unread: number }) {
  const { t } = useApp();
  const q = useQuery({
    queryKey: ["shop-today", shopId],
    refetchInterval: 30000,
    queryFn: async () => {
      const { from, to } = rangeBounds(presetRange("today"));
      const [today, pending, prods] = await Promise.all([
        supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("shop_id", shopId)
          .neq("status", "cancelled")
          .gte("created_at", from.toISOString())
          .lt("created_at", to.toISOString()),
        supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("shop_id", shopId)
          .eq("status", "pending"),
        // Exact server count: 1–5 units, whether shown or hidden online.
        supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("shop_id", shopId)
          .gte("stock", 1)
          .lte("stock", LOW_STOCK_AT),
      ]);
      return {
        today: today.error ? null : today.count,
        pending: pending.error ? null : pending.count,
        low: prods.error ? null : prods.count,
      };
    },
  });
  const d = q.data;
  const money = useQuery({
    queryKey: ["shop-today-money", shopId],
    refetchInterval: 60000,
    queryFn: async () => {
      const range = presetRange("today");
      const [p, o] = await Promise.allSettled([
        pos.day(shopId, range.start),
        reports.orders(shopId, range),
      ]);
      const posStats = p.status === "fulfilled" && !p.value?.error ? p.value?.data : null;
      const onlineStats = o.status === "fulfilled" && !o.value?.error ? o.value?.data : null;
      return {
        pos:
          posStats && [posStats.revenue, posStats.count, posStats.voided].every(Number.isFinite)
            ? posStats
            : null,
        online:
          onlineStats &&
          [
            onlineStats.merchandise_subtotal,
            onlineStats.completed_count,
            onlineStats.delivery_fees,
          ].every(Number.isFinite)
            ? onlineStats
            : null,
      };
    },
  });
  const { lang } = useApp();
  const m = money.data;
  const cards = [
    {
      label: t("merchant.today_orders"),
      n: q.isError ? null : d?.today,
      search: { tab: "orders", orderView: "today" },
      icon: Receipt,
    },
    {
      label: t("merchant.pending_orders"),
      n: q.isError ? null : d?.pending,
      search: { tab: "orders", orderView: "pending" },
      icon: Receipt,
      hot: (d?.pending ?? 0) > 0,
    },
    {
      label: t("merchant.unread"),
      n: unread,
      search: { tab: "chat" },
      icon: MessageCircle,
      hot: unread > 0,
    },
    {
      label: t("merchant.low_stock"),
      sub: t("merchant.low_stock_hint"),
      n: q.isError ? null : d?.low,
      search: { tab: "products", low: true },
      icon: AlertTriangle,
      hot: (d?.low ?? 0) > 0,
    },
  ] satisfies {
    label: string;
    n: number | null | undefined;
    search: MerchantSearch;
    icon: typeof Receipt;
    hot?: boolean;
    sub?: string;
  }[];
  const posTotals = money.isError ? null : m?.pos;
  const onlineTotals = money.isError ? null : m?.online;
  const countsFailed = cards.some((card) => card.n === null);
  const totalsFailed = posTotals === null || onlineTotals === null;
  const unavailable = t("merchant.metric_unavailable");
  const mmk = (n: number | undefined) => (n == null ? "–" : formatMMK(n, lang));
  return (
    <section
      className="mb-4 rounded-2xl border border-border/70 bg-card p-3"
      aria-label={t("merchant.today")}
    >
      <h2 className="mb-3 text-sm font-semibold text-muted-foreground">{t("merchant.today")}</h2>
      <div className="grid grid-cols-2 gap-4 divide-x divide-border/70">
        <Link
          to="/merchant"
          search={{ tab: "reports", channel: "pos" }}
          className="min-w-0 hover:text-primary"
        >
          <p className="text-xs font-medium text-muted-foreground">{t("merchant.instore_today")}</p>
          <p className="mt-0.5 break-words text-lg font-semibold tabular-nums md:text-xl">
            {posTotals === null ? unavailable : mmk(posTotals?.revenue)}
          </p>
          {posTotals && (
            <p className="text-xs text-muted-foreground">
              {t("rep.pos_total")} · {t("rep.tickets", { n: posTotals.count })}
              {posTotals.voided > 0 ? ` · ${t("rep.voided_count")}: ${posTotals.voided}` : ""}
            </p>
          )}
        </Link>
        <Link
          to="/merchant"
          search={{ tab: "reports", channel: "mkt" }}
          className="min-w-0 pl-4 hover:text-primary"
        >
          <p className="text-xs font-medium text-muted-foreground">{t("merchant.online_today")}</p>
          <p className="mt-0.5 break-words text-lg font-semibold tabular-nums md:text-xl">
            {onlineTotals === null ? unavailable : mmk(onlineTotals?.merchandise_subtotal)}
          </p>
          {onlineTotals && (
            <p className="text-xs text-muted-foreground">
              {t("rep.subtotal")} · {t("rep.orders_n", { n: onlineTotals.completed_count })} ·{" "}
              {t("rep.fees")}: {mmk(onlineTotals.delivery_fees)}
            </p>
          )}
        </Link>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-border/70 pt-3">
        {cards.map((c) => (
          <Link
            key={c.label}
            to="/merchant"
            search={c.search}
            title={c.sub}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm transition hover:border-primary/40 ${
              c.hot ? "border-gold/60 bg-gold-soft/50" : "border-border/70"
            }`}
          >
            <c.icon className="size-4 text-primary" />
            <span className="font-semibold tabular-nums">
              {c.n === null ? unavailable : (c.n ?? "–")}
            </span>
            <span className="text-muted-foreground">{c.label}</span>
          </Link>
        ))}
      </div>
      {(countsFailed || totalsFailed) && (
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          disabled={q.isFetching || money.isFetching}
          onClick={() => {
            if (countsFailed) void q.refetch();
            if (totalsFailed) void money.refetch();
          }}
        >
          {t("common.retry")}
        </Button>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {t("merchant.channels_note")} {t("rep.tz_note")}
      </p>
    </section>
  );
}

function Dash({
  s,
  shops,
  onPick,
  onNew,
}: {
  s: ShopRow;
  shops: ShopRow[];
  onPick: (id: string) => void;
  onNew: () => void;
}) {
  const { t } = useApp();
  const { tab, orderView, channel, low } = Route.useSearch();
  const [shopDraft, setShopDraft] = useState(emptyDraftState);
  const [receiptDraft, setReceiptDraft] = useState(emptyDraftState);
  const canLeaveShop = () => {
    if (shopDraft.busy || receiptDraft.busy) {
      toast.error(t("merchant.shop_settings_saving"));
      return false;
    }
    if (
      (shopDraft.dirty || receiptDraft.dirty) &&
      !window.confirm(t("merchant.discard_shop_settings"))
    )
      return false;
    return confirmLeavePos(t);
  };
  const openShop = (id: string) => {
    if (id !== s.id && canLeaveShop()) onPick(id);
  };
  const openNew = () => {
    if (canLeaveShop()) onNew();
  };
  const alerts = useUnreadCounts(s.id);
  const tiles = [
    { id: "sell" as const, label: t("pos.tab"), sub: t("pos.tile"), icon: Store, n: 0 },
    {
      id: "orders" as const,
      label: t("merchant.orders"),
      sub: t("merchant.tile_orders"),
      icon: Receipt,
      n: alerts.newOrders,
    },
    {
      id: "chat" as const,
      label: t("chat.title"),
      sub: t("merchant.tile_chat"),
      icon: MessageCircle,
      n: alerts.shopMessages,
    },
    {
      id: "products" as const,
      label: t("merchant.products"),
      sub: t("merchant.tile_products"),
      icon: Package,
      n: 0,
    },
    { id: "reports" as const, label: t("rep.tab"), sub: t("rep.tile"), icon: BarChart3, n: 0 },
    {
      id: "shop" as const,
      label: t("merchant.shop"),
      sub: t("merchant.tile_shop"),
      icon: Settings2,
      n: 0,
    },
  ];
  const active: Tab = tab ?? "sell";
  const onSell = active === "sell";
  const shopActions = (
    <>
      {s.status === "approved" && (
        <DropdownMenuItem asChild className="min-h-11">
          <Link to="/shops/$slug" params={{ slug: s.slug }}>
            <Eye aria-hidden className="size-4" />
            {t("merchant.view_customer")}
          </Link>
        </DropdownMenuItem>
      )}
      {s.status === "approved" && (
        <DropdownMenuItem className="min-h-11" onSelect={() => copyShopLink(s.slug, t)}>
          <Link2 aria-hidden className="size-4" />
          {t("merchant.copy_link")}
        </DropdownMenuItem>
      )}
      {shops.length === 1 && (
        <DropdownMenuItem className="min-h-11" onSelect={openNew}>
          <Plus aria-hidden className="size-4" />
          {t("merchant.new_shop")}
        </DropdownMenuItem>
      )}
    </>
  );
  // Phone Counter POS: the other shop pages and actions fold into one menu so search sits near the top.
  const posMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="relative size-10 shrink-0 md:hidden"
          aria-label={t("pos.menu")}
        >
          <Menu aria-hidden />
          {tiles.some((x) => x.n > 0) && (
            <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-background bg-gold" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {TABS.map((id) => tiles.find((x) => x.id === id))
          .filter((x) => x !== undefined)
          .map((x) => (
            <DropdownMenuItem key={x.id} asChild className="min-h-11">
              <Link
                to="/merchant"
                search={{ tab: x.id }}
                aria-current={x.id === active ? "page" : undefined}
                className={x.id === active ? "font-semibold text-primary" : undefined}
              >
                <x.icon aria-hidden className="size-4" />
                <span className="min-w-0 flex-1">{x.label}</span>
                {x.n > 0 && (
                  <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
                    {x.n}
                  </span>
                )}
              </Link>
            </DropdownMenuItem>
          ))}
        <DropdownMenuSeparator />
        {shopActions}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <div className="mx-auto min-w-0 max-w-7xl py-4 md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:gap-5 md:py-6">
      <aside className="hidden md:block">
        <div className="merchant-sidebar surface sticky space-y-3 p-3 shadow-marketplace">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="size-10 shrink-0 overflow-hidden rounded-lg border bg-muted">
              <MediaImg path={s.logo_url} alt="" className="size-full" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{s.name}</p>
              <StatusBadge status={s.status} kind="shop" />
            </div>
          </div>
          <nav aria-label={t("nav.my_shop")} className="grid gap-0.5">
            {TABS.map((id) => tiles.find((x) => x.id === id))
              .filter((x) => x !== undefined)
              .map((x) => {
                const on = x.id === active;
                return (
                  <Link
                    key={x.id}
                    to="/merchant"
                    search={{ tab: x.id }}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition ${
                      on
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <x.icon className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{x.label}</span>
                    {x.n > 0 && (
                      <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
                        {x.n}
                      </span>
                    )}
                  </Link>
                );
              })}
          </nav>
          <div className="grid gap-1 border-t border-border/70 pt-2">
            {s.status === "approved" && (
              <Link
                to="/shops/$slug"
                params={{ slug: s.slug }}
                className="flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-sm hover:bg-muted"
              >
                <Eye className="size-4" />
                {t("merchant.view_customer")}
              </Link>
            )}
            {s.status === "approved" && (
              <button
                type="button"
                onClick={() => copyShopLink(s.slug, t)}
                className="flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-left text-sm hover:bg-muted"
              >
                <Link2 className="size-4" />
                {t("merchant.copy_link")}
              </button>
            )}
            {shops.length === 1 && (
              <button
                type="button"
                onClick={openNew}
                className="flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-left text-sm hover:bg-muted"
              >
                <Plus className="size-4" />
                {t("merchant.new_shop")}
              </button>
            )}
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        {shops.length > 1 && <ShopSwitcher s={s} shops={shops} onPick={openShop} onNew={openNew} />}
        <div
          className={`mb-4 flex-wrap items-center gap-3 border-b pb-4 md:hidden ${onSell ? "hidden" : "flex"}`}
        >
          <div className="size-14 shrink-0 overflow-hidden rounded-xl border bg-muted">
            <MediaImg path={s.logo_url} alt="" className="size-full" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("nav.my_shop")}
            </p>
            <h1 className="wrap-anywhere font-display text-xl font-semibold md:text-2xl">
              {s.name}
            </h1>
            <div className="mt-1">
              <StatusBadge status={s.status} kind="shop" />
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={t("merchant.more_actions")}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">{shopActions}</DropdownMenuContent>
          </DropdownMenu>
        </div>
        {s.status === "pending" && (
          <p className="mb-4 rounded-md bg-gold-soft p-3 text-sm text-gold-foreground">
            {t("merchant.pending_note")}
          </p>
        )}
        <nav
          aria-label={t("nav.my_shop")}
          className={`merchant-tabs sticky z-20 mb-4 min-w-0 border-b border-hairline bg-page-canvas md:hidden ${onSell ? "hidden" : ""} ${active === "products" ? "merchant-tabs-unpinned" : ""}`}
        >
          <div className="grid grid-cols-3 gap-1 py-2">
            {TABS.map((id) => tiles.find((x) => x.id === id))
              .filter((x) => x !== undefined)
              .map((x) => {
                const on = x.id === active;
                return (
                  <Link
                    key={x.id}
                    to="/merchant"
                    search={{ tab: x.id }}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-xs font-medium leading-snug transition ${
                      on
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      <x.icon aria-hidden className="size-4" />
                      {x.n > 0 && (
                        <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
                          {x.n}
                        </span>
                      )}
                    </span>
                    <span className="max-w-full wrap-anywhere">{x.label}</span>
                  </Link>
                );
              })}
          </div>
        </nav>
        {onSell && (
          <div className="pos-page flex min-w-0 flex-col gap-5">
            <PosSell shopId={s.id} lead={posMenu} caption={s.name} />
            <TodaySummary shopId={s.id} unread={alerts.shopMessages} />
          </div>
        )}
        {active === "orders" && (
          <MerchantOrders
            key={orderView ?? "default"}
            shopId={s.id}
            initialView={orderView ?? null}
          />
        )}
        {active === "chat" && <ChatInbox side="shop" shopId={s.id} />}
        {active === "products" && (
          <MerchantProducts
            key={low ? "low" : "all"}
            shop={s}
            initialFilter={low ? "low" : "all"}
          />
        )}
        {active === "reports" && (
          <MerchantReports
            key={channel ?? "default"}
            shopId={s.id}
            initialChannel={channel ?? "pos"}
          />
        )}
        {active === "shop" && (
          <div className="space-y-6">
            <ShopForm shop={s} onDraftState={setShopDraft} />
            <ReceiptSettingsCard shopId={s.id} shop={s} onDraftState={setReceiptDraft} />
          </div>
        )}
      </div>
    </div>
  );
}

function shopFields(shop?: ShopRow) {
  return {
    name: shop?.name ?? "",
    description: shop?.description ?? "",
    category_id: shop?.category_id ?? "",
    township_id: shop?.township_id ?? "",
    address: shop?.address ?? "",
    phone: shop?.phone ?? "",
    opening_hours: shop?.opening_hours ?? "",
    offers_delivery: shop?.offers_delivery ?? true,
    offers_pickup: shop?.offers_pickup ?? true,
    public_delivery_note: shop?.public_delivery_note ?? "",
    public_pickup_note: shop?.public_pickup_note ?? "",
    maps_embed_url: shop?.maps_embed_url ?? "",
    maps_open_url: shop?.maps_open_url ?? "",
    delivery_note: shop?.delivery_note ?? "",
    pickup_info: shop?.pickup_info ?? "",
    logo: shop?.logo_url ? [shop.logo_url] : [],
    cover: shop?.cover_url ? [shop.cover_url] : [],
  };
}

function ShopForm({
  shop,
  onCreated,
  onDraftState,
}: {
  shop?: ShopRow;
  onCreated?: (id: string) => void;
  onDraftState?: (state: DraftState) => void;
}) {
  const { t, pick, session } = useApp();
  const qc = useQueryClient();
  const cats = useQuery(categoriesQuery);
  const towns = useQuery(townshipsQuery);
  const [draft, setF] = useState<ReturnType<typeof shopFields>>();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const publicFields =
    !!shop &&
    ["public_delivery_note", "public_pickup_note", "maps_embed_url", "maps_open_url"].every(
      (key) => key in shop,
    );
  const base = shopFields(shop);
  const f = { ...base, ...draft };
  if (!shop && !f.township_id) f.township_id = towns.data?.find((x) => x.slug === "bago")?.id ?? "";
  const dirty = !!shop && !!draft && JSON.stringify(draft) !== JSON.stringify(base);
  useEffect(() => {
    onDraftState?.({ dirty, busy });
  }, [busy, dirty, onDraftState]);
  useEffect(() => () => onDraftState?.(emptyDraftState), [onDraftState]);
  const save = async () => {
    if (!session || submitting.current) return;
    if (!f.name.trim()) {
      toast.error(`${t("merchant.shop_name")}: ${t("checkout.required")}`);
      return;
    }
    const embed = mapEmbed(f.maps_embed_url);
    const link = mapLink(f.maps_open_url);
    if (
      publicFields &&
      ((f.maps_embed_url.trim() && !embed) || (f.maps_open_url.trim() && (!link || !embed)))
    ) {
      toast.error(t("shop.map_error"));
      return;
    }
    if (!f.offers_delivery && !f.offers_pickup) {
      toast.error(t("err.METHOD_UNAVAILABLE"));
      return;
    }
    submitting.current = true;
    setBusy(true);
    // The generated client still describes the pre-migration table. Only send
    // optional fields when the owner query actually returned those columns.
    const payload = {
      name: f.name.trim(),
      description: f.description || null,
      category_id: f.category_id || null,
      township_id: f.township_id || null,
      address: f.address || null,
      phone: f.phone || null,
      opening_hours: f.opening_hours || null,
      offers_delivery: f.offers_delivery,
      offers_pickup: f.offers_pickup,
      delivery_fee: shop?.delivery_fee ?? 0,
      ...(publicFields
        ? ({
            public_delivery_note: f.public_delivery_note.trim() || null,
            public_pickup_note: f.public_pickup_note.trim() || null,
            maps_embed_url: embed,
            maps_open_url: link,
          } satisfies Required<PublicShopFields>)
        : {}),
      delivery_note: f.delivery_note || null,
      pickup_info: f.pickup_info || null,
      is_food:
        shop && f.category_id === base.category_id
          ? shop.is_food
          : top.find((c) => c.id === f.category_id)?.slug === "food",
      logo_url: f.logo[0] ?? null,
      cover_url: f.cover[0] ?? null,
    };
    const changes: Database["public"]["Tables"]["shops"]["Update"] = payload;
    try {
      const auth = `Bearer ${session.access_token}`;
      const result = shop
        ? await supabase
            .from("shops")
            .update(
              payload.name !== shop.name ? { ...changes, slug: slugify(payload.name) } : changes,
            )
            .eq("id", shop.id)
            .eq("owner_id", session.user.id)
            .setHeader("Authorization", auth)
            .select("id")
            .maybeSingle()
        : await supabase
            .from("shops")
            .insert({
              ...changes,
              name: payload.name,
              owner_id: session.user.id,
              slug: slugify(f.name),
            })
            .setHeader("Authorization", auth)
            .select("id")
            .single();
      if (result.error || !result.data || (shop && result.data.id !== shop.id)) {
        if (mounted.current) toast.error(t("err.generic"));
        return;
      }
      await qc.invalidateQueries();
      if (!mounted.current) return;
      setF(undefined);
      toast.success(t("account.saved"));
      if (!shop) onCreated?.(result.data.id);
    } catch {
      if (mounted.current) toast.error(t("err.generic"));
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const top = (cats.data ?? []).filter((c) => !c.parent_id);
  const sel =
    "h-11 w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring";
  const section = "min-w-0 rounded-2xl border border-border/70 bg-card p-4 shadow-xs sm:p-5";
  const heading = "mb-4 text-base font-semibold leading-relaxed text-heading";
  const field = "min-w-0 space-y-1.5";
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <section className={section}>
        <h2 className={heading}>{t("merchant.sec_details")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={`${field} sm:col-span-2`}>
            <Label>{t("merchant.shop_name")}</Label>
            <Input
              className="h-11 rounded-xl"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </div>
          <div className={`${field} sm:col-span-2`}>
            <Label>{t("merchant.description")}</Label>
            <Textarea
              rows={3}
              className="rounded-xl leading-relaxed"
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          </div>
          <div className={field}>
            <Label>{t("merchant.category")}</Label>
            <select
              className={sel}
              value={f.category_id}
              onChange={(e) => setF({ ...f, category_id: e.target.value })}
            >
              <option value="">—</option>
              {top.map((c) => (
                <option key={c.id} value={c.id}>
                  {pick(c.name_my, c.name_en)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>
      <section className={section}>
        <h2 className={heading}>{t("merchant.sec_location")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={field}>
            <Label>{t("nav.township")}</Label>
            <select
              className={sel}
              value={f.township_id}
              onChange={(e) => setF({ ...f, township_id: e.target.value })}
            >
              <option value="">—</option>
              {towns.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {pick(c.name_my, c.name_en)}
                </option>
              ))}
            </select>
          </div>
          <div className={field}>
            <Label>{t("shop.phone")}</Label>
            <Input
              type="tel"
              className="h-11 rounded-xl"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </div>
          <div className={`${field} sm:col-span-2`}>
            <Label>{t("shop.address")}</Label>
            <Input
              className="h-11 rounded-xl"
              value={f.address}
              onChange={(e) => setF({ ...f, address: e.target.value })}
            />
          </div>
          <div className={`${field} sm:col-span-2`}>
            <Label>{t("shop.hours")}</Label>
            <HoursPicker
              value={f.opening_hours}
              onChange={(v) => setF({ ...f, opening_hours: v })}
            />
          </div>
        </div>
      </section>
      <section className={section}>
        <h2 className={heading}>{t("merchant.sec_fulfilment")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border/70 bg-background px-3 text-sm">
            <span className="min-w-0">{t("shop.delivery")}</span>
            <Switch
              className="shrink-0"
              checked={f.offers_delivery}
              onCheckedChange={(v) => setF({ ...f, offers_delivery: v })}
            />
          </label>
          <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border/70 bg-background px-3 text-sm">
            <span className="min-w-0">{t("shop.pickup")}</span>
            <Switch
              className="shrink-0"
              checked={f.offers_pickup}
              onCheckedChange={(v) => setF({ ...f, offers_pickup: v })}
            />
          </label>
          {publicFields && (
            <>
              {(["public_delivery_note", "public_pickup_note"] as const).map((key) => (
                <div className={field} key={key}>
                  <Label htmlFor={key}>
                    {t(
                      key === "public_delivery_note"
                        ? "shop.public_delivery"
                        : "shop.public_pickup",
                    )}
                  </Label>
                  <Textarea
                    id={key}
                    value={f[key]}
                    onChange={(e) => setF({ ...f, [key]: e.target.value })}
                  />
                </div>
              ))}
            </>
          )}
          {f.offers_pickup && (
            <div className={`${field} sm:col-span-2`}>
              <Label>{t("merchant.pickup_info")}</Label>
              <Input
                className="h-11 rounded-xl"
                value={f.pickup_info}
                onChange={(e) => setF({ ...f, pickup_info: e.target.value })}
              />
            </div>
          )}
        </div>
      </section>
      {publicFields && (
        <section className={section}>
          <h2 className={heading}>{t("shop.location")}</h2>
          <p className="text-sm text-muted-foreground">{t("shop.map_help")}</p>
          <div className={field}>
            <Label htmlFor="embed">{t("shop.map_embed")}</Label>
            <Textarea
              id="embed"
              value={f.maps_embed_url}
              onChange={(e) => setF({ ...f, maps_embed_url: e.target.value })}
              onBlur={() => {
                const url = mapEmbed(f.maps_embed_url);
                if (url && url !== f.maps_embed_url) setF({ ...f, maps_embed_url: url });
              }}
            />
          </div>
          <div className={field}>
            <Label htmlFor="map-link">{t("shop.map_link")}</Label>
            <Input
              type="url"
              id="map-link"
              value={f.maps_open_url}
              onChange={(e) => setF({ ...f, maps_open_url: e.target.value })}
            />
          </div>
        </section>
      )}
      <section className={section}>
        <h2 className={heading}>{t("merchant.sec_images")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <ImageField
            label={t("merchant.logo")}
            value={f.logo}
            onChange={(v) => setF({ ...f, logo: v })}
          />
          <ImageField
            label={t("merchant.cover")}
            value={f.cover}
            onChange={(v) => setF({ ...f, cover: v })}
          />
        </div>
      </section>
      <div className="shop-save-bar sticky z-30 flex items-center justify-end gap-3 rounded-2xl border border-border/70 bg-card/95 p-3 shadow-sm backdrop-blur-sm">
        {dirty && (
          <span className="min-w-0 flex-1 text-xs text-gold-foreground">
            {t("merchant.unsaved")}
          </span>
        )}
        <Button className="h-11 min-w-32 rounded-xl" onClick={save} disabled={busy}>
          {busy ? t("common.loading") : shop ? t("common.save") : t("merchant.create")}
        </Button>
      </div>
    </fieldset>
  );
}

function MerchantProducts({
  shop,
  initialFilter,
}: {
  shop: ShopRow;
  initialFilter: InventoryFilter;
}) {
  const { t, lang } = useApp();
  const [editing, setEditing] = useState<ProductRow | "new" | null>(null);
  const [mode, setMode] = useState<"csv" | "tpl" | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InventoryFilter>(initialFilter);
  const [page, setPage] = useState(0);
  const term = search.trim();
  // Server-side, shop-scoped page with deterministic order; keyed under ["my-products", shopId] so existing invalidations refresh it.
  const q = useQuery({
    queryKey: ["my-products", shop.id, "page", filter, term, page],
    queryFn: async ({ signal }) => {
      const f = inventoryQuery(filter, page);
      const matchingProducts = (head = false) => {
        let rows = supabase
          .from("products")
          .select("*", { count: "exact", head })
          .eq("shop_id", shop.id);
        if (f.stock && "gte" in f.stock) rows = rows.gte("stock", f.stock.gte);
        if (f.stock) rows = rows.lte("stock", f.stock.lte);
        if (f.active !== null) rows = rows.eq("is_active", f.active);
        if (term) {
          const like = `%${term.replace(/[%_,()]/g, " ")}%`;
          rows = rows.or(`name.ilike.${like},sku.ilike.${like},barcode.ilike.${like}`);
        }
        return rows;
      };
      const { data, error, count } = await matchingProducts()
        .order(filter === "low" ? "stock" : "created_at", { ascending: filter === "low" })
        .order("id")
        .range(f.from, f.to)
        .abortSignal(signal);
      if (error?.code === "PGRST103" && page > 0) {
        const recount = await matchingProducts(true).abortSignal(signal);
        if (recount.error) throw recount.error;
        if (recount.count !== null && recount.count <= f.from)
          return { rows: [], count: recount.count };
      }
      if (error) throw error;
      if (count === null) throw new Error("Missing inventory count");
      return { rows: data ?? [], count };
    },
  });
  const pages = Math.max(1, Math.ceil((q.data?.count ?? 0) / INVENTORY_PAGE_SIZE));
  const pageOutOfRange = !!q.data && page >= pages;
  useEffect(() => {
    if (pageOutOfRange) setPage(pages - 1);
  }, [pageOutOfRange, pages]);
  const filterLabel: Record<InventoryFilter, string> = {
    all: t("merchant.all"),
    low: t("inv.low", { max: LOW_STOCK_AT }),
    out: t("inv.out"),
    active: t("inv.active"),
    hidden: t("inv.hidden"),
  };
  return (
    <div>
      <ShopCategories shopId={shop.id} />
      <ImportHistory shopId={shop.id} />
      <p className="mb-2 text-sm font-semibold">{t("merchant.add_products")}</p>
      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button className="h-11" onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          {t("merchant.add_one")}
        </Button>
        <Button className="h-11" variant="outline" onClick={() => setMode("tpl")}>
          {t("merchant.from_catalog")}
        </Button>
        <Button className="h-11" variant="outline" onClick={() => setMode("csv")}>
          {t("merchant.import_csv")}
        </Button>
      </div>
      <div className="sticky-controls mb-2 space-y-2">
        <Input
          className="h-11"
          aria-label={t("merchant.search_products")}
          placeholder={t("merchant.search_products")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <div
          role="group"
          aria-label={t("filter.title")}
          className="storefront-scroll flex gap-2 overflow-x-auto overscroll-x-contain md:flex-wrap"
        >
          {INVENTORY_FILTERS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={filter === v}
              onClick={() => {
                setFilter(v);
                setPage(0);
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-sm ${filter === v ? "border-primary bg-primary/10 font-medium text-primary" : "bg-card"}`}
            >
              {filterLabel[v]}
            </button>
          ))}
        </div>
      </div>
      {q.isError ? (
        <ErrorBox onRetry={() => q.refetch()} />
      ) : q.isLoading || pageOutOfRange ? (
        <LoadingGrid />
      ) : (q.data?.rows ?? []).length === 0 ? (
        <EmptyState text={t("product.empty")} />
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground">
            {t("inv.count", { n: q.data!.count })}
          </p>
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
            <div className="inventory-row hidden border-b bg-muted/60 px-3 py-2 text-xs font-semibold text-muted-foreground md:grid">
              <span>{t("merchant.products")}</span>
              <span>{t("merchant.price")}</span>
              <span>{t("merchant.stock")}</span>
              <span>{t("inv.online")}</span>
              <span />
            </div>
            <ul className="divide-y">
              {q.data!.rows.map((p) => (
                <li key={p.id} className="px-3 py-2.5">
                  <div className="inventory-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MediaImg
                        path={p.images[0]}
                        alt={p.name}
                        className="size-11 shrink-0 rounded-lg border border-border/70 bg-card"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {p.sku || p.barcode || ""}
                          <span className="md:hidden">
                            {p.sku || p.barcode ? " · " : ""}
                            {formatMMK(p.sale_price ?? p.price, lang)} ·{" "}
                            {p.is_active ? t("common.active") : t("merchant.hidden")}
                          </span>
                        </p>
                        {p.is_active && p.price <= 0 && (
                          <p className="text-xs text-destructive">{t("merchant.zero_notice")}</p>
                        )}
                      </div>
                    </div>
                    <span className="hidden text-sm font-medium tabular-nums md:block">
                      {formatMMK(p.sale_price ?? p.price, lang)}
                    </span>
                    <span
                      className={`w-fit rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
                        p.stock <= 0
                          ? "bg-destructive/10 text-destructive"
                          : isLowStock(p)
                            ? "bg-gold-soft text-gold-foreground"
                            : "bg-primary-soft text-primary"
                      }`}
                    >
                      <span className="md:hidden">{t("merchant.stock")}: </span>
                      {p.stock}
                    </span>
                    <span className="hidden text-sm md:block">
                      {p.is_active ? t("common.active") : t("merchant.hidden")}
                    </span>
                    <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1 md:justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-10"
                        onClick={() => setEditing(p)}
                      >
                        {t("common.edit")}
                      </Button>
                      <StockActions shopId={shop.id} product={p} compact />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {pages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <Button
                variant="outline"
                className="min-h-11"
                disabled={page === 0 || q.isFetching}
                onClick={() => setPage(page - 1)}
              >
                {t("inv.prev")}
              </Button>
              <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
                {t("inv.page", { n: page + 1, total: pages })}
              </span>
              <Button
                variant="outline"
                className="min-h-11"
                disabled={page + 1 >= pages || q.isFetching}
                onClick={() => setPage(page + 1)}
              >
                {t("inv.next")}
              </Button>
            </div>
          )}
        </>
      )}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("merchant.new_product") : t("common.edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <ProductForm
              shopId={shop.id}
              product={editing === "new" ? undefined : editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!mode} onOpenChange={(o) => !o && !csvBusy && setMode(null)}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === "csv" ? t("imp.title") : t("tpl.title")}</DialogTitle>
          </DialogHeader>
          {mode === "csv" && (
            <CsvImport
              key={shop.id}
              shopId={shop.id}
              onDone={() => setMode(null)}
              onBusyChange={setCsvBusy}
            />
          )}
          {mode === "tpl" && <TemplatePicker shopId={shop.id} onDone={() => setMode(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProductForm({
  shopId,
  product,
  onDone,
}: {
  shopId: string;
  product?: ProductRow | undefined;
  onDone: () => void;
}) {
  const { t, pick, lang } = useApp();
  const [draftLang, setDraftLang] = useState<DraftLang>(lang);
  const qc = useQueryClient();
  const cats = useQuery(categoriesQuery);
  const [f, setF] = useState({
    name: product?.name ?? "",
    description: product?.description ?? "",
    category_id: product?.category_id ?? "",
    price: String(product?.price ?? ""),
    sale_price: product?.sale_price != null ? String(product.sale_price) : "",
    shop_category_id: product?.shop_category_id ?? "",
    stock: String(product?.stock ?? 0),
    is_active: product?.is_active ?? true,
    images: product?.images ?? [],
    sku: product?.sku ?? "",
    barcode: product?.barcode ?? "",
  });
  const [details, setDetails] = useState<DescDetails>({});
  const live = useQuery({
    queryKey: ["my-products", shopId, "one", product?.id],
    enabled: !!product,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("stock")
        .eq("id", product!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const liveStock = live.data?.stock;
  const [showDesc, setShowDesc] = useState(false);
  const errs = validateProduct(f);
  const [busy, setBusy] = useState(false);
  const all = cats.data ?? [];
  const own = useQuery(shopCategoriesQuery(shopId));
  const save = async () => {
    if (errs.length) {
      toast.error(t(`pe.${errs[0]}` as TKey));
      return;
    }
    setBusy(true);
    const payload = {
      name: f.name.trim(),
      description: f.description || null,
      category_id: f.category_id || null,
      shop_category_id: f.shop_category_id || null,
      price: Number(f.price),
      sale_price: f.sale_price ? Number(f.sale_price) : null,
      ...(product ? {} : { stock: Number(f.stock) || 0 }),
      is_active: f.is_active,
      images: f.images,
      sku: f.sku.trim() || null,
      barcode: f.barcode.trim() || null,
    };
    const { error } = product
      ? await supabase.from("products").update(payload).eq("id", product.id)
      : await supabase.from("products").insert({ ...payload, shop_id: shopId });
    setBusy(false);
    if (error) {
      const m = error.message ?? "";
      toast.error(
        error.code === "23505"
          ? t("pe.code_taken")
          : m.includes("INVALID_SALE_PRICE")
            ? t("pe.sale_invalid")
            : m.includes("ZERO_PRICE_ACTIVE")
              ? t("pe.zero_price_visible")
              : t("err.generic"),
      );
      return;
    }
    qc.invalidateQueries();
    onDone();
  };
  const [scanning, setScanning] = useState(false);
  const [labelOpen, setLabelOpen] = useState(false);
  // A camera read only ever fills the Barcode field: nothing is saved and no other field changes.
  const onScanned = (code: string): ScanOutcome | void => {
    if (
      scanNeedsConfirm(f.barcode, code) &&
      !window.confirm(t("scan.replace_confirm", { old: f.barcode.trim(), new: code }))
    )
      return { ok: false, message: t("scan.kept") };
    setF((current) => ({ ...current, barcode: code }));
    setScanning(false);
  };
  const generateBarcode = () => {
    if (f.barcode.trim()) return;
    const digits = crypto.getRandomValues(new Uint32Array(9));
    let i = 0;
    setF({ ...f, barcode: generateInternalBarcode(() => (digits[i++] ?? 0) % 10) });
    toast.message(t("bc.generated"));
  };
  const printable = canPrintLabel(product?.barcode, f.barcode);
  const num = (k: "price" | "sale_price" | "stock") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value.replace(/\D/g, "") });
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>{t("merchant.product_name")}</Label>
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>{t("merchant.description")}</Label>
        <Textarea
          rows={3}
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
        />
        <button
          type="button"
          onClick={() => setShowDesc(!showDesc)}
          className="text-sm font-medium text-primary"
        >
          {t("desc.title")}
        </button>
        {showDesc && (
          <div className="space-y-2 rounded-md border p-3">
            <p className="text-xs text-muted-foreground">{t("desc.hint")}</p>
            <div className="grid grid-cols-2 gap-2">
              {(["brand", "model", "size", "color", "material", "condition"] as const).map((k) => (
                <Input
                  key={k}
                  placeholder={t(`desc.${k}` as TKey)}
                  value={details[k] ?? ""}
                  onChange={(e) => setDetails({ ...details, [k]: e.target.value })}
                  className="h-10"
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const d = draftDescription(details, draftLang, f.name);
                  if (d) setF({ ...f, description: applyDraft(f.description, d) });
                }}
              >
                {t("desc.make")}
              </Button>
              <div
                className="inline-flex overflow-hidden rounded-md border text-xs font-semibold"
                role="group"
                aria-label={t("account.language")}
              >
                {(["my", "en"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={draftLang === l}
                    onClick={() => setDraftLang(l)}
                    className={`px-2.5 py-1.5 ${draftLang === l ? "bg-primary text-primary-foreground" : "bg-card"}`}
                  >
                    {l === "my" ? "MY" : "EN"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>{t("merchant.category")}</Label>
        <select
          className="h-9 w-full rounded-md border bg-card px-2 text-sm"
          value={f.category_id}
          onChange={(e) => setF({ ...f, category_id: e.target.value })}
        >
          <option value="">—</option>
          {all
            .filter((c) => !c.parent_id)
            .map((c) => [
              <option key={c.id} value={c.id}>
                {pick(c.name_my, c.name_en)}
              </option>,
              ...all
                .filter((s) => s.parent_id === c.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    — {pick(s.name_my, s.name_en)}
                  </option>
                )),
            ])}
        </select>
      </div>
      {(own.data ?? []).length > 0 && (
        <div className="space-y-1.5">
          <Label>{t("merchant.shop_category")}</Label>
          <select
            className="h-9 w-full rounded-md border bg-card px-2 text-sm"
            value={f.shop_category_id}
            onChange={(e) => setF({ ...f, shop_category_id: e.target.value })}
          >
            <option value="">—</option>
            {own.data!.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className={`grid gap-2 ${product ? "grid-cols-2" : "grid-cols-3"}`}>
        <div className="space-y-1.5">
          <Label className="text-xs">{t("merchant.price")}</Label>
          <Input inputMode="numeric" value={f.price} onChange={num("price")} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{t("merchant.sale_price")}</Label>
          <Input inputMode="numeric" value={f.sale_price} onChange={num("sale_price")} />
        </div>
        {!product && (
          <div className="space-y-1.5">
            <Label className="text-xs">{t("merchant.stock")}</Label>
            <Input inputMode="numeric" value={f.stock} onChange={num("stock")} />
          </div>
        )}
      </div>
      {product && (
        <>
          <StockActions
            shopId={shopId}
            product={{ id: product.id, name: product.name, stock: liveStock ?? product.stock }}
          />
          <p className="text-xs text-muted-foreground">{t("stk.stock_locked")}</p>
        </>
      )}
      {errs
        .filter((e) => e !== "name_required" && e !== "price_required")
        .map((e) => (
          <p key={e} className="text-sm text-destructive">
            {t(`pe.${e}` as TKey)}
          </p>
        ))}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label className="text-xs">{t("merchant.sku")}</Label>
          <Input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{t("merchant.barcode")}</Label>
          <Input
            inputMode="numeric"
            value={f.barcode}
            onChange={(e) => setF({ ...f, barcode: e.target.value })}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setScanning(true)}>
          <Camera className="size-4" />
          {t("scan.button")}
        </Button>
        {!f.barcode.trim() ? (
          <Button type="button" variant="outline" size="sm" onClick={generateBarcode}>
            <Barcode className="size-4" />
            {t("bc.generate")}
          </Button>
        ) : printable ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setLabelOpen(true)}>
            <Printer className="size-4" />
            {t("bc.print")}
          </Button>
        ) : (
          <p className="self-center text-xs text-muted-foreground">{t("bc.save_first")}</p>
        )}
      </div>
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onRead={onScanned} />
      {product && printable && (
        <BarcodeLabelDialog
          open={labelOpen}
          onClose={() => setLabelOpen(false)}
          name={product.name}
          code={f.barcode.trim()}
        />
      )}
      <ImageField
        multiple
        label={t("merchant.images")}
        value={f.images}
        onChange={(v) => setF({ ...f, images: v })}
      />
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} />
        {f.is_active ? t("common.active") : t("merchant.hidden")}
      </label>
      {product && <StockHistory productId={product.id} />}
      <Button onClick={save} disabled={busy} className="w-full">
        {t("common.save")}
      </Button>
    </div>
  );
}

const MERCHANT_ORDER_PAGE_SIZE = 25;

function MerchantOrders({
  shopId,
  initialView,
}: {
  shopId: string;
  initialView: OrderView | null;
}) {
  const { t } = useApp();
  const qc = useQueryClient();
  const wide = useMediaQuery(ORDER_SPLIT_QUERY);
  // Dashboard shortcuts: "pending" opens New, "today" turns the Today date filter on.
  const [tab, setTab] = useState<MerchantOrderTab | null>(initialView === "pending" ? "new" : null);
  const [today, setToday] = useState(initialView === "today");
  const [only, setOnly] = useState<HistoryStatus | null>(null);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const counts = useQuery({
    queryKey: ["shop-orders", shopId, "counts", today],
    queryFn: async (): Promise<Partial<Record<MerchantOrderTab, number>>> => {
      if (!today) {
        const { count, error } = await supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("shop_id", shopId)
          .eq("status", "pending");
        if (error) throw error;
        return { new: count ?? 0 };
      }
      const { from, to } = rangeBounds(presetRange("today"));
      const { data, error } = await supabase
        .from("orders")
        .select("status")
        .eq("shop_id", shopId)
        .gte("created_at", from.toISOString())
        .lt("created_at", to.toISOString());
      if (error) throw error;
      return merchantTabCounts((data ?? []).map((o) => o.status));
    },
  });
  const active = tab ?? defaultMerchantOrderTab(counts.data ?? {});
  const q = useQuery({
    queryKey: ["shop-orders", shopId, active, only, today, page],
    enabled: tab !== null || counts.isFetched,
    queryFn: async ({ signal }) => {
      const { from, to } = rangeBounds(presetRange("today"));
      const scopedOrders = (head = false) => {
        const rows = supabase
          .from("orders")
          .select("id, order_no, status, total, delivery_method, recipient_name, created_at", {
            count: "exact",
            head,
          })
          .eq("shop_id", shopId)
          .in("status", orderTabStatuses(active, only));
        return today
          ? rows.gte("created_at", from.toISOString()).lt("created_at", to.toISOString())
          : rows;
      };
      const start = page * MERCHANT_ORDER_PAGE_SIZE;
      const { data, error, count } = await scopedOrders()
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, start + MERCHANT_ORDER_PAGE_SIZE - 1)
        .abortSignal(signal);
      // PostgREST can return an out-of-range error without a count after a page shrinks.
      if (error?.code === "PGRST103" && page > 0) {
        const recount = await scopedOrders(true).abortSignal(signal);
        if (recount.error) throw recount.error;
        if (recount.count !== null && recount.count <= start)
          return { rows: [], count: recount.count };
      }
      if (error) throw error;
      if (count === null) throw new Error("Missing order count");
      return { rows: data ?? [], count };
    },
  });
  const totalPages = q.data ? Math.ceil(q.data.count / MERCHANT_ORDER_PAGE_SIZE) : undefined;
  useEffect(() => {
    if (totalPages !== undefined && page >= Math.max(totalPages, 1)) {
      setPage(Math.max(totalPages - 1, 0));
    }
  }, [page, totalPages]);
  // Live sockets to the backend are blocked on many Myanmar networks; poll instead.
  useEffect(() => {
    const id = setInterval(
      () => qc.invalidateQueries({ queryKey: ["shop-orders", shopId] }),
      10000,
    );
    return () => clearInterval(id);
  }, [shopId, qc]);
  const rows = q.data?.rows ?? [];
  // Beside the list, the first order is shown until staff pick another; it stays put
  // after its status changes so the next action is never applied to a different order.
  const first = rows[0]?.id;
  useEffect(() => {
    if (wide && !picked && first) setPicked(first);
  }, [wide, picked, first]);
  const show = (next: { tab?: MerchantOrderTab; only?: HistoryStatus | null; page?: number }) => {
    setTab(next.tab ?? active);
    if (next.only !== undefined) setOnly(next.only);
    setPage(next.page ?? 0);
    setPicked(null);
  };
  const emptyText = t(
    active === "new"
      ? "orders.none_new"
      : active === "progress"
        ? "orders.none_progress"
        : "orders.no_history",
  );
  const settling = totalPages !== undefined && page >= Math.max(totalPages, 1);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="min-w-0 text-xl font-bold text-heading md:text-2xl">
          {t("merchant.orders")}
        </h2>
        <button
          type="button"
          aria-pressed={today}
          onClick={() => {
            setToday(!today);
            show({});
          }}
          className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm ${today ? "border-primary bg-primary/10 font-medium text-primary" : "border-hairline bg-card"}`}
        >
          <CalendarDays aria-hidden className="size-4" />
          {t("rep.today")}
        </button>
      </div>
      <OrderTabs
        variant="underline"
        label={t("orders.tabs")}
        value={active}
        onChange={(id) => show({ tab: id })}
        tabs={[
          { id: "new", label: t("orders.tab_new"), count: counts.data?.new },
          {
            id: "progress",
            label: t("orders.progress"),
            count: today ? counts.data?.progress : undefined,
          },
          {
            id: "history",
            label: t("orders.tab_history"),
            count: today ? counts.data?.history : undefined,
          },
        ]}
      />
      {active === "history" && (
        <HistoryStatusFilter value={only} onChange={(status) => show({ only: status })} />
      )}
      {today && <p className="text-xs text-muted-foreground">{t("rep.tz_note")}</p>}
      {q.isPending || settling ? (
        <p className="py-8 text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : q.isError ? (
        <ErrorBox onRetry={() => q.refetch()} />
      ) : !rows.length && !(wide && picked) ? (
        <EmptyState text={emptyText} />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start lg:gap-4">
          <div className="min-w-0">
            {rows.length ? (
              <ul className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                {rows.map((o) => (
                  <li key={o.id} className="min-w-0">
                    <button
                      type="button"
                      aria-current={wide && picked === o.id ? "true" : undefined}
                      onClick={() => setPicked(o.id)}
                      className={orderCardClass(wide && picked === o.id)}
                    >
                      <OrderCardBody
                        orderNo={o.order_no}
                        name={o.recipient_name}
                        status={o.status}
                        delivery={o.delivery_method === "delivery"}
                        createdAt={o.created_at}
                        total={o.total}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState text={emptyText} />
            )}
            {!!totalPages && (
              <OrderPager
                page={page}
                totalPages={totalPages}
                busy={q.isFetching}
                onPage={(n) => show({ page: n })}
              />
            )}
          </div>
          {wide && (
            <div className={orderPaneClass}>
              {picked ? (
                <OrderDetail
                  key={picked}
                  id={picked}
                  as="merchant"
                  merchantShopId={shopId}
                  embedded
                />
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {t("orders.pick")}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      <Dialog open={!wide && !!picked} onOpenChange={(o) => !o && setPicked(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="sr-only">{t("merchant.orders")}</DialogTitle>
          </DialogHeader>
          {!wide && picked && <OrderDetail id={picked} as="merchant" merchantShopId={shopId} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ShopCategories({ shopId }: { shopId: string }) {
  const { t } = useApp();
  const qc = useQueryClient();
  const q = useQuery(shopCategoriesQuery(shopId));
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["shop-categories", shopId] });
  const add = async () => {
    const n = name.trim();
    if (!n) return;
    const { error } = await supabase
      .from("shop_categories")
      .insert({ shop_id: shopId, name: n.slice(0, 60), sort: q.data?.length ?? 0 });
    if (error) {
      toast.error(t("err.generic"));
      return;
    }
    setName("");
    refresh();
  };
  const rename = async () => {
    if (!edit || !edit.name.trim()) return;
    const { error } = await supabase
      .from("shop_categories")
      .update({ name: edit.name.trim().slice(0, 60) })
      .eq("id", edit.id);
    if (error) {
      toast.error(t("err.generic"));
      return;
    }
    setEdit(null);
    refresh();
  };
  const remove = async (id: string) => {
    if (!confirm(t("merchant.cat_delete_confirm"))) return;
    const { error } = await supabase.from("shop_categories").delete().eq("id", id);
    if (error) {
      toast.error(t("err.generic"));
      return;
    }
    refresh();
    qc.invalidateQueries({ queryKey: ["my-products", shopId] });
  };
  return (
    <div className="surface mb-5 space-y-3 p-4">
      <div>
        <p className="font-semibold">{t("merchant.my_categories")}</p>
        <p className="text-xs text-muted-foreground">{t("merchant.my_categories_sub")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {(q.data ?? []).map((c) =>
          edit?.id === c.id ? (
            <span key={c.id} className="flex items-center gap-1">
              <Input
                autoFocus
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && rename()}
                className="h-8 w-40"
              />
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                onClick={rename}
                aria-label={t("common.save")}
              >
                <Check className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                onClick={() => setEdit(null)}
                aria-label="Cancel"
              >
                <X className="size-4" />
              </Button>
            </span>
          ) : (
            <span
              key={c.id}
              className="flex items-center gap-1 rounded-full border bg-card py-1 pl-3 pr-1 text-sm"
            >
              {c.name}
              <button
                onClick={() => setEdit({ id: c.id, name: c.name })}
                className="grid size-6 place-items-center rounded-full hover:bg-muted"
                aria-label={t("common.edit")}
              >
                <Pencil className="size-3.5" />
              </button>
              <button
                onClick={() => remove(c.id)}
                className="grid size-6 place-items-center rounded-full text-destructive hover:bg-muted"
                aria-label="Delete"
              >
                <Trash2 className="size-3.5" />
              </button>
            </span>
          ),
        )}
      </div>
      <div className="flex gap-2">
        <Input
          value={name}
          placeholder={t("merchant.cat_placeholder")}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          className="max-w-xs"
        />
        <Button variant="outline" onClick={add}>
          <Plus className="size-4" />
          {t("merchant.cat_add")}
        </Button>
      </div>
    </div>
  );
}

const HOUR_OPTS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);
const ALL_DAY = "24/7";
/** Opening hours as two time pickers + quick presets; stored as "08:00 – 20:00" (or "24/7"). */
function HoursPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useApp();
  const m = value.match(/(\d{1,2}):(\d{2}).*?(\d{1,2}):(\d{2})/);
  const norm = (h: string, mm: string) => `${h.padStart(2, "0")}:${mm}`;
  const open = m ? norm(m[1]!, m[2]!) : "08:00";
  const close = m ? norm(m[3]!, m[4]!) : "20:00";
  const allDay = value.trim() === ALL_DAY;
  const set = (o: string, c: string) => onChange(`${o} – ${c}`);
  const sel = "h-10 rounded-md border bg-card px-2 text-sm tabular-nums disabled:opacity-50";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t("hours.open")}
          className={sel}
          disabled={allDay}
          value={open}
          onChange={(e) => set(e.target.value, close)}
        >
          {HOUR_OPTS.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
        <span className="text-sm text-muted-foreground">–</span>
        <select
          aria-label={t("hours.close")}
          className={sel}
          disabled={allDay}
          value={close}
          onChange={(e) => set(open, e.target.value)}
        >
          {HOUR_OPTS.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[
          ["08:00", "20:00"],
          ["09:00", "21:00"],
          ["06:00", "18:00"],
        ].map(([o, c]) => (
          <button
            key={o}
            type="button"
            onClick={() => set(o!, c!)}
            className={`rounded-full border px-3 py-1 text-xs tabular-nums ${!allDay && open === o && close === c && m ? "border-primary bg-primary-soft text-primary" : "bg-card"}`}
          >
            {o} – {c}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(allDay ? "08:00 – 20:00" : ALL_DAY)}
          className={`rounded-full border px-3 py-1 text-xs ${allDay ? "border-primary bg-primary-soft text-primary" : "bg-card"}`}
        >
          {t("hours.all_day")}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="rounded-full px-3 py-1 text-xs text-muted-foreground underline"
          >
            {t("hours.clear")}
          </button>
        )}
      </div>
    </div>
  );
}
