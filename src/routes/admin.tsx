import { BreakableLabel } from "@/components/site/category-label";
import { ListFilter } from "@/components/site/list-filter";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { formatMMK } from "@/lib/domain/rules";
import { ErrorBox, MediaImg, StatusBadge, EmptyState } from "@/components/site/bits";
import { RequireAuth } from "@/components/site/shell";
import { Categories, Promotions, type AdminScope } from "@/components/site/admin-content";
import { OrderDetail } from "@/components/site/order-detail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Database } from "@/integrations/supabase/types";
import type { TKey } from "@/lib/i18n/dict";

type Shop = Database["public"]["Tables"]["shops"]["Row"];
const tabs = ["overview", "shops", "products", "orders", "categories", "promotions"] as const;
const shopStatuses = ["pending", "approved", "rejected", "suspended"] as const;
const orderStatuses = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
] as const;
type AdminTab = (typeof tabs)[number];
type AdminSearch = {
  tab?: AdminTab;
  q?: string | undefined;
  filter?: string | undefined;
  page?: number | undefined;
  shop?: string | undefined;
};
const filters = {
  shops: ["all", "public", ...shopStatuses],
  products: ["all", "active", "hidden"],
  orders: ["all", ...orderStatuses],
};

function validateAdminSearch(search: Record<string, unknown>): AdminSearch {
  const tab = tabs.find((value) => value === search["tab"]) ?? "overview";
  if (tab !== "shops" && tab !== "products" && tab !== "orders") return { tab };
  const term = search["q"];
  const page = search["page"];
  const shop = search["shop"];
  return {
    tab,
    q:
      typeof term === "string" || typeof term === "number"
        ? String(term).trim().slice(0, 100) || undefined
        : undefined,
    filter: filters[tab].find((value) => value === search["filter"]),
    shop:
      tab === "products" &&
      typeof shop === "string" &&
      /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(shop)
        ? shop
        : undefined,
    page:
      typeof page === "number" && Number.isSafeInteger(page) && page > 1
        ? Math.min(page, 10_000)
        : undefined,
  };
}

export const Route = createFileRoute("/admin")({
  validateSearch: validateAdminSearch,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Admin · Bago Market" },
      { name: "description", content: "Bago Market administration." },
      { property: "og:title", content: "Admin · Bago Market" },
      { property: "og:description", content: "Platform administration." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireAuth role="admin">
      <Admin />
    </RequireAuth>
  ),
});

function Admin() {
  const { t, session } = useApp();
  const { tab = "overview" } = Route.useSearch();
  const navigate = Route.useNavigate();
  if (!session) return null;
  const account = session.user.id;
  const authorization = `Bearer ${session.access_token}`;
  return (
    <div className="py-6">
      <h1 className="mb-4 text-xl font-bold">{t("admin.title")}</h1>
      <Tabs
        key={account}
        value={tab}
        onValueChange={(value) => void navigate({ search: { tab: value as AdminTab } })}
      >
        <TabsList className="grid h-auto grid-cols-3 gap-1 border border-hairline bg-surface shadow-marketplace sm:flex sm:flex-wrap sm:justify-start max-sm:[&_[role=tab]]:min-w-0 max-sm:[&_[role=tab]]:px-1.5 max-sm:[&_[role=tab]]:wrap-anywhere max-sm:[&_[role=tab]]:text-balance [&_[data-state=active]]:bg-primary-soft [&_[data-state=active]]:text-primary [&_[data-state=active]]:shadow-none">
          <TabsTrigger value="overview">{t("admin.overview")}</TabsTrigger>
          <TabsTrigger value="shops">{t("admin.shops")}</TabsTrigger>
          <TabsTrigger value="products">{t("admin.products")}</TabsTrigger>
          <TabsTrigger value="orders">{t("admin.orders")}</TabsTrigger>
          <TabsTrigger value="categories">
            <span><BreakableLabel name={t("admin.categories")} /></span>
          </TabsTrigger>
          <TabsTrigger value="promotions">
            <span><BreakableLabel name={t("admin.promotions")} /></span>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="pt-4">
          <Overview account={account} authorization={authorization} />
        </TabsContent>
        <TabsContent value="shops" className="pt-4">
          <Shops account={account} authorization={authorization} />
        </TabsContent>
        <TabsContent value="products" className="pt-4">
          <Products account={account} authorization={authorization} />
        </TabsContent>
        <TabsContent value="orders" className="pt-4">
          <Orders account={account} authorization={authorization} />
        </TabsContent>
        <TabsContent value="categories" className="pt-4">
          <Categories account={account} authorization={authorization} />
        </TabsContent>
        <TabsContent value="promotions" className="pt-4">
          <Promotions account={account} authorization={authorization} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

const adminPageSize = 25;

function Overview({ account, authorization }: AdminScope) {
  const { t } = useApp();
  const head = { count: "exact" as const, head: true };
  const specs = [
    {
      label: "admin.pending_shops",
      search: { tab: "shops", filter: "pending" },
      req: () => supabase.from("shops").select("id", head).eq("status", "pending"),
    },
    {
      label: "admin.public_shops",
      search: { tab: "shops", filter: "public" },
      req: () =>
        supabase.from("shops").select("id", head).eq("status", "approved").eq("is_active", true),
    },
    {
      label: "admin.products",
      search: { tab: "products", filter: "all" },
      req: () => supabase.from("products").select("id", head),
    },
    {
      label: "admin.orders",
      search: { tab: "orders", filter: "all" },
      req: () => supabase.from("orders").select("id", head),
    },
  ] as const;
  const counts = useQueries({
    queries: specs.map(({ label, req }) => ({
      queryKey: ["admin", account, "count", label],
      queryFn: async ({ signal }) => {
        const { count, error } = await req()
          .setHeader("Authorization", authorization)
          .abortSignal(signal);
        if (error) throw error;
        if (count === null) throw new Error("Missing administrative count");
        return count;
      },
      retry: false,
    })),
  });
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {specs.map(({ label, search }, index) => {
        const count = counts[index]!;
        return (
          <div key={label} className="surface space-y-1 p-4 shadow-marketplace">
            <Link
              to="/admin"
              search={search}
              className="block text-sm text-primary underline underline-offset-4"
            >
              {t(label)}
            </Link>
            {count.isError ? (
              <div className="text-sm">
                <p className="text-destructive">{t("common.error")}</p>
                <Button size="sm" variant="outline" onClick={() => void count.refetch()}>
                  {t("common.retry")}
                </Button>
              </div>
            ) : (
              <p className="text-2xl font-bold text-heading tabular-nums" aria-live="polite">
                {count.data ?? <span className="text-sm">{t("common.loading")}</span>}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

type AdminListTab = keyof typeof filters;
type PageResult<Row> = {
  data: Row[] | null;
  error: { code?: string } | null;
  count: number | null;
};

function useAdminPage<Row>(
  { account }: AdminScope,
  tab: AdminListTab,
  load: (input: {
    filter: string;
    term: string;
    from: number;
    head: boolean;
    signal: AbortSignal;
  }) => PromiseLike<PageResult<Row>>,
) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filter = search.filter ?? (tab === "shops" ? "pending" : "all");
  const term = search.q ?? "";
  const page = search.page ?? 1;
  const query = useQuery({
    queryKey: ["admin", account, tab, filter, term, page, search.shop],
    retry: false,
    queryFn: async ({ signal }) => {
      const args = { filter, term, from: (page - 1) * adminPageSize, signal };
      const { data, error, count } = await load({ ...args, head: false });
      if (error?.code === "PGRST103" && page > 1) {
        const total = await load({ ...args, head: true });
        if (total.error) throw total.error;
        if (total.count !== null && total.count <= args.from)
          return { rows: [] as Row[], count: total.count };
      }
      if (error) throw error;
      if (count === null) throw new Error("Missing administrative list count");
      return { rows: data ?? [], count };
    },
  });
  const lastPage = Math.max(1, Math.ceil((query.data?.count ?? 0) / adminPageSize));
  useEffect(() => {
    if (query.data && page > lastPage) {
      void navigate({ search: (current) => ({ ...current, page: lastPage }), replace: true });
    }
  }, [lastPage, navigate, page, query.data]);
  return { query, page, lastPage, filter, term };
}

function ListFilters({
  filter,
  term,
  options,
  label,
}: {
  filter: string;
  term: string;
  options: [string, TKey][];
  label: TKey;
}) {
  const { t } = useApp();
  const navigate = Route.useNavigate();
  const [draft, setDraft] = useState(term);
  return (
    <form
      role="search" className="mb-3 flex min-w-0 items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void navigate({
          search: (current) => ({ ...current, q: draft.trim() || undefined, page: undefined }),
        });
      }}
    >
      <Input
        aria-label={t(label)}
        placeholder={t(label)}
        type="search" className="h-11 min-w-0 flex-1 text-base"
        value={draft}
        maxLength={100}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button type="submit" className="min-h-11 shrink-0 px-2 sm:px-4" variant="outline">
        {t("common.search")}
      </Button>
      <ListFilter label={t("admin.filter")}
        value={filter === "all" ? "" : filter}
        options={options.filter(([v]) => v !== "all").map(([v,key])=>[v,t(key)])}
        apply={(value)=>void navigate({search:current=>({...current,filter:value||"all",q:draft.trim()||undefined,page:undefined}),replace:true})}
      />
    </form>
  );
}

function ListResults<Row>({
  result,
  empty,
  children,
}: {
  result: ReturnType<typeof useAdminPage<Row>>;
  empty: TKey;
  children: (rows: Row[]) => ReactNode;
}) {
  const { t } = useApp();
  const navigate = Route.useNavigate();
  const { query, page, lastPage } = result;
  if (query.isPending || (query.data && page > lastPage))
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {t("common.loading")}
      </p>
    );
  if (query.isError) return <ErrorBox onRetry={() => void query.refetch()} />;
  if (!query.data?.rows.length) return <EmptyState text={t(empty)} />;
  const go = (page: number) => void navigate({ search: (current) => ({ ...current, page }) });
  return (
    <>
      {children(query.data.rows)}
      {lastPage > 1 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => go(page - 1)}>
            {t("admin.previous")}
          </Button>
          <span aria-live="polite" className="text-sm">
            {t("admin.page", { page, total: lastPage })}
          </span>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => go(page + 1)}>
            {t("admin.next")}
          </Button>
        </div>
      )}
    </>
  );
}

const searchPattern = (term: string) => `%${term.replace(/[\\%_]/g, "\\$&")}%`;

function Shops(scope: AdminScope) {
  const { t } = useApp();
  const qc = useQueryClient();
  const [change, setChange] = useState<{ shop: Shop; patch: Partial<Shop>; label: TKey } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const result = useAdminPage(scope, "shops", ({ filter, term, from, head, signal }) => {
    let request = supabase.from("shops").select("*", { count: "exact", head });
    if (filter === "public") request = request.eq("status", "approved").eq("is_active", true);
    else if (filter !== "all") request = request.eq("status", filter as Shop["status"]);
    if (term) request = request.ilike("name", searchPattern(term));
    if (!head)
      request = request
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + adminPageSize - 1);
    return request.setHeader("Authorization", scope.authorization).abortSignal(signal);
  });
  const update = async () => {
    if (!change || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const { shop, patch } = change;
      let write = supabase.from("shops").update(patch).eq("id", shop.id).eq("status", shop.status);
      if (patch.is_featured !== undefined) write = write.eq("is_featured", shop.is_featured);
      const { data, error } = await write
        .select("id,status,is_active,is_featured")
        .maybeSingle()
        .setHeader("Authorization", scope.authorization);
      if (error) toast.error(t("err.generic"));
      else if (
        !data ||
        Object.entries(patch).some(([key, value]) => Reflect.get(data, key) !== value)
      ) {
        toast.error(t("admin.stale"));
        setChange(null);
      } else {
        toast.success(t("admin.saved"));
        setChange(null);
      }
      void qc.invalidateQueries({ queryKey: ["admin", scope.account] });
      void qc.invalidateQueries({ queryKey: ["home-shops"] });
      void qc.invalidateQueries({ queryKey: ["shop"] });
      void qc.invalidateQueries({ queryKey: ["cat-shops"] });
      void qc.invalidateQueries({ queryKey: ["catalog"] });
      void qc.invalidateQueries({ queryKey: ["home-products"] });
    } catch {
      toast.error(t("err.generic"));
      void qc.invalidateQueries({ queryKey: ["admin", scope.account] });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const actions = (
    shop: Shop,
    patch: Partial<Shop>,
    label: TKey,
    variant: "default" | "outline" | "ghost" = "default",
  ) => (
    <Button
      size="sm"
      variant={variant}
      disabled={busy}
      onClick={() => setChange({ shop, patch, label })}
    >
      {t(label)}
    </Button>
  );
  return (
    <>
      <ListFilters
        key={result.term}
        {...result}
        label="admin.search_shops"
        options={[
          ["all", "filter.all"],
          ["public", "admin.public_shops"],
          ...shopStatuses.map((status): [string, TKey] => [status, `shopstatus.${status}`]),
        ]}
      />
      <ListResults result={result} empty="common.none_yet">
        {(shops) => (
          <ul className="surface divide-y shadow-marketplace">
            {shops.map((shop) => (
              <li key={shop.id} className="flex flex-wrap items-center gap-3 p-3">
                <MediaImg path={shop.logo_url} alt="" className="size-12 rounded" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {shop.name}{" "}
                    {shop.is_featured && <span className="text-xs text-gold-foreground">★</span>}
                  </p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">
                    {shop.phone} · {shop.address}
                  </p>
                </div>
                <StatusBadge status={shop.status} kind="shop" />
                <div className="flex flex-wrap gap-1.5">
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/admin" search={{ tab: "products", shop: shop.id }}>
                      {t("admin.shop_products")}
                    </Link>
                  </Button>
                  {shop.status !== "approved" &&
                    actions(
                      shop,
                      { status: "approved", is_active: true },
                      shop.status === "suspended" ? "admin.reactivate" : "admin.approve",
                    )}
                  {shop.status === "pending" &&
                    actions(shop, { status: "rejected" }, "admin.reject", "outline")}
                  {shop.status === "approved" &&
                    actions(shop, { status: "suspended" }, "admin.suspend", "outline")}
                  {shop.status === "approved" &&
                    actions(
                      shop,
                      { is_featured: !shop.is_featured },
                      shop.is_featured ? "admin.unfeature" : "admin.feature",
                      "ghost",
                    )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ListResults>
      <AlertDialog
        open={!!change}
        onOpenChange={(open) => {
          if (!open && !busy) setChange(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{change && t(change.label)}</AlertDialogTitle>
            <AlertDialogDescription>
              {change && t("admin.confirm_shop", { name: change.shop.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <Button disabled={busy} onClick={() => void update()}>
              {busy ? t("common.loading") : t("admin.confirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Products(scope: AdminScope) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const inFlight = useRef(false);
  const { shop } = Route.useSearch();
  const result = useAdminPage(scope, "products", ({ filter, term, from, head, signal }) => {
    let request = supabase
      .from("products")
      .select("id,name,price,stock,is_active,images,shops(name)", { count: "exact", head });
    if (filter !== "all") request = request.eq("is_active", filter === "active");
    if (shop) request = request.eq("shop_id", shop);
    if (term) request = request.ilike("name", searchPattern(term));
    if (!head)
      request = request
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + adminPageSize - 1);
    return request.setHeader("Authorization", scope.authorization).abortSignal(signal);
  });
  const update = async (id: string, previous: boolean, visible: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(id);
    let acknowledged = false;
    try {
      const { data, error } = await supabase
        .from("products")
        .update({ is_active: visible })
        .eq("id", id)
        .eq("is_active", previous)
        .select("id,is_active")
        .maybeSingle()
        .setHeader("Authorization", scope.authorization);
      acknowledged = !error && data?.is_active === visible;
      if (error) toast.error(t("err.generic"));
      else if (!acknowledged) toast.error(t("admin.stale"));
      else toast.success(t("admin.saved"));
    } catch {
      toast.error(t("err.generic"));
    } finally {
      await qc.invalidateQueries({ queryKey: ["admin", scope.account, "products"] });
      if (acknowledged) {
        void qc.invalidateQueries({ queryKey: ["catalog"] });
        void qc.invalidateQueries({ queryKey: ["product"] });
        void qc.invalidateQueries({ queryKey: ["home-products"] });
        void qc.invalidateQueries({ queryKey: ["shop-products"] });
      }
      inFlight.current = false;
      setSaving(null);
    }
  };
  return (
    <>
      {shop && (
        <Link
          to="/admin"
          search={(current) => ({ tab: "products", filter: current.filter, q: current.q })}
          className="mb-2 inline-block text-sm text-primary underline underline-offset-4"
        >
          {t("admin.clear_shop")}
        </Link>
      )}
      <ListFilters
        key={result.term}
        {...result}
        label="admin.search_products"
        options={[
          ["all", "filter.all"],
          ["active", "inv.active"],
          ["hidden", "inv.hidden"],
        ]}
      />
      <ListResults result={result} empty="product.empty">
        {(products) => (
          <ul className="surface divide-y shadow-marketplace">
            {products.map((product) => (
              <li key={product.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                <MediaImg path={product.images[0]} alt="" className="size-12 rounded" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 wrap-anywhere font-medium leading-relaxed">{product.name}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                    {product.shops?.name}{" "}
                    <span className="block tabular-nums sm:inline">
                      <span className="hidden sm:inline">· </span>
                      {formatMMK(product.price, lang)} · {product.stock}
                    </span>
                  </p>
                </div>
                <label className="col-span-full flex min-h-11 items-center justify-between gap-2 text-sm sm:col-auto">
                  {t("admin.customer_visibility")}
                  <Switch
                    aria-label={t("admin.product_visibility", { name: product.name })}
                    checked={product.is_active}
                    disabled={saving !== null}
                    onCheckedChange={(value) => void update(product.id, product.is_active, value)}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </ListResults>
    </>
  );
}

function Orders(scope: AdminScope) {
  const { t, lang } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);
  const result = useAdminPage(scope, "orders", ({ filter, term, from, head, signal }) => {
    let request = supabase
      .from("orders")
      .select("id,order_no,status,total,created_at,shops(name)", { count: "exact", head });
    if (filter !== "all") request = request.eq("status", filter as (typeof orderStatuses)[number]);
    if (term) {
      const number = term.replace(/^#/, "");
      if (/^\d+$/.test(number) && Number.isSafeInteger(Number(number)))
        request = request.eq("order_no", Number(number));
      else request = request.ilike("recipient_name", searchPattern(term));
    }
    if (!head)
      request = request
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + adminPageSize - 1);
    return request.setHeader("Authorization", scope.authorization).abortSignal(signal);
  });
  return (
    <>
      <ListFilters
        key={result.term}
        {...result}
        label="admin.search_orders"
        options={[
          ["all", "filter.all"],
          ...orderStatuses.map((status): [string, TKey] => [status, `status.${status}`]),
        ]}
      />
      <ListResults result={result} empty="orders.empty">
        {(orders) => (
          <ul className="surface divide-y shadow-marketplace">
            {orders.map((order) => (
              <li key={order.id}>
                <button
                  onClick={() => setOpen(order.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-muted/50"
                >
                  <span>
                    <span className="font-medium">#{order.order_no}</span>{" "}
                    <span className="text-sm text-muted-foreground">{order.shops?.name}</span>
                  </span>
                  <span className="flex items-center gap-3 text-sm">
                    {formatMMK(order.total, lang)}
                    <StatusBadge status={order.status} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </ListResults>
      <Dialog
        open={!!open}
        onOpenChange={(visible) => {
          if (!visible && !orderBusy) setOpen(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="sr-only">{t("admin.orders")}</DialogTitle>
          </DialogHeader>
          {open && <OrderDetail id={open} as="admin" onMutationStateChange={setOrderBusy} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
