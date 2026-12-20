import {ShopShell} from "./shop-shell";import {ShoppingIcon} from "./shopping-icon";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  ClipboardList,
  Package,
  Boxes,
  ChartColumn,
  MessagesSquare,
  Store,
  ListChecks,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/lib/app-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  staffAccess,
  staffTools,
  toolLabels,
  type Tool,
  type Assignment,
} from "@/lib/staff-access";
import {
  formatMMK,
  effectivePrice,
  merchantNextStatuses,
  yangonDay,
  PAY_METHODS,
  cashChange,
  type PayMethod,
  type OrderStatus,
  type DeliveryMethod,
} from "@/lib/domain/rules";
import { toast } from "sonner";

const icons = {
  orders: ()=> <span className="[&_svg]:size-4"><ShoppingIcon name="orders"/></span>,
  manage: ListChecks,
  pos: Store,
  products: Package,
  stock: Boxes,
  reports: ChartColumn,
  chat: ()=> <span className="[&_svg]:size-4"><ShoppingIcon name="chat"/></span>,
};
export function StaffTools({
  shop,
  account,
  children,
}: {
  shop: Assignment;
  account: string;
  children: ReactNode;
}) {
  const { t } = useApp();
  const allowed = staffTools.filter((k) => (k === "orders" ? shop.orders : shop.tools.includes(k)));
  const [tab, set] = useState<Tool>();
  const selected = tab && allowed.includes(tab) ? tab : allowed[0];
  if (!selected) return <p>{t("staff.none")}</p>;
 const identity=<div className="wrap-anywhere"><h1 className="font-semibold">{shop.shop}</h1><p className="text-sm text-muted-foreground">{shop.name} · {t("staff.workspace")}</p></div>
 return (<ShopShell<Tool> active={selected} tiles={allowed.map(id=>({id,icon:icons[id],label:t(toolLabels[id]),n:0}))} Item={({id,...props})=><button type="button" onClick={()=>set(id)} {...props}/>} identity={identity} header={<div className="mb-2 border-b pb-2 md:hidden">{identity}</div>}>
      {selected === "orders" ? (
        children
      ) : (
        <Panel key={selected} tool={selected} shop={shop} account={account} />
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
type Queue = { order_no: number; status: OrderStatus; delivery_method: DeliveryMethod };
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
  tool: Exclude<Tool, "orders">;
  shop: Assignment;
  account: string;
}) {
  const { t, lang } = useApp();
  const cache = useQueryClient();
  const [day, date] = useState(() => yangonDay());
  const [offset, page] = useState(0);
  const [q, search] = useState("");
  const [thread, open] = useState<Thread>();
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
  const kind = thread ? "thread" : tool === "manage" ? "queue" : tool;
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
    ],
    queryFn: () =>
      staffAccess<ResponseData>(kind, {
        slug: shop.slug,
        membership: shop.membership,
        offset,
        q,
        day,
        id: thread?.id,
      }),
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
  const catalog = tool === "pos" || tool === "products" || tool === "stock";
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
            {tool === "pos" && !!cart.length && (
              <form
                className="surface grid gap-3 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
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
              >
                {cart.map(({ p, qty }) => (
                  <div key={p.id} className="flex flex-wrap gap-2 items-center">
                    <span className="flex-1 wrap-anywhere">
                      {p.name} · {amount(effectivePrice(p) * qty)}
                    </span>
                    <Input
                      aria-label={t("product.quantity") + " " + p.name}
                      className="w-20"
                      required
                      type="number"
                      value={qty}
                      min={1}
                      max={Math.min(999, p.stock)}
                      onChange={(e) => {
                        if (e.target.value) quantity(p, Number(e.target.value));
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={t("staff.remove") + " " + p.name}
                      onClick={() => quantity(p, 0)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <strong className="text-lg text-price">
                  {t("pos.total")} · {amount(total)}
                </strong>
                <label>
                  {t("pos.pay")}
                  <select
                    className="block w-full bg-card text-foreground rounded-xl border p-3"
                    value={pay}
                    onChange={(e) => method(e.target.value as PayMethod)}
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(`pay.${m}`)}
                      </option>
                    ))}
                  </select>
                </label>
                {pay === "cash" && (
                  <label>
                    {t("pos.received")}
                    <Input
                      value={cash}
                      type="number"
                      max={2147483647}
                      min={total}
                      onChange={(e) => receive(e.target.value)}
                    />
                  </label>
                )}
                {change === "too_low" ? (
                  <p>{t("pos.too_low")}</p>
                ) : (
                  change !== null && (
                    <p>
                      {t("pos.change")} · {amount(change)}
                    </p>
                  )
                )}
                <Button
                  type="submit"
                  className="min-h-11"
                  disabled={total > 2147483647 || change === "too_low"}
                >
                  {t("pos.finish")}
                </Button>
              </form>
            )}
            {catalog && (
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
            )}
            {tool === "reports" && (
              <>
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
                <h3>{t("staff.sales")}</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["pos", "online"] as const).map((k) => {
                    const stats = query.data?.[k];
                    return (
                      stats && (
                        <article key={k} className="surface grid gap-2 p-5">
                          <h3>
                            {t(k === "pos" ? "pos.tab" : "merchant.orders")} · {stats.count}
                          </h3>
                          <strong className="text-2xl text-price">{amount(stats.total)}</strong>
                        </article>
                      )
                    );
                  })}
                </div>
              </>
            )}
            {tool === "manage" &&
              (visible as Queue[]).map((o) => (
                <article
                  key={o.order_no}
                  className="surface p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <strong>{t("orders.number", { n: o.order_no })}</strong>
                    <p>
                      {t(("orders." + o.delivery_method) as "orders.pickup" | "orders.delivery")} ·{" "}
                      {t(`status.${o.status}`)}
                    </p>
                  </div>
                  {merchantNextStatuses(o.status, o.delivery_method)
                    .filter((s) => s !== "cancelled")
                    .map((status) => (
                      <Button
                        className="whitespace-normal h-auto min-h-11"
                        key={status}
                        onClick={() => {
                          if (
                            window.confirm(
                              t("staff.confirmAction") +
                                " #" +
                                o.order_no +
                                " → " +
                                t(`status.${status}`),
                            )
                          )
                            void send("advance", {
                              number: o.order_no,
                              expected: o.status,
                              status,
                            });
                        }}
                      >
                        {t("merchant.next_status")} · {t(`status.${status}`)}
                      </Button>
                    ))}
                </article>
              ))}
            {catalog && (
              <div className="grid items-start gap-3 sm:grid-cols-2">
                {(visible as Product[]).map((p) => (
                  <article className="surface min-w-0 grid gap-3 p-4 wrap-anywhere" key={p.id}>
                    <h3 className="font-semibold">{p.name}</h3>
                    {tool !== "stock" && (
                      <p className="text-price font-semibold">{amount(effectivePrice(p))}</p>
                    )}
                    {tool !== "products" && <p>{t("pos.stock_n", { n: p.stock })}</p>}
                    {tool === "pos" ? (
                      <Button
                        disabled={
                          !p.stock ||
                          effectivePrice(p) <= 0 ||
                          cart.length >= 100 ||
                          (cart.find((l) => l.p.id === p.id)?.qty ?? 0) >= Math.min(999, p.stock)
                        }
                        onClick={() =>
                          quantity(p, (cart.find((l) => l.p.id === p.id)?.qty ?? 0) + 1)
                        }
                      >
                        {t("staff.addItem")}
                      </Button>
                    ) : edit?.id !== p.id ? (
                      <Button variant="outline" onClick={() => select(p)}>
                        {t(tool === "products" ? "common.edit" : "staff.count")}
                      </Button>
                    ) : (
                      <form
                        className="grid gap-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          if (!window.confirm(t("staff.confirmAction"))) return;
                          if (tool === "products")
                            void send("edit", {
                              id: p.id,
                              name: f.get("name"),
                              description: f.get("description"),
                              price: Number(f.get("price")),
                              version: edit.version,
                            });
                          else
                            void send("count", {
                              id: p.id,
                              expected: edit.stock,
                              quantity: Number(f.get("quantity")),
                              note: f.get("note"),
                            });
                        }}
                      >
                        {tool === "products" ? (
                          <>
                            <label>
                              {t("merchant.product_name")}
                              <Input
                                name="name"
                                required
                                maxLength={160}
                                defaultValue={edit.name}
                              />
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
                    )}
                  </article>
                ))}
              </div>
            )}
            {tool === "chat" &&
              (thread ? (
                <>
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
                  <div className="grid gap-2">
                    {[...(visible as Message[])].reverse().map((msg) => (
                      <p
                        key={msg.id}
                        className={
                          "max-w-[85%] whitespace-pre-wrap wrap-anywhere rounded-2xl p-3 " +
                          (msg.customer
                            ? "bg-card justify-self-start"
                            : "bg-primary-soft justify-self-end")
                        }
                      >
                        {msg.body}
                        <time className="block text-xs mt-2 text-muted-foreground">
                          {new Date(msg.created_at).toLocaleString(
                            lang === "my" ? "my-MM" : "en-GB",
                            { timeZone: "Asia/Yangon" },
                          )}
                        </time>
                      </p>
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
                </>
              ) : (
                (visible as Thread[]).map((c) => (
                  <button
                    key={c.id}
                    className="surface grid gap-1 text-left p-4 min-w-0"
                    onClick={() => {
                      open(c);
                      page(0);
                    }}
                  >
                    <strong>{c.customer_name || t("chat.customer")}</strong>
                    <span className="truncate text-muted-foreground">{c.last_message}</span>
                  </button>
                ))
              ))}
            {!visible.length && tool !== "reports" && <p>{t("staff.noResults")}</p>}
            {(offset > 0 || rows.length > 30) && (
              <div className="flex justify-between gap-3">
                <Button variant="outline" disabled={!offset} onClick={() => page(offset - 30)}>
                  {t("common.back")}
                </Button>
                <Button
                  variant="outline"
                  disabled={rows.length <= 30}
                  onClick={() => page(offset + 30)}
                >
                  {t("staff.next")}
                </Button>
              </div>
            )}
          </fieldset>
        </>
      )}
    </section>
  );
}
