import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Send } from "lucide-react";
import { useApp } from "@/lib/app-state";
import {
  advanceChatRead,
  compareTime,
  conversationCursor,
  deliverMessage,
  getConversationPage,
  getMessagePage,
  getOrCreateConversation,
  inboxKey,
  isUnread,
  mergeChatRows,
  messageCursor,
  readField,
  recordNotificationRead,
  threadKey,
  type ChatScope,
  type ChatSide,
  type Conversation,
  type Message,
  type MessageIntent,
} from "@/lib/chat-data";
import { useChatPages } from "@/lib/use-chat-pages";
import { ErrorBox } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const POLL = 4000; // Same-origin Supabase relay does not carry Realtime sockets.

type ProductRef = { id: string; name: string };
type ThreadProps = {
  conversationId: string;
  side: ChatSide;
  shopId: string;
  product?: ProductRef | null;
  onRead?: (timestamp: string) => void;
};

function getIntent(key: string): MessageIntent | null {
  try {
    const saved: Partial<MessageIntent> | null = JSON.parse(sessionStorage.getItem(key) ?? "null");
    return saved &&
      typeof saved.id === "string" &&
      typeof saved.body === "string" &&
      typeof saved.draft === "string" &&
      (saved.productId === null || typeof saved.productId === "string")
      ? { id: saved.id, body: saved.body, draft: saved.draft, productId: saved.productId }
      : null;
  } catch {
    return null;
  }
}

function keepIntent(key: string, intent: MessageIntent | null) {
  try {
    if (intent) sessionStorage.setItem(key, JSON.stringify(intent));
    else sessionStorage.removeItem(key);
  } catch {
    // Retry remains available in this open thread if browser storage is blocked.
  }
}

export function ChatThread(props: ThreadProps) {
  const { session } = useApp();
  if (!session) return null;
  const scope = { account: session.user.id, side: props.side, shopId: props.shopId };
  return (
    <Thread
      key={JSON.stringify(threadKey(scope, props.conversationId))}
      {...props}
      scope={scope}
      token={session.access_token}
    />
  );
}

function Thread({
  scope,
  token,
  conversationId,
  product,
  onRead,
}: ThreadProps & { scope: ChatScope; token: string }) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const key = threadKey(scope, conversationId);
  const storageKey = `bm.chat.send:${JSON.stringify(key)}`;
  const [pending, setPending] = useState(() => getIntent(storageKey));
  const [text, setText] = useState(() => pending?.draft ?? "");
  const [attach, setAttach] = useState(product ?? null);
  const [delivery, setDelivery] = useState<
    "idle" | "sending" | "sent" | "rejected" | "unconfirmed"
  >(pending ? "unconfirmed" : "idle");
  const [confirmed, setConfirmed] = useState<Message[]>([]);
  const sending = useRef(false);
  const reading = useRef(false);
  const readThrough = useRef<string | null>(null);
  const follow = useRef(true);
  const scrollBox = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const [atBottom, setAtBottom] = useState(false);
  const [visible, setVisible] = useState(() => typeof document !== "undefined" && !document.hidden);
  const history = useChatPages(
    key,
    messageCursor,
    (request, signal) => getMessagePage(token, conversationId, request, signal),
    POLL,
  );
  const rows = mergeChatRows(messageCursor, history.records, confirmed);
  const latest = rows[0];
  const oldestId = rows.at(-1)?.id;
  const lastTimestamp = latest?.created_at;
  const lastId = latest?.id;

  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  const measure = () => {
    const box = scrollBox.current;
    if (!box) return;
    const bottom = box.scrollHeight - box.scrollTop - box.clientHeight <= 8;
    follow.current = bottom;
    setAtBottom(bottom);
  };

  useLayoutEffect(() => {
    const box = scrollBox.current;
    if (!box) return;
    const saved = anchor.current;
    anchor.current = null;
    if (saved) {
      const node = [...box.querySelectorAll<HTMLElement>("[data-chat-message]")].find(
        (el) => el.dataset["chatMessage"] === saved.id,
      );
      if (node) box.scrollTop += node.getBoundingClientRect().top - saved.top;
    } else if (follow.current) {
      box.scrollTop = box.scrollHeight;
    }
    measure();
  }, [lastId, oldestId, history.hasOlder, delivery]);

  useEffect(() => {
    if (
      !atBottom ||
      !visible ||
      !lastTimestamp ||
      reading.current ||
      (readThrough.current && compareTime(lastTimestamp, readThrough.current) <= 0)
    )
      return;
    reading.current = true;
    void advanceChatRead(scope, token, conversationId, lastTimestamp)
      .then(() => {
        readThrough.current = lastTimestamp;
        onRead?.(lastTimestamp);
        void recordNotificationRead(qc, scope.account, conversationId, scope.side, lastTimestamp);
      })
      .catch(() => {
        /* Keep unread state until the server acknowledges the update. */
      })
      .finally(() => {
        reading.current = false;
      });
  }, [
    atBottom,
    visible,
    lastTimestamp,
    history.newest.dataUpdatedAt,
    scope,
    token,
    conversationId,
    qc,
    onRead,
  ]);

  const loadOlder = () =>
    void history.loadOlder(() => {
      const box = scrollBox.current;
      if (!box) return;
      const top = box.getBoundingClientRect().top;
      const first = [...box.querySelectorAll<HTMLElement>("[data-chat-message]")].find(
        (node) => node.getBoundingClientRect().bottom > top,
      );
      const id = first?.dataset["chatMessage"];
      if (id && first) anchor.current = { id, top: first.getBoundingClientRect().top };
    });

  const attachmentPrefix = attach ? `[${attach.name}]\n` : "";
  const send = async () => {
    if (sending.current || (!pending && !text.trim())) return;
    const intent = pending ?? {
      id: crypto.randomUUID(),
      body: attachmentPrefix + text.trim(),
      productId: attach?.id ?? null,
      draft: text,
    };
    sending.current = true;
    setPending(intent);
    keepIntent(storageKey, intent);
    setDelivery("sending");
    try {
      const result = await deliverMessage(scope, token, conversationId, intent);
      setDelivery(result.status);
      if (result.status === "unconfirmed") return;
      keepIntent(storageKey, null);
      setPending(null);
      if (result.status === "sent") {
        follow.current = true;
        setConfirmed((sent) => [...sent, result.message]);
        setText("");
        setAttach(null);
        void qc.invalidateQueries({ queryKey: key, exact: true });
        void qc.invalidateQueries({ queryKey: inboxKey(scope), exact: true });
        void qc.invalidateQueries({ queryKey: ["notify-feed", scope.account], exact: true });
      }
    } finally {
      sending.current = false;
    }
  };

  const fmt = (value: string) =>
    new Date(value).toLocaleString(lang === "my" ? "my-MM" : "en-GB", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollBox}
        onScroll={measure}
        role="region"
        aria-label={t("chat.title")}
        tabIndex={0}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-page-canvas p-4 [overflow-anchor:none]"
      >
        {history.newest.isPending && !rows.length && (
          <p role="status" className="text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        )}
        {history.newest.isError && <ErrorBox onRetry={() => void history.newest.refetch()} />}
        {history.newest.isSuccess && !rows.length && (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("chat.empty")}</p>
        )}
        {history.hasOlder && (
          <div className="text-center">
            {history.olderError && (
              <p role="alert" className="text-sm text-destructive">
                {t("common.error")}
              </p>
            )}
            <Button size="sm" variant="outline" disabled={history.loadingOlder} onClick={loadOlder}>
              {t(
                history.loadingOlder
                  ? "common.loading"
                  : history.olderError
                    ? "common.retry"
                    : "chat.older",
              )}
            </Button>
          </div>
        )}
        {[...rows].reverse().map((message) => {
          const mine = message.sender_id === scope.account;
          return (
            <div
              key={message.id}
              data-chat-message={message.id}
              className={cn("flex flex-col", mine ? "items-end" : "items-start")}
            >
              <div
                className={cn(
                  "max-w-[85%] whitespace-pre-line break-words rounded-2xl px-3.5 py-2 text-sm",
                  mine
                    ? "rounded-br-sm bg-primary text-primary-foreground"
                    : "rounded-bl-sm border border-hairline bg-card text-foreground shadow-soft",
                )}
              >
                {message.body}
                {message.product_id && (
                  <Link
                    to="/p/$id"
                    params={{ id: message.product_id }}
                    className={cn(
                      "mt-1 block text-xs underline",
                      mine ? "text-primary-foreground/90" : "text-primary",
                    )}
                  >
                    {t("chat.view_product")}
                  </Link>
                )}
              </div>
              <time
                dateTime={message.created_at}
                className="mt-0.5 px-1 text-xs text-muted-foreground"
              >
                {fmt(message.created_at)}
              </time>
            </div>
          );
        })}
      </div>
      <form
        className="shrink-0 border-t border-hairline bg-card p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {attach && !pending && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-primary-soft px-3 py-1.5 text-xs">
            <span className="truncate">
              {t("chat.about")}: <b>{attach.name}</b>
            </span>
            <button
              type="button"
              className="min-h-8 min-w-8 text-muted-foreground"
              onClick={() => setAttach(null)}
              aria-label={t("chat.remove_attachment")}
            >
              ×
            </button>
          </div>
        )}
        {delivery !== "idle" && (
          <p
            role="status"
            className={cn(
              "mb-2 text-xs",
              delivery === "rejected" || delivery === "unconfirmed"
                ? "text-destructive"
                : "text-muted-foreground",
            )}
          >
            {t(
              delivery === "rejected"
                ? "chat.send_error"
                : delivery === "unconfirmed"
                  ? "chat.send_unconfirmed"
                  : delivery === "sending"
                    ? "chat.sending"
                    : "chat.sent",
            )}
          </p>
        )}
        <div className="flex items-center gap-2">
          <input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setDelivery("idle");
            }}
            maxLength={Math.max(0, Math.min(1900, 2000 - attachmentPrefix.length))}
            aria-label={t("chat.placeholder")}
            placeholder={t("chat.placeholder")}
            readOnly={!!pending}
            className="h-11 min-w-0 flex-1 rounded-full border border-hairline bg-page-canvas px-4 text-sm focus:border-primary"
          />
          {delivery === "unconfirmed" ? (
            <Button type="submit" size="sm">
              {t("chat.retry_send")}
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className="size-11 shrink-0 rounded-full"
              disabled={!text.trim() || !!pending}
              aria-label={t("chat.send")}
            >
              <Send className="size-4" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

type ShopChatProps = {
  shopId: string;
  shopName: string;
  ownerId?: string;
  product?: ProductRef;
  className?: string;
  iconOnly?: boolean;
};

export function ChatWithShop(props: ShopChatProps) {
  const { session } = useApp();
  if (props.ownerId && session?.user.id === props.ownerId) return null;
  return (
    <ShopChat
      key={JSON.stringify([session?.user.id, props.shopId, props.product?.id])}
      {...props}
    />
  );
}

function ShopChat({ shopId, shopName, product, className, iconOnly }: ShopChatProps) {
  const { t, session } = useApp();
  const [open, setOpen] = useState(false);
  const account = session?.user.id ?? "";
  const conversation = useQuery({
    queryKey: ["chat-conversation", account, shopId],
    enabled: open && !!session,
    staleTime: Infinity,
    retry: false,
    queryFn: () =>
      getOrCreateConversation(
        { account, side: "customer", shopId },
        session!.access_token,
        product?.id,
        session!.user.email ?? null,
      ),
  });
  const trigger = (
    <>
      <MessageCircle className={iconOnly ? "size-5" : "size-4"} />
      {!iconOnly && t("chat.with_shop")}
    </>
  );
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {session ? (
        <SheetTrigger asChild>
          <Button
            variant="outline"
            size={iconOnly ? "icon" : "default"}
            aria-label={t("chat.with_shop")}
            className={cn("gap-2", className)}
          >
            {trigger}
          </Button>
        </SheetTrigger>
      ) : (
        <Button
          asChild
          variant="outline"
          size={iconOnly ? "icon" : "default"}
          aria-label={t("chat.with_shop")}
          className={cn("gap-2", className)}
        >
          <Link to="/auth">{trigger}</Link>
        </Button>
      )}
      <SheetContent side="right" className="flex min-h-0 w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="shrink-0 border-b p-4">
          <SheetTitle>{shopName}</SheetTitle>
        </SheetHeader>
        {conversation.data ? (
          <ChatThread
            conversationId={conversation.data}
            side="customer"
            shopId={shopId}
            product={product ?? null}
          />
        ) : conversation.isError ? (
          <ErrorBox onRetry={() => void conversation.refetch()} />
        ) : (
          <p role="status" className="p-6 text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function ChatInbox({ side, shopId }: { side: ChatSide; shopId?: string }) {
  const { session } = useApp();
  if (!session || (side === "shop" && !shopId)) return null;
  const scope = { account: session.user.id, side, shopId: shopId ?? "" };
  return <Inbox key={JSON.stringify(inboxKey(scope))} scope={scope} token={session.access_token} />;
}

function Inbox({ scope, token }: { scope: ChatScope; token: string }) {
  const { t } = useApp();
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [read, setRead] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<string | null>(null);
  const listBox = useRef<HTMLUListElement>(null);
  const list = useChatPages(
    inboxKey(scope),
    conversationCursor,
    (request, signal) => getConversationPage(token, scope, request, signal),
    POLL * 2,
  );
  const current = list.records.find((row) => row.id === selected?.id) ?? selected;
  const selectedId = current?.id ?? null;
  useLayoutEffect(() => {
    if (selectedId) heading.current?.focus({ preventScroll: true });
    else if (previous.current) {
      const button = [
        ...(listBox.current?.querySelectorAll<HTMLButtonElement>("[data-conversation]") ?? []),
      ].find((row) => row.dataset["conversation"] === previous.current);
      button?.focus();
    }
    previous.current = selectedId;
  }, [selectedId]);

  const title = (row: Conversation) =>
    scope.side === "shop"
      ? row.customer_name || t("chat.customer")
      : row.shops?.name || t("chat.shop");
  const unread = (row: Conversation) => {
    const marker = read[row.id];
    return isUnread(
      marker && compareTime(marker, row[readField(scope.side)]) > 0
        ? { ...row, [readField(scope.side)]: marker }
        : row,
      scope.side,
    );
  };
  if (list.newest.isPending)
    return (
      <p role="status" className="py-10 text-center text-sm text-muted-foreground">
        {t("common.loading")}
      </p>
    );
  if (list.newest.isError && !list.records.length)
    return <ErrorBox onRetry={() => void list.newest.refetch()} />;
  if (!list.records.length)
    return (
      <p className="surface p-8 text-center text-sm text-muted-foreground shadow-marketplace">
        {t("chat.no_conversations")}
      </p>
    );

  return (
    <div className="surface grid h-[70dvh] min-h-0 grid-rows-[minmax(0,1fr)] overflow-hidden shadow-marketplace md:grid-cols-[280px_minmax(0,1fr)]">
      <ul
        ref={listBox}
        className={cn(
          "min-h-0 overflow-y-auto overscroll-contain md:border-r",
          selectedId && "hidden md:block",
        )}
      >
        {list.newest.isError && (
          <li>
            <ErrorBox onRetry={() => void list.newest.refetch()} />
          </li>
        )}
        {list.records.map((row) => (
          <li key={row.id}>
            <button
              data-conversation={row.id}
              onClick={() => setSelected(row)}
              aria-current={selectedId === row.id || undefined}
              className={cn(
                "flex w-full flex-col items-start gap-0.5 border-b border-hairline px-4 py-3 text-left hover:bg-primary-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                selectedId === row.id && "bg-primary-soft",
              )}
            >
              <span className="flex w-full items-center gap-2 text-sm font-semibold">
                <span className="truncate">{title(row)}</span>
                {unread(row) && (
                  <span
                    className="ml-auto size-2.5 shrink-0 rounded-full bg-gold"
                    role="img"
                    aria-label={t("chat.new")}
                  />
                )}
              </span>
              <span className="line-clamp-1 text-xs text-muted-foreground">{row.last_message}</span>
            </button>
          </li>
        ))}
        {list.hasOlder && (
          <li className="space-y-1 p-3 text-center">
            {list.olderError && (
              <p role="alert" className="text-sm text-destructive">
                {t("common.error")}
              </p>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={list.loadingOlder}
              onClick={() => void list.loadOlder()}
            >
              {t(
                list.loadingOlder
                  ? "common.loading"
                  : list.olderError
                    ? "common.retry"
                    : "chat.more_conversations",
              )}
            </Button>
          </li>
        )}
      </ul>
      <div className={cn("min-h-0 min-w-0 flex-col", selectedId ? "flex" : "hidden md:flex")}>
        {current ? (
          <>
            <div className="flex shrink-0 items-center gap-3 border-b border-hairline px-3 py-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                ← {t("chat.back")}
              </Button>
              <h2 ref={heading} tabIndex={-1} className="min-w-0 truncate font-semibold">
                {scope.side === "customer" && current.shops?.slug ? (
                  <Link
                    to="/shops/$slug"
                    params={{ slug: current.shops.slug }}
                    className="underline"
                  >
                    {title(current)}
                  </Link>
                ) : (
                  title(current)
                )}
              </h2>
            </div>
            <ChatThread
              conversationId={current.id}
              side={scope.side}
              shopId={current.shop_id}
              onRead={(at) => setRead((currentRead) => ({ ...currentRead, [current.id]: at }))}
            />
          </>
        ) : (
          <p className="m-auto text-sm text-muted-foreground">{t("chat.pick")}</p>
        )}
      </div>
    </div>
  );
}
