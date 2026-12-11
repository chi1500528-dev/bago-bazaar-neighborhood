import { supabase } from "@/integrations/supabase/client";
import { CONVERSATION_FIELDS, readField, type ChatScope } from "@/lib/chat-data";
import { UNREAD_MARKER, type ChatStateRow } from "@/lib/domain/chat";

export type QuickReply = { id: string; body: string };
export const chatStatesKey = (account: string) => ["chat-states", account] as const;
export const quickRepliesKey = (shopId: string) => ["chat-quick-replies", shopId] as const;

const bearer = (token: string) => `Bearer ${token}`;

export async function getChatStates(token: string, account: string): Promise<ChatStateRow[]> {
  const { data, error } = await supabase
    .from("conversation_states")
    .select("conversation_id,pinned_at,archived_at")
    .eq("user_id", account)
    .limit(200)
    .setHeader("Authorization", bearer(token));
  if (error) throw error;
  return data;
}

/** Pin and archive marks belong to the signed-in person only; the other side never sees them. */
export async function setChatState(
  token: string,
  account: string,
  current: ChatStateRow | undefined,
  conversationId: string,
  patch: { pinned_at?: string | null; archived_at?: string | null },
) {
  const { error } = await supabase
    .from("conversation_states")
    .upsert(
      {
        conversation_id: conversationId,
        user_id: account,
        pinned_at: current?.pinned_at ?? null,
        archived_at: current?.archived_at ?? null,
        ...patch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "conversation_id,user_id" },
    )
    .setHeader("Authorization", bearer(token));
  if (error) throw error;
}

/** Pinned and archived conversations can be older than the loaded inbox pages. */
export async function getConversationsByIds(token: string, scope: ChatScope, ids: string[]) {
  let query = supabase
    .from("conversations")
    .select(CONVERSATION_FIELDS)
    .in("id", ids)
    .not("last_message", "is", null);
  query =
    scope.side === "shop"
      ? query.eq("shop_id", scope.shopId)
      : query.eq("customer_id", scope.account);
  const { data, error } = await query.setHeader("Authorization", bearer(token));
  if (error) throw error;
  return data;
}

export async function markChatUnread(scope: ChatScope, token: string, conversationId: string) {
  const marker =
    scope.side === "customer"
      ? { customer_last_read: UNREAD_MARKER }
      : { shop_last_read: UNREAD_MARKER };
  let query = supabase.from("conversations").update(marker).eq("id", conversationId);
  query =
    scope.side === "shop"
      ? query.eq("shop_id", scope.shopId)
      : query.eq("customer_id", scope.account);
  const { error } = await query
    .gt(readField(scope.side), UNREAD_MARKER)
    .setHeader("Authorization", bearer(token));
  if (error) throw error;
}

export async function getQuickReplies(token: string, shopId: string): Promise<QuickReply[]> {
  const { data, error } = await supabase
    .from("shop_quick_replies")
    .select("id,body")
    .eq("shop_id", shopId)
    .order("position")
    .order("created_at")
    .limit(50)
    .setHeader("Authorization", bearer(token));
  if (error) throw error;
  return data;
}

export async function saveQuickReply(
  token: string,
  shopId: string,
  reply: { id?: string; body: string; position?: number },
) {
  const request = reply.id
    ? supabase
        .from("shop_quick_replies")
        .update({ body: reply.body })
        .eq("id", reply.id)
        .eq("shop_id", shopId)
    : supabase
        .from("shop_quick_replies")
        .insert({ shop_id: shopId, body: reply.body, position: reply.position ?? 0 });
  const { error } = await request.setHeader("Authorization", bearer(token));
  if (error) throw error;
}

export async function deleteQuickReply(token: string, shopId: string, id: string) {
  const { error } = await supabase
    .from("shop_quick_replies")
    .delete()
    .eq("id", id)
    .eq("shop_id", shopId)
    .setHeader("Authorization", bearer(token));
  if (error) throw error;
}
