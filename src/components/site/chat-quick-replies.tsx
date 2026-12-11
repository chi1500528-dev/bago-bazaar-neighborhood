import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import {
  deleteQuickReply,
  getQuickReplies,
  quickRepliesKey,
  saveQuickReply,
  type QuickReply,
} from "@/lib/chat-manage";
import { QUICK_REPLY_LIMIT, QUICK_REPLY_MAX, cleanQuickReply } from "@/lib/domain/chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Shop-side saved answers: tapping one fills the message box, it never sends by itself. */
export function QuickReplies({
  shopId,
  token,
  disabled,
  onPick,
}: {
  shopId: string;
  token: string;
  disabled: boolean;
  onPick: (body: string) => void;
}) {
  const { t } = useApp();
  const qc = useQueryClient();
  const key = quickRepliesKey(shopId);
  const replies = useQuery({
    queryKey: key,
    queryFn: () => getQuickReplies(token, shopId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<QuickReply | null>(null);
  const [busy, setBusy] = useState(false);
  if (!replies.data) return null;
  const list = replies.data;

  const run = async (work: () => Promise<void>) => {
    if (busy) return false;
    setBusy(true);
    try {
      await work();
      await qc.invalidateQueries({ queryKey: key, exact: true });
      return true;
    } catch {
      toast.error(t("chat.action_failed"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const invalid = () => void toast.error(t("chat.quick_invalid", { n: QUICK_REPLY_MAX }));
  const add = async () => {
    const body = cleanQuickReply(draft);
    if (!body) invalid();
    else if (list.length >= QUICK_REPLY_LIMIT)
      toast.error(t("chat.quick_limit", { n: QUICK_REPLY_LIMIT }));
    else if (await run(() => saveQuickReply(token, shopId, { body, position: list.length })))
      setDraft("");
  };
  const saveEdit = async () => {
    if (!editing) return;
    const body = cleanQuickReply(editing.body);
    if (!body) invalid();
    else if (await run(() => saveQuickReply(token, shopId, { id: editing.id, body })))
      setEditing(null);
  };

  return (
    <div className="mb-2 flex items-center gap-1.5">
      <div
        role="group"
        aria-label={t("chat.quick_replies")}
        className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-contain py-0.5 [scrollbar-width:none]"
      >
        {list.map((reply) => (
          <button
            key={reply.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(reply.body)}
            className="h-9 max-w-[15rem] shrink-0 truncate rounded-full border border-hairline bg-primary-soft px-3 text-xs font-medium text-primary transition-colors hover:border-primary disabled:opacity-50"
          >
            {reply.body}
          </button>
        ))}
        {!list.length && (
          <span className="self-center text-xs text-muted-foreground">{t("chat.quick_empty")}</span>
        )}
      </div>
      <Dialog onOpenChange={(open) => !open && setEditing(null)}>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-9 shrink-0 rounded-full"
            aria-label={t("chat.quick_manage")}
            title={t("chat.quick_manage")}
          >
            <Zap className="size-4" />
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("chat.quick_replies")}</DialogTitle>
            <DialogDescription>{t("chat.quick_hint")}</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {list.map((reply) => (
              <li
                key={reply.id}
                className="flex items-center gap-1 rounded-xl border border-hairline bg-card p-1.5 pl-3"
              >
                {editing?.id === reply.id ? (
                  <>
                    <Input
                      autoFocus
                      value={editing.body}
                      maxLength={QUICK_REPLY_MAX}
                      aria-label={t("common.edit")}
                      onChange={(event) => setEditing({ id: reply.id, body: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void saveEdit();
                        }
                      }}
                      className="h-10 min-w-0 flex-1"
                    />
                    <Button
                      type="button"
                      size="icon"
                      disabled={busy}
                      onClick={() => void saveEdit()}
                      aria-label={t("common.save")}
                    >
                      <Check />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(null)}
                      aria-label={t("common.cancel")}
                    >
                      <X />
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="min-w-0 flex-1 wrap-anywhere text-sm">{reply.body}</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(reply)}
                      aria-label={`${t("common.edit")}: ${reply.body}`}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={busy}
                      onClick={() => void run(() => deleteQuickReply(token, shopId, reply.id))}
                      aria-label={`${t("common.delete")}: ${reply.body}`}
                      className="text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </li>
            ))}
            {!list.length && (
              <li className="py-3 text-center text-sm text-muted-foreground">
                {t("chat.quick_empty")}
              </li>
            )}
          </ul>
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              // The dialog is opened from inside the message form; never let it send a message.
              event.stopPropagation();
              void add();
            }}
          >
            <Input
              value={draft}
              maxLength={QUICK_REPLY_MAX}
              onChange={(event) => setDraft(event.target.value)}
              aria-label={t("chat.quick_placeholder")}
              placeholder={t("chat.quick_placeholder")}
              className="h-11 min-w-0 flex-1"
            />
            <Button type="submit" disabled={busy || !draft.trim()} className="h-11 gap-1.5">
              <Plus className="size-4" />
              {t("common.add")}
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            {t("chat.quick_limit", { n: QUICK_REPLY_LIMIT })}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
