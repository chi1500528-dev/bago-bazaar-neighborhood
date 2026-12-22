import { ShopBubble } from "./shop-parts";
import { ShopShell } from "./shop-shell";
import { shopTabs } from "./shop-tabs";
import { SaleScreen, SaleLines, SalePayment } from "./pos";
import { InventoryScreen } from "./inventory-screen";
import { InboxScreen, InboxAvatar } from "./chat";
import { ReportSummary } from "./reports";
import { StaffOrders } from "./staff-orders";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  staffAccess,
  permittedTabs,
  type StaffTab,
  type Assignment,
  toolLabels,
} from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/lib/app-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  formatMMK,
  effectivePrice,
  yangonDay,
  cashChange,
  type PayMethod,
} from "@/lib/domain/rules";
import { toast } from "sonner";

export function StaffTools({ shop, account }: { shop: Assignment; account: string }) {
  const { t } = useApp();
  const allowed = permittedTabs(shop);
  const [tab, set] = useState<StaffTab>();
  const selected = tab && allowed.includes(tab) ? tab : allowed[0];
  const cache = useQueryClient();
  const recheck = () => void cache.invalidateQueries({ queryKey: ["staff-workspaces", account] });
  useEffect(() => {
    if (tab && !allowed.includes(tab)) set(undefined);
  }, [tab, allowed]);
  if (!selected) return <p>{t("staff.none")}</p>;
  const tiles = shopTabs(t);
  const identity = (
    <div className="min-w-0 wrap-anywhere">
      <h1 className="font-semibold">{shop.shop}</h1>
      <p className="text-sm text-muted-foreground">
        {shop.name} · {t("staff.workspace")}
      </p>
    </div>
  );
  return (
    <ShopShell<StaffTab>
      active={selected}
      tiles={allowed.map((id) => ({
        ...tiles.find((x) => x.id === (id === "pos" ? "sell" : id))!,
        id,
      }))}
      Item={({ id, ...props }) => <button type="button" onClick={() => set(id)} {...props} />}
      identity={identity}
      header={<div className="mb-2 border-b pb-2 md:hidden">{identity}</div>}
    >
      {selected === "orders" ? (
        <StaffOrders
          key={String(shop.orders) + shop.tools.includes("manage")}
          shop={shop}
          recheck={recheck}
        />
      ) : (
        <Panel
          key={selected + (selected === "products" ? shop.tools.join() : "")}
          tool={selected}
          shop={shop}
          account={account}
        />
      )}
    </ShopShell>
  );
}
type Product = {
  id: string;
  name: string;
  stock: number;
  price: number;
  sale_price: number | null;
  description: string | null;
  version: string;
};

type Thread = { id: string; customer_name: string | null; last_message: string | null };
type Message = { id: string; body: string; customer: boolean; created_at: string };
type Sales = { count: number; total: number };
type ResponseData = { rows?: unknown[]; online?: Sales; pos?: Sales };
type Write = { op: string; args: Record<string, unknown> };
type Receipt = { conflict?: boolean; sale_number?: number; change_due?: number; total?: number };
type Line = { p: Product; qty: number };
function Panel({
  tool,
  shop,
  account,
}: {
  tool: Exclude<StaffTab, "orders">;
  shop: Assignment;
  account: string;
}) {
  const { t, lang } = useApp();
  const cache = useQueryClient();
  const [day, date] = useState(() => yangonDay());
  const [offset, page] = useState(0);
  const [q, search] = useState("");
  const [thread, open] = useState<Thread>();
  const [conversations, remember] = useState<Thread[]>([]);
  const [edit, select] = useState<Product>();
  const [cart, lines] = useState<Line[]>([]);
  const [pay, method] = useState<PayMethod>("cash");
  const [cash, receive] = useState("");
  const [message, type] = useState("");
  const [busy, lock] = useState(false);
  const guard = useRef(false);
  const storageKey = "bm.staff.sale." + account + "." + shop.membership;
  const [pending, hold] = useState<Write | undefined>(() => {
    if (tool !== "pos" || typeof window === "undefined") return;
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "null") ?? undefined;
    } catch {
      return;
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const prices = shop.tools.includes("products"),
    stock = shop.tools.includes("stock");
  const [counting, count] = useState(false);
  const kind = thread ? "thread" : tool === "products" && !prices ? "stock" : tool;
  const query = useQuery({
    queryKey: [
      "staff-panel",
      account,
      shop.membership,
      shop.slug,
      kind,
      day,
      offset,
      q,
      thread?.id,
      prices,
      stock,
    ],
    queryFn: async () => {
      const args = { slug: shop.slug, membership: shop.membership, offset, q, day, id: thread?.id };
      const data = await staffAccess<ResponseData>(kind, args);
      if (!data) {
        void cache.invalidateQueries({ queryKey: ["staff-workspaces", account] });
        return null;
      }
      if (kind === "products" && stock) {
        const counts = await staffAccess<ResponseData>("stock", args);
        if (!counts) {
          void cache.invalidateQueries({ queryKey: ["staff-workspaces", account] });
          return null;
        }
        const byId = new Map(((counts.rows as Product[]) || []).map((p) => [p.id, p.stock]));
        data.rows = ((data.rows as Product[]) || []).map((p) => {
          if (!byId.has(p.id)) throw Error("Stock changed");
          return { ...p, stock: byId.get(p.id) };
        });
      }
      return data;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: "always",
  });
  const [hidden, hide] = useState(false);
  useEffect(() => {
    const onChange = () => {
      hide(document.hidden);
      if (!document.hidden)
        void cache.invalidateQueries({ queryKey: ["staff-workspaces", account] });
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [account, cache]);
  const amount = (v: number) => formatMMK(v, lang);
  const rows = query.data?.rows ?? [];
  const visible = rows.slice(0, 30);
  const refresh = () => {
    void query.refetch();
    void cache.invalidateQueries({ queryKey: ["staff-workspaces", account] });
  };
  const clear = () => {
    lines([]);
    setCartOpen(false);
    receive("");
    select(undefined);
    type("");
  };
  async function send(op: string, fields: Record<string, unknown>, retry?: Write) {
    if (guard.current || (pending && !retry)) return;
    if (
      retry &&
      (retry.args["membership"] !== shop.membership ||
        retry.args["slug"] !== shop.slug ||
        (tool === "pos" && retry.op !== "sale"))
    ) {
      toast.error(t("staff.noAccess"));
      return;
    }
    const request = retry ?? {
      op,
      args: { ...fields, slug: shop.slug, membership: shop.membership, key: crypto.randomUUID() },
    };
    guard.current = true;
    lock(true);
    try {
      if (tool === "pos") {
        try {
          const saved = localStorage.getItem(storageKey);
          if (!retry && saved) {
            hold(JSON.parse(saved));
            return;
          }
          localStorage.setItem(storageKey, JSON.stringify(request));
        } catch {
          toast.error(t("staff.storage"));
          return;
        }
      }
      const receipt = await staffAccess<Receipt>(request.op, request.args);
      if (!receipt) {
        toast.error(t("staff.noAccess"));
        select(undefined);
        open(undefined);
        refresh();
        return;
      }
      if (tool === "pos" && localStorage.getItem(storageKey) === JSON.stringify(request))
        localStorage.removeItem(storageKey);
      hold(undefined);
      if (receipt.conflict) {
        clear();
        toast.error(t("staff.conflict"));
      } else {
        clear();
        toast.success(
          receipt.sale_number
            ? t("pos.done", { n: receipt.sale_number }) +
                " · " +
                amount(receipt.total ?? 0) +
                (receipt.change_due != null
                  ? " · " + t("pos.change") + " " + amount(receipt.change_due)
                  : "")
            : t("staff.saved"),
        );
      }
      refresh();
    } catch {
      hold(request);
    } finally {
      guard.current = false;
      lock(false);
    }
  }
  const total = cart.reduce((n, l) => n + l.qty * effectivePrice(l.p), 0);
  const change = cashChange(pay, total, cash ? Number(cash) : null);
  function quantity(p: Product, qty: number) {
    if (qty > Math.min(999, p.stock) || qty < 0) return;
    lines((old) =>
      qty === 0
        ? old.filter((l) => l.p.id !== p.id)
        : old.some((l) => l.p.id === p.id)
          ? old.map((l) => (l.p.id === p.id ? { p: l.p, qty } : l))
          : [...old, { p, qty }],
    );
  }
  if (hidden) return null;

  const pager = (
    <>
      {" "}
      {(offset > 0 || rows.length > 30) && (
        <div className="flex justify-between gap-3">
          <Button variant="outline" disabled={!offset} onClick={() => page(offset - 30)}>
            {t("common.back")}
          </Button>
          <Button variant="outline" disabled={rows.length <= 30} onClick={() => page(offset + 30)}>
            {t("staff.next")}
          </Button>
        </div>
      )}
    </>
  );
  const searchBox = (
    <>
      {" "}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          page(0);
          select(undefined);
          search(String(new FormData(e.currentTarget).get("q") ?? "").trim());
        }}
      >
        <Input
          aria-label={t("merchant.search_products")}
          name="q"
          defaultValue={q}
          placeholder={t("merchant.search_products")}
        />
        <Button type="submit" variant="outline">
          {t("common.search")}
        </Button>
      </form>
    </>
  );
  const items = visible as Product[];
  const locked = busy || !!pending;
  const cartRows = cart.map(({ p, qty }) => ({
    productId: p.id,
    name: p.name,
    quantity: qty,
    stock: p.stock,
    unitPrice: effectivePrice(p),
  }));
  return (
    <section className="grid gap-4 min-w-0">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t(toolLabels[tool])}</h2>
        <Button variant="outline" disabled={busy || query.isFetching} onClick={refresh}>
          <RefreshCw />
          {t("staff.refresh")}
        </Button>
      </header>
      {query.isError ? (
        <p role="alert">{t("common.error")}</p>
      ) : query.isPending ? (
        <p>{t("common.loading")}</p>
      ) : !query.data ? (
        <p role="alert">{t("staff.noAccess")}</p>
      ) : (
        <>
          {pending && (
            <div role="alert" className="surface grid gap-3 p-4">
              <p>{t("staff.uncertain")}</p>
              {tool === "pos" && <strong>{amount(Number(pending.args["total"]))}</strong>}
              <Button disabled={busy} onClick={() => send(pending.op, {}, pending)}>
                {t("common.retry")}
              </Button>
            </div>
          )}
          <fieldset className="grid gap-4 min-w-0" disabled={busy || !!pending}>
            {tool === "pos" && (
              <SaleScreen
                {...{ cartOpen, setCartOpen, total, locked, products: items }}
                uncertain={!!pending}
                itemCount={cart.reduce((n, l) => n + l.qty, 0)}
                controls={
                  <>
                    {searchBox}
                    {pager}
                  </>
                }
                quantity={(id) => cart.find((l) => l.p.id === id)?.qty ?? 0}
                add={(p) => {
                  if (effectivePrice(p) > 0 && cart.length < 100)
                    quantity(p, (cart.find((l) => l.p.id === p.id)?.qty ?? 0) + 1);
                }}
                checkoutPanel={
                  <div className="flex min-h-0 flex-col gap-3">
                    <div className="pos-sale-list overflow-y-auto">
                      <SaleLines
                        lines={cartRows}
                        locked={locked}
                        setQty={(id, n) => {
                          const line = cart.find((l) => l.p.id === id);
                          if (line) quantity(line.p, n);
                        }}
                      />
                    </div>
                    <SalePayment
                      {...{ total, cash, change, locked }}
                      method={pay}
                      setMethod={method}
                      setCash={receive}
                    />
                    <Button
                      type="button"
                      onClick={() => {
                        if (locked) return;
                        if (
                          !cart.length ||
                          change === "too_low" ||
                          !window.confirm(t("pos.finish") + " · " + amount(total) + "?")
                        )
                          return;
                        void send("sale", {
                          items: cart.map(({ p, qty }) => ({
                            product_id: p.id,
                            quantity: qty,
                            price: effectivePrice(p),
                          })),
                          total,
                          payment: pay,
                          cash: pay === "cash" && cash ? Number(cash) : null,
                        });
                      }}
                      className="h-12"
                      disabled={!cart.length || total > 2147483647 || change === "too_low"}
                    >
                      {t("pos.finish")}
                    </Button>
                  </div>
                }
              />
            )}
            {tool === "reports" && (
              <section className="surface p-4 space-y-3">
                <label className="grid max-w-xs gap-2">
                  {t("staff.date")}
                  <Input
                    type="date"
                    value={day}
                    onChange={(e) => {
                      if (e.target.value) date(e.target.value);
                    }}
                  />
                </label>
                <h3>
                  {lang === "my"
                    ? "ကောင်တာမှ လက်ခံရငွေ (အခွန်ပါ) နှင့် ပြီးစီးပြီး အွန်လိုင်းအော်ဒါများ"
                    : "POS collections (including tax) and completed online orders"}
                </h3>

                {query.data.pos && query.data.online && (
                  <ReportSummary
                    total={null}
                    a={{
                      completed_total: query.data.pos.total,
                      completed_count: query.data.pos.count,
                    }}
                    b={{
                      merchandise_subtotal: query.data.online.total,
                      completed_count: query.data.online.count,
                    }}
                  />
                )}
              </section>
            )}
            {tool === "products" && (
              <>
                {searchBox}
                <InventoryScreen
                  rows={items}
                  price={prices}
                  stock={stock}
                  actions={(p) => (
                    <div className="flex flex-wrap gap-1">
                      {prices && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            count(false);
                            select(p);
                          }}
                        >
                          {t("common.edit")}
                        </Button>
                      )}
                      {stock && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            count(true);
                            select(p);
                          }}
                        >
                          {t("staff.count")}
                        </Button>
                      )}
                    </div>
                  )}
                />
                {edit && (
                  <div key={edit.id + String(counting)} className="surface p-4">
                    <h3>{edit.name}</h3>
                    <form
                      className="grid gap-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        if (!window.confirm(t("staff.confirmAction"))) return;
                        if (!counting)
                          void send("edit", {
                            id: edit.id,
                            name: f.get("name"),
                            description: f.get("description"),
                            price: Number(f.get("price")),
                            version: edit.version,
                          });
                        else
                          void send("count", {
                            id: edit.id,
                            expected: edit.stock,
                            quantity: Number(f.get("quantity")),
                            note: f.get("note"),
                          });
                      }}
                    >
                      {!counting ? (
                        <>
                          <label>
                            {t("merchant.product_name")}
                            <Input name="name" required maxLength={160} defaultValue={edit.name} />
                          </label>
                          <label>
                            {t("merchant.description")}
                            <Textarea
                              name="description"
                              maxLength={4000}
                              defaultValue={edit.description ?? ""}
                            />
                          </label>
                          <label>
                            {t("merchant.price")}
                            <Input
                              name="price"
                              type="number"
                              required
                              min={(edit.sale_price ?? 0) + 1}
                              max={2147483647}
                              defaultValue={edit.price}
                            />
                          </label>
                        </>
                      ) : (
                        <>
                          <label>
                            {t("staff.count")}
                            <Input name="quantity" type="number" min={0} max={999999} required />
                          </label>
                          <label>
                            {t("staff.note")}
                            <Input name="note" maxLength={200} />
                          </label>
                        </>
                      )}
                      <Button type="submit">{t("common.save")}</Button>
                      <Button type="button" variant="outline" onClick={() => select(undefined)}>
                        {t("common.cancel")}
                      </Button>
                    </form>
                  </div>
                )}
                {pager}
              </>
            )}
            {tool === "chat" && (
              <InboxScreen
                selectedId={thread?.id ?? null}
                list={
                  <>
                    <ul className="min-h-0 overflow-y-auto">
                      {(thread ? conversations : (visible as Thread[])).map((c) => (
                        <li key={c.id} className="border-b">
                          <button
                            onClick={() => {
                              if (!thread) remember(visible as Thread[]);
                              type("");
                              open(c);
                              page(0);
                            }}
                            className="flex w-full items-center gap-3 p-3 text-left"
                          >
                            <InboxAvatar
                              name={c.customer_name || t("chat.customer")}
                              className="size-11"
                            />
                            <span className="min-w-0">
                              <strong>{c.customer_name || t("chat.customer")}</strong>
                              <span className="block truncate">{c.last_message}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {!thread && pager}
                  </>
                }
              >
                {thread ? (
                  <>
                    {" "}
                    <div className="flex gap-3 items-center">
                      <Button
                        variant="outline"
                        onClick={() => {
                          open(undefined);
                          page(0);
                          type("");
                        }}
                      >
                        {t("common.back")}
                      </Button>
                      <strong className="wrap-anywhere">
                        {thread.customer_name || t("chat.customer")}
                      </strong>
                    </div>
                    <div className="flex-1 overflow-y-auto grid gap-2 p-3">
                      {[...(visible as Message[])].reverse().map((msg) => (
                        <ShopBubble
                          key={msg.id}
                          id={msg.id}
                          mine={!msg.customer}
                          at={msg.created_at}
                          time={new Date(msg.created_at).toLocaleString(
                            lang === "my" ? "my-MM" : "en-GB",
                            { timeZone: "Asia/Yangon" },
                          )}
                        >
                          {msg.body}
                        </ShopBubble>
                      ))}
                    </div>
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (message.trim()) {
                          void send("reply", { id: thread.id, body: message.trim() });
                          page(0);
                        }
                      }}
                    >
                      <Textarea
                        aria-label={t("chat.placeholder")}
                        value={message}
                        onChange={(e) => type(e.target.value)}
                        required
                        maxLength={2000}
                        placeholder={t("chat.placeholder")}
                      />
                      <Button type="submit" disabled={!message.trim()}>
                        {t("chat.send")}
                      </Button>
                    </form>
                    {pager}
                  </>
                ) : (
                  <p className="m-auto">{t("chat.pick")}</p>
                )}
              </InboxScreen>
            )}
            {!visible.length && tool !== "reports" && <p>{t("staff.noResults")}</p>}
          </fieldset>
        </>
      )}
    </section>
  );
}
