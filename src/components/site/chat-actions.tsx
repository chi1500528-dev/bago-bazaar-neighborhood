import { useState, useRef, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { Message } from "@/lib/chat-data";
type Change = {
  edited: string | null;
  removed: string | null;
  hidden: boolean;
  body: string | null;
  mime: string | null;
};
type State = { blocked: boolean; cleared: string | null; items: Record<string, Change> };
async function rpc<T>(op: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc("chat_action_v1" as never, { op, ...args } as never);
  if (error || !data) throw Error("Unavailable");
  return data as T;
}
export function useChanges(account: string, c: string, rows: Message[]) {
  const ids = rows.map((m) => m.id);
  return useQuery({
    queryKey: ["chat-controls", account, c, ids],
    enabled: !!ids.length,
    placeholderData: (previous, query) =>
      query?.queryKey[1] === account && query.queryKey[2] === c ? previous : undefined,
    retry: false,
    refetchInterval: 4000,
    queryFn: async () => {
      const pages: State[] = [];
      for (let i = 0; i < ids.length; i += 500)
        pages.push(await rpc<State>("state", { c, ids: ids.slice(i, i + 500) }));
      return {
        ...pages[0]!,
        checked: new Set(ids),
        items: Object.assign({} as Record<string, Change>, ...pages.map((x) => x.items)) as Record<
          string,
          Change
        >,
      };
    },
  });
}
export function useClears(account: string) {
  return useQuery({
    queryKey: ["chat-controls", account, "clears"],
    queryFn: () =>
      rpc<{ before?: Record<string, string>; masked?: Record<string, string> }>("clears", {}),
    retry: false,
    refetchInterval: 16000,
  });
}
function useAction(c: string) {
  const qc = useQueryClient(),
    { t } = useApp();
  return async (op: string, m?: string, txt?: string) => {
    try {
      await rpc(op, { c, m, txt });
      await Promise.all(
        ["chat-controls", "chat-thread", "chat-inbox"].map((name) =>
          qc.invalidateQueries({ queryKey: [name] }),
        ),
      );
      return true;
    } catch {
      toast.error(t("chat.action_failed"));
      return false;
    }
  };
}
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
  children,
}: {
  c: string;
  message: Message;
  mine: boolean;
  change?: Change | undefined;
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
      className="min-w-0"
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse") {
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
          className="float-right ml-1 inline-grid size-9 place-items-center rounded-full focus-visible:ring"
          aria-label={t("chat.ui_message_actions")}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-[60dvh] overflow-auto [&_[role=menuitem]]:min-h-11">
          {!change?.removed && !change?.mime && (
            <DropdownMenuItem
              onSelect={() =>
                void navigator.clipboard
                  .writeText(body)
                  .catch(() => toast.error(t("chat.action_failed")))
              }
            >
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
              {t("chat.ui_edit")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              if (confirm(t("chat.ui_hide_just_for_you"))) void act("hide", id);
            }}
          >
            {t("chat.ui_delete_for_me")}
          </DropdownMenuItem>
          {recent && (
            <DropdownMenuItem
              onSelect={() => {
                if (confirm(t("chat.ui_remove_this_message_for"))) void act("unsend", id);
              }}
            >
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
              {t("chat.ui_report")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {change?.removed ? (
        t("chat.ui_message_removed")
      ) : (
        <>
          {!change?.mime && body}
          {change?.edited && <small className="ml-2">{t("chat.ui_edited")}</small>}
          {children}
        </>
      )}
    </div>
  );
}
