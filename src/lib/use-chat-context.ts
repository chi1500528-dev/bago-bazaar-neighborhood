import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { toast } from "sonner";
import type { Message } from "@/lib/chat-data";
export type Change = {
  edited: string | null;
  removed: string | null;
  hidden: boolean;
  body: string | null;
  mime: string | null;
};
export type Quote = { id: string; text: string; mime: string | null };
export type State = {
  read_ids?: string[];
  pin?: Quote | null;
  quotes?: Record<string, Quote | null>;
  blocked: boolean;
  cleared: string | null;
  items: Record<string, Change>;
};
export async function rpc<T>(op: string, args: Record<string, unknown>) {
  const { data, error } = await supabase
    .rpc(
      (op === "state" || op === "seen"
        ? "chat_receipts_v1"
        : ["reply", "pin", "unpin"].includes(op)
          ? "chat_context_v1"
          : "chat_action_v1") as never,
      { op, ...args } as never,
    )
    .abortSignal(AbortSignal.timeout(12000));
  // Older servers still authorize chat state. Never fall back on a permission failure.
  if (op === "state" && error?.code === "PGRST202") {
    const { data: legacy, error: legacyError } = await supabase
      .rpc("chat_context_v1" as never, { op, c: args["c"], ids: args["ids"] } as never)
      .abortSignal(AbortSignal.timeout(12000));
    if (!legacyError && legacy) return legacy as T;
  }
  if (error && ["P0001", "42501", "23503", "23505"].includes(error.code)) throw Error("rejected");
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
        pages.push(await rpc<State>("state", { c, viewer: account, ids: ids.slice(i, i + 500) }));
      return {
        ...pages[0]!,
        quotes: Object.assign({}, ...pages.map((x) => x.quotes)) as Record<string, Quote | null>,
        checked: new Set(ids),
        read: new Set(pages.flatMap((page) => page.read_ids ?? [])),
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
export function useAction(c: string) {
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
