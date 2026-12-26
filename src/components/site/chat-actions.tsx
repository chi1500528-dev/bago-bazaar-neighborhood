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
    retry: false,
    refetchInterval: 4000,
    queryFn: async () => {
      const pages: State[] = [];
      for (let i = 0; i < ids.length; i += 500)
        pages.push(await rpc<State>("state", { c, ids: ids.slice(i, i + 500) }));
      return {
        ...pages[0]!,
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
    queryFn: () => rpc<Record<string, string>>("clears", {}),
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
  const { lang, session } = useApp(),
    my = lang === "my",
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
            if (
              confirm(
                my
                  ? "ဤစကားဝိုင်းအတွက် စာပို့ခွင့်ကို ပြောင်းမည်လား။"
                  : "Change blocking for both sides of this conversation?",
              )
            )
              void act(blocked ? "unblock" : "block");
          }}
        >
          {blocked ? (my ? "ပိတ်ထားခြင်းဖြုတ်ရန်" : "Unblock") : my ? "ပိတ်ရန်" : "Block"}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={() => {
          if (
            confirm(
              my
                ? "သင့်ဘက်မှသာ ယခင်စာများ ဖျက်မည်။ အခြားသူ၏စာများနှင့် အော်ဒါများ မပြောင်းပါ။"
                : "Hide this conversation and past messages for you only? Others and orders are unaffected.",
            )
          )
            void act("clear").then((ok) => {
              if (ok) close();
            });
        }}
      >
        {my ? "စကားဝိုင်းဖျက်ရန်" : "Delete conversation"}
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
    { t, lang } = useApp(),
    act = useAction(c),
    my = lang === "my";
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
          className="float-right ml-1 inline-grid size-8 place-items-center rounded-full focus-visible:ring"
          aria-label={t("chat.actions")}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-[60dvh] overflow-auto [&_[role=menuitem]]:min-h-11">
          {!change?.removed && (
            <DropdownMenuItem
              onSelect={() =>
                void navigator.clipboard
                  .writeText(body)
                  .catch(() => toast.error(t("chat.action_failed")))
              }
            >
              {my ? "ကူးယူရန်" : "Copy"}
            </DropdownMenuItem>
          )}
          {recent && !change?.mime && (
            <DropdownMenuItem
              onSelect={() => {
                const text = prompt(my ? "စာပြင်ရန်" : "Edit message", body);
                if (text?.trim()) void act("edit", id, text);
              }}
            >
              {my ? "ပြင်ရန်" : "Edit"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              if (confirm(my ? "သင့်ဘက်မှသာ ဖျက်မည်လား။" : "Hide just for you?"))
                void act("hide", id);
            }}
          >
            {my ? "သင့်ဘက်မှ ဖျက်ရန်" : "Delete for me"}
          </DropdownMenuItem>
          {recent && (
            <DropdownMenuItem
              onSelect={() => {
                if (
                  confirm(my ? "နှစ်ဖက်စလုံးမှ ဖျက်မည်လား။" : "Remove this message for everyone?")
                )
                  void act("unsend", id);
              }}
            >
              {my ? "ပြန်ရုပ်သိမ်းရန်" : "Unsend"}
            </DropdownMenuItem>
          )}
          {!mine && (
            <DropdownMenuItem
              onSelect={() => {
                if (confirm(my ? "ဤစာကို တိုင်ကြားမည်လား။" : "Report this message for review?"))
                  void act("report", id).then((ok) => {
                    if (ok) toast.success(my ? "တိုင်ကြားပြီး" : "Reported");
                  });
              }}
            >
              {my ? "တိုင်ကြားရန်" : "Report"}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {change?.removed ? (
        my ? (
          "စာကို ပြန်ရုပ်သိမ်းပြီး"
        ) : (
          "Message removed"
        )
      ) : (
        <>
          {body}
          {change?.edited && <small className="ml-2">{my ? "ပြင်ပြီး" : "Edited"}</small>}
          {children}
        </>
      )}
    </div>
  );
}
