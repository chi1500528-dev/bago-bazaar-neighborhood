import { useState, useRef, type ReactNode } from "react";
import { useAction, rpc, type Quote, type Change, type State } from "@/lib/use-chat-context";
import { useQuery } from "@tanstack/react-query";

import { useApp } from "@/lib/app-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MoreHorizontal,
  Pin,
  PinOff,
  Reply,
  Trash2,
  Copy,
  Pencil,
  Undo2,
  Flag,
  Ban,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { Message } from "@/lib/chat-data";
export function ConversationActions({
  id,
  close,
  staff,
}: {
  id: string;
  close: () => void;
  staff: boolean;
}) {
  const { t, session } = useApp(),
    act = useAction(id);
  const state = useQuery({
    queryKey: ["chat-controls", session?.user.id, id, "flags"],
    queryFn: () => rpc<State>("state", { c: id }),
    retry: false,
  });
  const blocked = state.data?.blocked;
  if (!state.data) return null;
  return (
    <>
      {!staff && (
        <DropdownMenuItem
          onSelect={() => {
            if (confirm(t("chat.ui_change_blocking_for_both")))
              void act(blocked ? "unblock" : "block");
          }}
        >
          {blocked ? <Check /> : <Ban />}
          {blocked ? t("chat.ui_unblock") : t("chat.ui_block")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={() => {
          if (confirm(t("chat.ui_hide_this_conversation_and")))
            void act("clear").then((ok) => {
              if (ok) close();
            });
        }}
      >
        <Trash2 />
        {t("chat.ui_delete_conversation")}
      </DropdownMenuItem>
    </>
  );
}
export function MessageActions({
  c,
  message,
  mine,
  change,
  pinned,
  reply,
  jump,
  quote,
  children,
}: {
  c: string;
  message: Message;
  mine: boolean;
  change?: Change | undefined;
  pinned: boolean;
  reply: ((id: string) => void) | undefined;
  jump: (id: string) => void;
  quote: Quote | null | undefined;
  children: ReactNode;
}) {
  const [open, set] = useState(false),
    timer = useRef<number | undefined>(undefined),
    { t } = useApp(),
    act = useAction(c);
  const cancel = () => clearTimeout(timer.current),
    id = message.id;
  const recent = mine && !change?.removed && Date.now() - Date.parse(message.created_at) < 900000;
  const body = change?.body ?? message.body;
  return (
    <div
      className="relative min-w-0 pr-7 [overflow-wrap:anywhere]"
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" && !(e.target as Element).closest("button,a,input,video")) {
          cancel();
          timer.current = window.setTimeout(() => set(true), 550);
        }
      }}
      onPointerMove={cancel}
      onPointerUp={cancel}
      onPointerCancel={cancel}
    >
      <DropdownMenu open={open} onOpenChange={set}>
        <DropdownMenuTrigger
          className="absolute -right-2 -top-1.5 grid size-9 place-items-center rounded-full focus-visible:ring"
          aria-label={t("chat.ui_message_actions")}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-48 max-h-[65dvh] overflow-auto [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:gap-2"
        >
          {!change?.removed && (
            <>
              {reply && (
                <DropdownMenuItem onSelect={() => reply(id)}>
                  <Reply />
                  {t("chat.media.reply")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void act(pinned ? "unpin" : "pin", id)}>
                {pinned ? <PinOff /> : <Pin />}
                {t(pinned ? "chat.media.unpinMessage" : "chat.media.pinMessage")}
              </DropdownMenuItem>
            </>
          )}
          {!change?.removed && !change?.mime && (
            <DropdownMenuItem
              onSelect={() =>
                void navigator.clipboard
                  .writeText(body)
                  .catch(() => toast.error(t("chat.action_failed")))
              }
            >
              <Copy />
              {t("chat.ui_copy")}
            </DropdownMenuItem>
          )}
          {recent && !change?.mime && (
            <DropdownMenuItem
              onSelect={() => {
                const text = prompt(t("chat.ui_edit_message"), body);
                if (text?.trim()) void act("edit", id, text);
              }}
            >
              <Pencil />
              {t("chat.ui_edit")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              if (confirm(t("chat.ui_hide_just_for_you"))) void act("hide", id);
            }}
          >
            <Trash2 />
            {t("chat.ui_delete_for_me")}
          </DropdownMenuItem>
          {recent && (
            <DropdownMenuItem
              onSelect={() => {
                if (confirm(t("chat.ui_remove_this_message_for"))) void act("unsend", id);
              }}
            >
              <Undo2 />
              {t("chat.ui_unsend")}
            </DropdownMenuItem>
          )}
          {!mine && (
            <DropdownMenuItem
              onSelect={() => {
                if (confirm(t("chat.ui_report_this_message_for")))
                  void act("report", id).then((ok) => {
                    if (ok) toast.success(t("chat.ui_reported"));
                  });
              }}
            >
              <Flag />
              {t("chat.ui_report")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {change?.removed ? (
        t("chat.ui_message_removed")
      ) : (
        <>
          {quote !== undefined && <QuoteBar quote={quote} jump={jump} />}
          {!change?.mime && body}
          {change?.edited && <small className="ml-2">{t("chat.ui_edited")}</small>}
          {children}
          {change?.mime && body.includes("\n") && (
            <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{body.slice(body.indexOf("\n") + 1)}</p>
          )}
        </>
      )}
    </div>
  );
}

export function QuoteBar({
  quote,
  jump,
  mode,
  close,
}: {
  quote: Quote | null;
  jump: (id: string) => void;
  mode?: "pin" | "reply";
  close?: () => void;
}) {
  const { t } = useApp();
  const label = quote?.mime
    ? t(
        quote.mime.startsWith("image")
          ? "chat.ui_photo"
          : quote.mime.startsWith("audio")
            ? "chat.media.voice"
            : "chat.ui_video",
      )
    : quote?.text;
  return (
    <div
      className={
        mode
          ? "flex min-w-0 shrink-0 items-center gap-2 border-b border-hairline bg-primary-soft px-3 py-1 text-foreground"
          : "mb-1 max-w-full rounded-lg border-l-2 border-current bg-foreground/10 px-2 py-1"
      }
    >
      <button
        type="button"
        className="flex w-full min-w-0 flex-1 items-center gap-2 text-left text-sm"
        disabled={!quote}
        onClick={() => quote && jump(quote.id)}
      >
        {mode === "pin" ? (
          <Pin className="size-4 shrink-0 text-primary" />
        ) : (
          <Reply className="size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1">
          {mode && (
            <strong className="block text-xs font-semibold leading-relaxed text-primary">
              {t(mode === "pin" ? "chat.pinned" : "chat.media.replying")}
            </strong>
          )}
          <span className="block truncate text-[13px] leading-relaxed">
            {label ?? t("chat.media.missing")}
          </span>
        </span>
      </button>
      {close && (
        <button
          type="button"
          className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-card"
          onClick={close}
          aria-label={t(mode === "pin" ? "chat.media.unpinMessage" : "common.cancel")}
        >
          {mode === "pin" ? <PinOff size={16} /> : <X size={16} />}
        </button>
      )}
    </div>
  );
}
