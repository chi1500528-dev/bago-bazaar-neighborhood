import { useChatReceipts } from "@/lib/use-chat-receipts";
import { Attachment } from "./chat-player";
import { useMediaComposer } from "./chat-media";
import { QuoteBar, ConversationActions, MessageActions } from "./chat-actions";
import { useAction, rpc, useChanges, useClears } from "@/lib/use-chat-context";
import { bagoDay, fullDate, shortTime, relativeDay } from "@/lib/domain/dates";
import { DESK_QUERY } from "@/hooks/use-media-query";
import { ShopAvatar } from "./shop-identity";
import { staffUnreadKey, workspace, type StaffScope } from "@/lib/staff-workspace";
import { ShopBubble } from "./shop-parts";
import { ShoppingIcon } from "./shopping-icon";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { shopChatReturn } from "@/lib/domain/auth-return";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  Clock3,
  Mail,
  MailOpen,
  MoreVertical,
  Pin,
  PinOff,
  Search,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import {
  advanceChatRead,
  compareTime,
  conversationCursor,
  deliverMessage,
  getConversationPage,
  getMessagePage,
  getOrCreateConversation,
  customerThread,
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
import {
  chatStatesKey,
  getChatStates,
  getConversationsByIds,
  markChatUnread,
  setChatState,
} from "@/lib/chat-manage";
import { UNREAD_MARKER, arrangeInbox, chatFlags, type InboxView } from "@/lib/domain/chat";
import { QuickReplies } from "@/components/site/chat-quick-replies";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorBox } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { MediaImg } from "./bits";
import { productQuery } from "@/lib/queries";
import { formatMMK, effectivePrice } from "@/lib/domain/rules";
import { cn } from "@/lib/utils";

const POLL = 4000; // Same-origin Supabase relay does not carry Realtime sockets.

function ProductInquiry({ id }: { id: string }) {
  const { lang, t } = useApp();
  const product = useQuery(productQuery(id));
  const p = product.data;
  if (!p)
    return (
      <span className="block text-xs">
        {product.isPending ? t("common.loading") : t("chat.ui_product_unavailable")}
      </span>
    );
  return (
    <Link
      to="/p/$id"
      params={{ id }}
      className="my-1 flex min-w-0 items-center gap-2 rounded-xl border border-hairline bg-card p-2 text-foreground"
    >
      <MediaImg path={p.images[0]} alt="" className="size-12 shrink-0 rounded-lg object-contain" />
      <span className="min-w-0">
        <span className="block truncate text-sm">{p.name}</span>
        <strong className="block text-sm text-price">{formatMMK(effectivePrice(p), lang)}</strong>
      </span>
    </Link>
  );
}
export type Entry = { row: Conversation; product: ProductRef | null; draft: string };
type ProductRef = { id: string; name: string };
type ThreadProps = {
  staff?: StaffScope | undefined;
  conversationId: string;
  side: ChatSide;
  shopId: string;
  product?: ProductRef | null;
  draft?: string;
  onRead?: (timestamp: string) => void;
};

const dayKey = (value: string) => bagoDay(value);

function Avatar({ name, className }: { name: string; className?: string }) {
  const first = [...name.trim()][0] ?? "?";
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold uppercase text-primary",
        className,
      )}
    >
      {first}
    </span>
  );
}

function getIntent(key: string): MessageIntent | null {
  try {
    const saved: Partial<MessageIntent> | null = JSON.parse(sessionStorage.getItem(key) ?? "null");
    return saved &&
      typeof saved.id === "string" &&
      typeof saved.body === "string" &&
      typeof saved.draft === "string" &&
      (saved.productId === null || typeof saved.productId === "string")
      ? {
          id: saved.id,
          body: saved.body,
          draft: saved.draft,
          productId: saved.productId,
          replyTo: typeof saved.replyTo === "string" ? saved.replyTo : undefined,
        }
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
  staff,
  scope,
  token,
  conversationId,
  product,
  draft,
  onRead,
}: ThreadProps & { scope: ChatScope; token: string }) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const key = threadKey(scope, conversationId);
  const storageKey = `bm.chat.send:${JSON.stringify(key)}`;
  const [pending, setPending] = useState(() => getIntent(storageKey));
  const [replyTo, quote] = useState<string | undefined>(pending?.replyTo);
  const act = useAction(conversationId);
  const [text, setText] = useState(() => pending?.draft ?? draft ?? "");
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
  const field = useRef<HTMLInputElement>(null);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const [atBottom, setAtBottom] = useState(false);
  const [visible, setVisible] = useState(() => typeof document !== "undefined" && !document.hidden);
  const history = useChatPages(
    key,
    messageCursor,
    (request, signal) =>
      staff
        ? workspace<Message[]>(staff, "messages", { id: conversationId, ...request })
        : getMessagePage(token, conversationId, request, signal),
    POLL,
  );
  const loaded = mergeChatRows(messageCursor, confirmed, history.records);
  const changes = useChanges(scope.account, conversationId, loaded);
  const rows = (
    changes.isError || (staff && history.newest.isError) ? [] : changes.data ? loaded : confirmed
  ).filter(
    (x) =>
      (!changes.isPlaceholderData ||
        changes.data?.checked.has(x.id) ||
        confirmed.some((sent) => sent.id === x.id)) &&
      !changes.data?.items[x.id]?.hidden &&
      (!changes.data?.cleared || compareTime(x.created_at, changes.data.cleared) > 0),
  );
  useChatReceipts(
    scrollBox,
    scope.account,
    conversationId,
    history.newest.isError ||
      changes.isError ||
      changes.isPlaceholderData ||
      !changes.data?.read_ids
      ? ""
      : rows
          .filter(
            (x) =>
              x.sender_id !== scope.account &&
              changes.data?.checked.has(x.id) &&
              !changes.data.items[x.id]?.removed,
          )
          .map((x) => x.id)
          .join(","),
  );
  const latest = loaded[0];
  const oldestId = rows.at(-1)?.id;
  const lastTimestamp = latest?.created_at;
  const lastId = latest?.id;

  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  // Keyboard and preview changes resize the scroll region without changing its
  // messages. Follow the latest row only if the reader was already at the end.
  useLayoutEffect(() => {
    const box = scrollBox.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (follow.current && !anchor.current) box.scrollTop = box.scrollHeight;
    });
    observer.observe(box);
    return () => observer.disconnect();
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
    if (changes.isPlaceholderData && anchor.current) return;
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
  }, [
    lastId,
    oldestId,
    history.hasOlder,
    delivery,
    changes.isPlaceholderData,
    rows.length,
    replyTo,
  ]);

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
    void (
      staff
        ? workspace(staff, "flag", { id: conversationId, read_at: lastTimestamp })
        : advanceChatRead(scope, token, conversationId, lastTimestamp)
    )
      .then(() => {
        readThrough.current = lastTimestamp;
        onRead?.(lastTimestamp);
        if (staff) void qc.invalidateQueries({ queryKey: staffUnreadKey(staff) });
        else
          void recordNotificationRead(qc, scope.account, conversationId, scope.side, lastTimestamp);
      })
      .catch(() => {
        /* Keep unread state until the server acknowledges the update. */
      })
      .finally(() => {
        reading.current = false;
      });
  }, [
    staff,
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

  const requestOlder = history.loadOlder;
  const loadOlder = useCallback(
    () =>
      void requestOlder(() => {
        const box = scrollBox.current;
        if (!box) return;
        const top = box.getBoundingClientRect().top;
        const first = [...box.querySelectorAll<HTMLElement>("[data-chat-message]")].find(
          (node) => node.getBoundingClientRect().bottom > top,
        );
        const id = first?.dataset["chatMessage"];
        if (id && first) anchor.current = { id, top: first.getBoundingClientRect().top };
      }),
    [requestOlder],
  );

  const [jumpId, jump] = useState<string>();
  const pagesLeft = useRef(0);
  function locate(id: string) {
    pagesLeft.current = 30;
    jump(id);
  }
  useEffect(() => {
    if (!jumpId || history.loadingOlder || changes.isPlaceholderData) return;
    const node = [
      ...(scrollBox.current?.querySelectorAll<HTMLElement>("[data-chat-message]") ?? []),
    ].find((x) => x.dataset["chatMessage"] === jumpId);
    if (node) {
      follow.current = false;
      const box = scrollBox.current!;
      box.scrollTop +=
        node.getBoundingClientRect().top -
        box.getBoundingClientRect().top -
        (box.clientHeight - node.offsetHeight) / 2;
      node.tabIndex = -1;
      node.focus({ preventScroll: true });
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        node.animate?.([{ opacity: 0.55 }, { opacity: 1 }], { duration: 500 });
      jump(undefined);
    } else if (
      history.hasOlder &&
      !history.olderError &&
      pagesLeft.current-- > 0 &&
      !changes.isError
    ) {
      loadOlder();
    } else {
      jump(undefined);
      toast.error(t("chat.media.missing"));
    }
  }, [
    jumpId,
    history.loadingOlder,
    history.hasOlder,
    history.olderError,
    changes.isPlaceholderData,
    changes.isError,
    loadOlder,
    t,
  ]);
  const original = rows.find((r) => r.id === replyTo);
  const originalChange = original && changes.data?.items[original.id];
  const preview =
    original && !originalChange?.removed && !changes.isError
      ? {
          id: original.id,
          text: originalChange?.body ?? original.body,
          mime: originalChange?.mime ?? null,
        }
      : null;
  const pinned = changes.isError || (staff && history.newest.isError) ? null : changes.data?.pin;
  const attachmentPrefix = attach ? `[${attach.name}]\n` : "";
  const media = useMediaComposer(
    conversationId,
    token,
    !!pending || !!attach,
    () => {
      setText("");
      quote(undefined);
      setDelivery("idle");
      follow.current = true;
      for (const queryKey of [
        key,
        inboxKey(scope),
        staff ? staffUnreadKey(staff) : ["notify-feed", scope.account],
      ])
        void qc.invalidateQueries({ queryKey });
    },
    replyTo,
    text,
  );
  const send = async () => {
    if (media.busy) return;
    if (media.item) {
      media.send();
      return;
    }
    if (media.recording) return;
    if (sending.current || (!pending && !text.trim())) return;
    const intent = pending ?? {
      id: crypto.randomUUID(),
      replyTo,
      body: attachmentPrefix + text.trim(),
      productId: attach?.id ?? null,
      draft: text,
    };
    sending.current = true;
    setPending(intent);
    keepIntent(storageKey, intent);
    setDelivery("sending");
    try {
      const result = intent.replyTo
        ? await rpc<Message>("reply", {
            c: conversationId,
            m: intent.id,
            target: intent.replyTo,
            txt: intent.body,
            product: intent.productId,
            member_id: staff?.shop.membership,
            slug: staff?.shop.slug,
          })
            .then((message) => ({ status: "sent" as const, message }))
            .catch((e) => ({
              status:
                e instanceof Error && e.message === "rejected"
                  ? ("rejected" as const)
                  : ("unconfirmed" as const),
            }))
        : staff
          ? await workspace<Message>(staff, "send", {
              id: conversationId,
              body: intent.body,
              key: intent.id,
            })
              .then((message) => ({ status: "sent" as const, message }))
              .catch(() => ({ status: "unconfirmed" as const }))
          : await deliverMessage(scope, token, conversationId, intent);
      setDelivery(result.status);
      if (result.status === "unconfirmed") return;
      keepIntent(storageKey, null);
      setPending(null);
      if (result.status === "sent") {
        follow.current = true;
        setConfirmed((sent) => [...sent, result.message]);
        setText("");
        quote(undefined);
        setAttach(null);
        void qc.invalidateQueries({ queryKey: key, exact: true });
        void qc.invalidateQueries({ queryKey: inboxKey(scope), exact: true });
        void qc.invalidateQueries({
          queryKey: staff ? staffUnreadKey(staff) : ["notify-feed", scope.account],
          exact: true,
        });
      }
    } finally {
      sending.current = false;
    }
  };

  const fmt = (value: string) => shortTime(value, lang);
  const dayLabel = (value: string) => {
    const relative = relativeDay(value);
    return relative
      ? t(relative === "today" ? "chat.today" : "chat.yesterday")
      : fullDate(value, lang);
  };
  const limit = Math.max(0, Math.min(1900, 2000 - attachmentPrefix.length));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {pinned && (
        <QuoteBar
          mode="pin"
          quote={pinned}
          jump={locate}
          close={() => void act("unpin", pinned.id)}
        />
      )}
      <div
        ref={scrollBox}
        onScroll={measure}
        role="region"
        aria-label={t("chat.title")}
        tabIndex={0}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain bg-page-canvas px-3 py-4 sm:px-5 [overflow-anchor:none]"
      >
        {history.newest.isPending && !rows.length && (
          <p role="status" className="text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        )}
        {history.newest.isError && <ErrorBox onRetry={() => void history.newest.refetch()} />}
        {changes.isError && <ErrorBox onRetry={() => void changes.refetch()} />}
        {history.newest.isSuccess &&
          (!loaded.length || (!!changes.data && !changes.isError)) &&
          !rows.length && (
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
        {[...rows].reverse().map((message, index, ordered) => {
          const mine = message.sender_id === scope.account;
          const previous = ordered[index - 1];
          const newDay = !previous || dayKey(previous.created_at) !== dayKey(message.created_at);
          return (
            <Fragment key={message.id}>
              {newDay && (
                <div role="separator" className="flex justify-center py-2">
                  <span className="rounded-full border border-hairline bg-card px-3 py-0.5 text-xs font-medium text-muted-foreground">
                    {dayLabel(message.created_at)}
                  </span>
                </div>
              )}
              <ShopBubble
                id={message.id}
                mine={mine}
                at={message.created_at}
                time={fmt(message.created_at)}
                read={
                  mine && !changes.data?.items[message.id]?.removed
                    ? (changes.data?.read.has(message.id) ?? false)
                    : undefined
                }
              >
                <MessageActions
                  c={conversationId}
                  message={message}
                  mine={mine}
                  change={changes.data?.items[message.id]}
                  quote={changes.isError ? undefined : changes.data?.quotes[message.id]}
                  pinned={pinned?.id === message.id}
                  jump={locate}
                  reply={
                    pending || media.busy || media.item || media.recording
                      ? undefined
                      : (id) => {
                          quote(id);
                          setDelivery("idle");
                          requestAnimationFrame(() => field.current?.focus());
                        }
                  }
                >
                  {changes.data?.items[message.id]?.mime && (
                    <Attachment
                      c={conversationId}
                      id={message.id}
                      mime={changes.data.items[message.id]!.mime!}
                      token={token}
                    />
                  )}
                  {message.product_id && <ProductInquiry id={message.product_id} />}
                </MessageActions>
              </ShopBubble>{" "}
            </Fragment>
          );
        })}
      </div>
      <form
        data-staff-draft={staff && (text || pending || replyTo || media.item || media.busy || media.recording) ? "" : undefined}
        className="flex max-h-[max(6rem,65%)] shrink-0 flex-col border-t border-hairline bg-card px-2 pb-3 pt-2.5 sm:px-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {replyTo && (
            <QuoteBar
              mode="reply"
              quote={preview}
              jump={locate}
              {...(!pending && !media.busy && !media.item ? { close: () => quote(undefined) } : {})}
            />
          )}
          {attach && !pending && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-primary-soft px-3 py-1.5 text-xs">
              <ProductInquiry id={attach.id} />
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
          {delivery !== "idle" && !media.item && !media.busy && !media.recording && !media.failed && (
            <p
              role="status"
              className={cn(
                "mb-2 text-xs",
                delivery === "rejected" || delivery === "unconfirmed"
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {delivery === "sending" && <Clock3 aria-hidden className="mr-1 inline size-4" />}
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
          {!staff && scope.side === "shop" && (
            <QuickReplies
              shopId={scope.shopId}
              token={token}
              disabled={!!pending}
              onPick={(body) => {
                setText(body.slice(0, limit));
                setDelivery("idle");
                field.current?.focus();
              }}
            />
          )}
          {media.preview}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {media.plus}
          <input
            ref={field}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setDelivery("idle");
            }}
            maxLength={limit}
            aria-label={t(media.item ? "chat.caption" : "chat.placeholder")}
            placeholder={t(media.item ? "chat.caption" : "chat.placeholder")}
            readOnly={!!pending || media.busy || media.recording || (!!media.item && !!media.failed)}
            className="h-12 min-w-0 flex-1 rounded-full border border-hairline bg-page-canvas px-3 text-base outline-hidden transition-colors desk:text-sm placeholder:text-muted-foreground focus:border-primary focus-visible:ring-3 focus-visible:ring-ring/30"
          />
          {media.mic}
          {delivery === "unconfirmed" ||
          (delivery === "rejected" && !media.item && !media.busy && !media.recording) ? (
            <Button
              type="submit"
              size="sm"
              className="max-w-[40%] whitespace-normal h-auto min-h-11 px-2 text-xs leading-relaxed"
            >
              {t(delivery === "rejected" ? "common.retry" : "chat.retry_send")}
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className="size-12 shrink-0 rounded-full"
              disabled={
                (!text.trim() && !media.item) ||
                (!!media.failed && !!media.item) ||
                media.busy ||
                media.recording ||
                !!pending
              }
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
  orderNumber?: number;
  className?: string;
  iconOnly?: boolean;
  feedIcon?: boolean;
  compactOnPhone?: boolean;
  /** Open the chat once after sign-in sent the customer back here. */
  autoOpen?: boolean;
  onAutoOpened?: () => void;
  /** Page whose chat reopens after sign-in when the button sits elsewhere, such as a shop card. */
  returnPath?: string;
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

function ShopChat({
  shopId,
  orderNumber,
  product,
  className,
  iconOnly,
  compactOnPhone,
  autoOpen,
  returnPath,
}: ShopChatProps) {
  const { session, t } = useApp();
  const navigate = useNavigate();
  const started = useRef(false);

  const here = useRouterState({ select: (state) => state.location.pathname });
  const returnTo = shopChatReturn(returnPath ?? here);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (!session || started.current) return;
    started.current = true;
    setBusy(true);
    try {
      const account = session.user.id;
      const id = await getOrCreateConversation(
        { account, side: "customer", shopId },
        session.access_token,
        product?.id,
        session.user.email ?? null,
      );
      const row = await customerThread(account, id, session.access_token);
      if (row.shop_id !== shopId) throw Error();
      const entry: Entry = {
        row: { ...row, last_message: null, customer_name: null },
        product: product ?? null,
        draft: orderNumber ? t("orders.number", { n: orderNumber }) + " " : "",
      };
      await navigate({ to: "/messages", replace: !!autoOpen, state: { entry } as never });
    } catch {
      toast.error(t("common.error"));
    } finally {
      started.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    if (autoOpen && session) void open();
  }, [autoOpen, session?.user.id]);
  const trigger = (
    <>
      <ShoppingIcon name="chat" />
      {!iconOnly &&
        (compactOnPhone ? (
          <>
            <span className="md:hidden">{t("chat.short")}</span>
            <span className="hidden md:inline">{t("chat.with_shop")}</span>
          </>
        ) : (
          t("chat.with_shop")
        ))}
    </>
  );
  return session ? (
    <Button
      onClick={open}
      disabled={busy}
      type="button"
      variant="outline"
      size={iconOnly ? "icon" : "default"}
      aria-label={t("chat.with_shop")}
      className={cn("gap-2", className)}
    >
      {trigger}
    </Button>
  ) : (
    <Button
      asChild
      variant="outline"
      size={iconOnly ? "icon" : "default"}
      aria-label={t("chat.with_shop")}
      className={cn("gap-2", className)}
    >
      <Link to="/auth" search={returnTo ? { returnTo } : {}}>
        {trigger}
      </Link>
    </Button>
  );
}

export function ChatInbox({
  entry,
  staff,
  side,
  shopId,
}: {
  staff?: StaffScope;
  entry?: Entry | undefined;
  side: ChatSide;
  shopId?: string;
}) {
  const { session } = useApp();
  if (!session || (side === "shop" && !shopId)) return null;
  const scope = { account: session.user.id, side, shopId: shopId ?? "" };
  return (
    <Inbox
      entry={side === "customer" && entry?.row.customer_id === scope.account ? entry : undefined}
      staff={staff}
      key={JSON.stringify(inboxKey(scope))}
      scope={scope}
      token={session.access_token}
    />
  );
}

function Inbox({
  entry,
  staff,
  scope,
  token,
}: {
  staff: StaffScope | undefined;
  entry: Entry | undefined;
  scope: ChatScope;
  token: string;
}) {
  const stateKey = staff
    ? [...chatStatesKey(scope.account), staff.shop.membership]
    : chatStatesKey(scope.account);
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Conversation | null>(entry?.row ?? null);
  // Read markers this screen changed; they win over the polled row until it catches up.
  const [read, setRead] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [view, setView] = useState<InboxView>("all");
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<string | null>(null);
  const listBox = useRef<HTMLUListElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const list = useChatPages(
    inboxKey(scope),
    conversationCursor,
    (request, signal) =>
      staff
        ? workspace<Conversation[]>(staff, "inbox", request)
        : getConversationPage(token, scope, request, signal),
    POLL * 2,
  );
  // Pin and archive need the chat-management tables; without them the inbox still works.
  const states = useQuery({
    queryKey: stateKey,
    queryFn: () =>
      staff
        ? workspace<Awaited<ReturnType<typeof getChatStates>>>(staff, "states")
        : getChatStates(token, scope.account),
    staleTime: 60_000,
    retry: false,
  });
  const manage = states.isSuccess;
  const flags = useMemo(() => chatFlags(states.data ?? []), [states.data]);
  const flagged = useMemo(
    () => [...new Set([...Object.keys(flags.pinned), ...Object.keys(flags.archived)])].sort(),
    [flags],
  );
  const kept = useQuery({
    queryKey: [...inboxKey(scope), "flagged", flagged.join(",")],
    enabled: flagged.length > 0,
    queryFn: () =>
      staff
        ? workspace<Conversation[]>(staff, "inbox", { ids: flagged })
        : getConversationsByIds(token, scope, flagged),
    refetchInterval: POLL * 4,
    retry: false,
  });
  const clears = useClears(scope.account);
  const all = (clears.data ? mergeChatRows(conversationCursor, kept.data ?? [], list.records) : [])
    .filter(
      (x) =>
        !clears.data?.before?.[x.id] ||
        compareTime(x.last_message_at, clears.data.before[x.id]!) > 0,
    )
    .map((x) =>
      clears.data?.masked?.[x.id] && compareTime(x.last_message_at, clears.data.masked[x.id]!) === 0
        ? { ...x, last_message: null }
        : x,
    );
  const current = all.find((row) => row.id === selected?.id) ?? selected;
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

  // Keep the shop inbox in the workspace. An open thread in any role needs the
  // whole visible space under the header, including when a keyboard pans the page.
  const market = scope.side === "customer";
  const filled = (market && all.length > 0) || !!selectedId;
  useEffect(() => {
    if (!market || !selectedId) return;
    const root = document.documentElement;
    root.dataset["chatOpen"] = "true";
    return () => {
      delete root.dataset["chatOpen"];
    };
  }, [market, selectedId]);
  useLayoutEffect(() => {
    const box = frame.current;
    if (!filled || !box) return;
    if (typeof window.matchMedia !== "function") return;
    const desktop = window.matchMedia(DESK_QUERY);
    const header = document.querySelector<HTMLElement>("header.site-header");
    const tabs = document.querySelector<HTMLElement>(".marketplace-bottom-nav");
    const view = window.visualViewport;
    const fit = () => {
      if (desktop.matches && !document.documentElement.hasAttribute("data-native-app")) {
        box.style.removeProperty("--chat-top");
        box.style.removeProperty("--chat-bottom");
        return;
      }
      const height = document.documentElement.clientHeight;
      // The keyboard shrinks only the visible area on most phones; stop above it.
      const visibleEnd = view ? Math.min(height, view.offsetTop + view.height) : height;
      const tabsTop = selectedId || !tabs ? height : tabs.getBoundingClientRect().top - 6;
      const top = Math.max(0, view?.offsetTop ?? 0, header?.getBoundingClientRect().bottom ?? 0);
      const end = Math.min(visibleEnd, tabsTop > top ? tabsTop : height);
      box.style.setProperty("--chat-top", top + "px");
      box.style.setProperty("--chat-bottom", Math.max(0, height - end) + "px");
    };
    fit();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (header) sizes?.observe(header);
    desktop.addEventListener("change", fit);
    window.addEventListener("resize", fit);
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    return () => {
      sizes?.disconnect();
      desktop.removeEventListener("change", fit);
      window.removeEventListener("resize", fit);
      view?.removeEventListener("resize", fit);
      view?.removeEventListener("scroll", fit);
    };
  }, [filled, selectedId]);

  const title = (row: Conversation) =>
    scope.side === "shop"
      ? row.customer_name || t("chat.customer")
      : row.shops?.name || t("chat.shop");
  const unread = (row: Conversation) => {
    const marker = read[row.id];
    return isUnread(marker ? { ...row, [readField(scope.side)]: marker } : row, scope.side);
  };
  if (clears.isError) return <ErrorBox onRetry={() => void clears.refetch()} />;
  if (list.newest.isPending || clears.isPending)
    return (
      <p role="status" className="py-10 text-center text-sm text-muted-foreground">
        {t("common.loading")}
      </p>
    );
  if (list.newest.isError && !all.length)
    return <ErrorBox onRetry={() => void list.newest.refetch()} />;
  if (!all.length && !current)
    return (
      <div className="surface grid place-items-center gap-3 p-10 text-center shadow-marketplace">
        <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
          <ShoppingIcon name="chat" />
        </span>
        <p className="text-sm text-muted-foreground">{t("chat.no_conversations")}</p>
      </div>
    );

  const rows = arrangeInbox(all, {
    flags,
    view,
    query: search,
    text: (row) => `${title(row)} ${row.last_message ?? ""}`,
    unread,
  });
  const unreadCount = all.filter((row) => !(row.id in flags.archived) && unread(row)).length;
  const when = (value: string) =>
    relativeDay(value) === "today" ? shortTime(value, lang) : fullDate(value, lang);

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch {
      toast.error(t("chat.action_failed"));
    }
  };
  const setFlag = (row: Conversation, patch: Parameters<typeof setChatState>[4]) =>
    attempt(async () => {
      const saved = states.data?.find((state) => state.conversation_id === row.id);
      if (staff) await workspace(staff, "flag", { id: row.id, ...patch });
      else await setChatState(token, scope.account, saved, row.id, patch);
      if (staff && "archived_at" in patch)
        void qc.invalidateQueries({ queryKey: staffUnreadKey(staff) });
      await qc.invalidateQueries({ queryKey: stateKey, exact: true });
      if (patch.archived_at && selectedId === row.id) setSelected(null);
    });
  const refreshUnread = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: inboxKey(scope) }),
      qc.invalidateQueries({
        queryKey: staff ? staffUnreadKey(staff) : ["notify-feed", scope.account],
        exact: true,
      }),
    ]);
  const markUnread = (row: Conversation) =>
    attempt(async () => {
      if (staff) await workspace(staff, "flag", { id: row.id, read_at: "epoch" });
      else await markChatUnread(scope, token, row.id);
      if (selectedId === row.id) setSelected(null);
      setRead((marks) => ({ ...marks, [row.id]: UNREAD_MARKER }));
      await refreshUnread();
    });
  const markRead = (row: Conversation) =>
    attempt(async () => {
      if (staff) await workspace(staff, "flag", { id: row.id, read_at: row.last_message_at });
      else await advanceChatRead(scope, token, row.id, row.last_message_at);
      setRead((marks) => ({ ...marks, [row.id]: row.last_message_at }));
      if (staff) void qc.invalidateQueries({ queryKey: staffUnreadKey(staff) });
      else void recordNotificationRead(qc, scope.account, row.id, scope.side, row.last_message_at);
    });

  const menu = (row: Conversation, className?: string) => {
    const pinned = row.id in flags.pinned;
    const archived = row.id in flags.archived;
    const isNew = unread(row);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn("shrink-0 text-muted-foreground", className)}
            aria-label={`${t("chat.actions")}: ${title(row)}`}
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-52 max-w-[92vw] [&_[role=menuitem]]:gap-2 [&_[role=menuitem]]:min-h-11 [&_svg]:size-4"
        >
          <DropdownMenuItem
            className="min-h-11 gap-2"
            onSelect={() => void (isNew ? markRead(row) : markUnread(row))}
          >
            {isNew ? <MailOpen className="size-4" /> : <Mail className="size-4" />}
            {t(isNew ? "chat.mark_read" : "chat.mark_unread")}
          </DropdownMenuItem>
          {manage && !archived && (
            <DropdownMenuItem
              className="min-h-11 gap-2"
              onSelect={() =>
                void setFlag(row, { pinned_at: pinned ? null : new Date().toISOString() })
              }
            >
              {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              {t(pinned ? "chat.unpin" : "chat.pin")}
            </DropdownMenuItem>
          )}
          {manage && (
            <DropdownMenuItem
              className="min-h-11 gap-2"
              onSelect={() =>
                void setFlag(row, { archived_at: archived ? null : new Date().toISOString() })
              }
            >
              {archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              {t(archived ? "chat.unarchive" : "chat.archive")}
            </DropdownMenuItem>
          )}
          <ConversationActions
            id={row.id}
            staff={!!staff}
            close={() => {
              if (current?.id === row.id) setSelected(null);
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const views: { id: InboxView; label: string; n?: number }[] = [
    { id: "all", label: t("chat.filter_all") },
    { id: "unread", label: t("chat.filter_unread"), n: unreadCount },
    ...(manage ? [{ id: "archived" as const, label: t("chat.filter_archived") }] : []),
  ];

  return (
    <InboxScreen
      frame={frame}
      market={market}
      selectedId={selectedId}
      list={
        <>
          <div className="shrink-0 space-y-2.5 border-b border-hairline p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label={t(market ? "chat.search_customer" : "chat.search")}
                placeholder={t(market ? "chat.search_customer" : "chat.search")}
                className="h-11 w-full rounded-full border border-hairline bg-page-canvas pl-10 pr-4 text-base desk:text-sm outline-hidden transition-colors placeholder:text-muted-foreground focus:border-primary focus-visible:ring-3 focus-visible:ring-ring/30"
              />
            </div>
            <div className="flex gap-1.5">
              {views.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={view === item.id}
                  onClick={() => setView(item.id)}
                  className={cn(
                    "inline-flex h-9 min-w-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                    view === item.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-hairline bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  {!!item.n && (
                    <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
                      {item.n > 99 ? "99+" : item.n}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <ul ref={listBox} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {list.newest.isError && (
              <li>
                <ErrorBox onRetry={() => void list.newest.refetch()} />
              </li>
            )}
            {!rows.length && (
              <li className="px-4 py-10 text-center text-sm text-muted-foreground">
                {t(
                  search.trim()
                    ? "chat.no_results"
                    : view === "archived"
                      ? "chat.no_archived"
                      : view === "unread"
                        ? "chat.no_unread"
                        : "chat.no_conversations",
                )}
              </li>
            )}
            {rows.map((row) => {
              const isNew = unread(row);
              return (
                <li
                  key={row.id}
                  className={cn(
                    "flex items-center border-b border-hairline transition-colors hover:bg-primary-soft/60",
                    selectedId === row.id && "bg-primary-soft",
                  )}
                >
                  <button
                    data-conversation={row.id}
                    onClick={() => setSelected(row)}
                    aria-current={selectedId === row.id || undefined}
                    className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  >
                    {market ? (
                      <ShopAvatar path={row.shops?.logo_url ?? null} />
                    ) : (
                      <Avatar name={title(row)} className="size-11" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm">
                        {row.id in flags.pinned && view !== "archived" && (
                          <Pin
                            role="img"
                            aria-label={t("chat.pinned")}
                            className="size-3.5 shrink-0 text-primary"
                          />
                        )}
                        <span className={cn("truncate", isNew ? "font-bold" : "font-semibold")}>
                          {title(row)}
                        </span>
                        <time
                          dateTime={row.last_message_at}
                          className={cn(
                            "ml-auto shrink-0 text-xs font-normal",
                            isNew ? "font-semibold text-primary" : "text-muted-foreground",
                          )}
                        >
                          {when(row.last_message_at)}
                        </time>
                      </span>
                      <span className="mt-0.5 flex items-center gap-2">
                        <span
                          className={cn(
                            "line-clamp-1 min-w-0 flex-1 text-xs",
                            isNew ? "font-medium text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {row.last_message}
                        </span>
                        {isNew && (
                          <span
                            className="size-2.5 shrink-0 rounded-full bg-primary"
                            role="img"
                            aria-label={t("chat.new")}
                          />
                        )}
                      </span>
                    </span>
                  </button>
                  {menu(row)}
                </li>
              );
            })}
            {list.hasOlder && view !== "archived" && (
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
        </>
      }
    >
      {current ? (
        <>
          <div className="flex shrink-0 items-center gap-2 border-b border-hairline bg-card py-2 pl-1 pr-1 md:pl-4">
            <Button
              variant="ghost"
              size="icon"
              className="desk:hidden"
              onClick={() => setSelected(null)}
              aria-label={t("chat.back")}
            >
              <ChevronLeft />
            </Button>
            {market ? (
              <ShopAvatar path={current.shops?.logo_url ?? null} />
            ) : (
              <Avatar name={title(current)} />
            )}
            <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 truncate font-semibold">
              {scope.side === "customer" && current.shops?.slug ? (
                <Link
                  to="/shops/$slug"
                  params={{ slug: current.shops.slug }}
                  className="hover:underline"
                >
                  {title(current)}
                </Link>
              ) : (
                title(current)
              )}
            </h2>
            {menu(current)}
          </div>
          <ChatThread
            {...(entry?.row.id === current.id
              ? { product: entry.product, draft: entry.draft }
              : {})}
            conversationId={current.id}
            side={scope.side}
            staff={staff}
            shopId={staff ? scope.shopId : current.shop_id}
            onRead={(at) => setRead((currentRead) => ({ ...currentRead, [current.id]: at }))}
          />
        </>
      ) : (
        <div className="m-auto grid place-items-center gap-3 p-6 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
            <ShoppingIcon name="chat" />
          </span>
          <p className="text-sm text-muted-foreground">{t("chat.pick")}</p>
        </div>
      )}
    </InboxScreen>
  );
}

export function InboxScreen({
  frame,
  market = false,
  selectedId,
  list,
  children,
}: {
  frame?: React.Ref<HTMLDivElement>;
  market?: boolean;
  selectedId?: string | null;
  list: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={frame}
      data-open={selectedId ? "true" : undefined}
      className={cn(
        "surface grid h-[74dvh] min-h-[26rem] grid-rows-[minmax(0,1fr)] overflow-hidden shadow-marketplace",
        market
          ? "desk:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]"
          : "desk:grid-cols-[minmax(18rem,34%)_minmax(0,1fr)]",
        (market || selectedId) && "market-chat",
      )}
    >
      <div
        className={cn(
          "min-h-0 min-w-0 flex-col border-hairline desk:flex desk:border-r",
          selectedId ? "hidden" : "flex",
        )}
      >
        {list}{" "}
      </div>
      <div
        className={cn(
          "min-h-0 min-w-0 flex-col",
          selectedId ? "flex" : "hidden desk:flex",
        )}
      >
        {children}{" "}
      </div>
    </div>
  );
}
export { Avatar as InboxAvatar };
