import { supabase } from "@/integrations/supabase/client";
import type { QueryClient } from "@tanstack/react-query";

export type ChatSide = "customer" | "shop";
export type ChatScope = { account: string; side: ChatSide; shopId: string };
export type Conversation = {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name: string | null;
  last_message: string | null;
  last_message_at: string;
  customer_last_read: string;
  shop_last_read: string;
  shops: { name: string; slug: string; logo_url?: string | null } | null;
};
export type Message = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  product_id: string | null;
};

export const CHAT_PAGE_SIZE = 25;
export const CONVERSATION_FIELDS =
  "id,shop_id,customer_id,customer_name,last_message,last_message_at,customer_last_read,shop_last_read,shops(name,slug,logo_url)";
const MESSAGE_FIELDS = "id,sender_id,body,created_at,product_id";
export const inboxKey = ({ account, side, shopId }: ChatScope) =>
  ["chat-inbox", account, side, shopId] as const;
export const threadKey = (scope: ChatScope, id: string) =>
  ["chat-thread", scope.account, scope.side, scope.shopId, id] as const;
export const readField = (side: ChatSide) =>
  side === "customer" ? "customer_last_read" : "shop_last_read";

export type Cursor = { at: string; id: string };
export type PageRequest = { direction: "latest" | "older" | "newer"; cursor?: Cursor };

export function compareTime(a: string, b: string) {
  const milliseconds = Date.parse(a) - Date.parse(b);
  if (milliseconds) return milliseconds;
  // PostgreSQL timestamps can contain more precision than JavaScript Date.
  const fractional = (value: string) => Number((value.match(/\.(\d+)/)?.[1] ?? "").padEnd(9, "0"));
  return fractional(a) - fractional(b);
}

export function compareCursor(a: Cursor, b: Cursor) {
  return compareTime(a.at, b.at) || (a.id < b.id ? -1 : Number(a.id > b.id));
}

export const conversationCursor = (row: Conversation) => ({ at: row.last_message_at, id: row.id });
export const messageCursor = (row: Message) => ({ at: row.created_at, id: row.id });

export function isUnread(conversation: Conversation, side: ChatSide) {
  return (
    !!conversation.last_message &&
    compareTime(conversation.last_message_at, conversation[readField(side)]) > 0
  );
}

export async function recordNotificationRead(
  qc: QueryClient,
  account: string,
  id: string,
  side: ChatSide,
  timestamp: string,
) {
  const key = ["notify-feed", account];
  await qc.cancelQueries({ queryKey: key, exact: true });
  const field = readField(side);
  const update = (row: Conversation) =>
    row.id === id && compareTime(timestamp, row[field]) > 0 ? { ...row, [field]: timestamp } : row;
  qc.setQueryData<{ convs: Conversation[]; olderConvs: Conversation[] }>(
    key,
    (feed) =>
      feed && {
        ...feed,
        convs: feed.convs.map(update),
        olderConvs: feed.olderConvs.map(update),
      },
  );
  void qc.invalidateQueries({ queryKey: key, exact: true });
}

export function cursorFilter(column: string, cursor: Cursor, ascending: boolean) {
  const op = ascending ? "gt" : "lt";
  return `${column}.${op}.${cursor.at},and(${column}.eq.${cursor.at},id.${op}.${cursor.id})`;
}

export function mergeChatRows<Row extends { id: string }>(
  cursor: (row: Row) => Cursor,
  ...groups: Row[][]
) {
  const byId = new Map<string, Row>();
  for (const group of groups) for (const row of group) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => compareCursor(cursor(b), cursor(a)));
}

export async function getConversationPage(
  token: string,
  scope: ChatScope | null,
  request: PageRequest,
  signal: AbortSignal | undefined,
  size = CHAT_PAGE_SIZE + 1,
) {
  const ascending = request.direction === "newer";
  let query = supabase
    .from("conversations")
    .select(CONVERSATION_FIELDS)
    .not("last_message", "is", null);
  if (scope?.side === "shop") query = query.eq("shop_id", scope.shopId);
  if (scope?.side === "customer") query = query.eq("customer_id", scope.account);
  if (request.cursor) query = query.or(cursorFilter("last_message_at", request.cursor, ascending));
  query = query
    .order("last_message_at", { ascending })
    .order("id", { ascending })
    .limit(size)
    .setHeader("Authorization", `Bearer ${token}`);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function getMessagePage(
  token: string,
  conversationId: string,
  request: PageRequest,
  signal?: AbortSignal,
) {
  const ascending = request.direction === "newer";
  let query = supabase
    .from("messages")
    .select(MESSAGE_FIELDS)
    .eq("conversation_id", conversationId);
  if (request.cursor) query = query.or(cursorFilter("created_at", request.cursor, ascending));
  query = query
    .order("created_at", { ascending })
    .order("id", { ascending })
    .limit(CHAT_PAGE_SIZE + 1)
    .setHeader("Authorization", `Bearer ${token}`);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function advanceChatRead(
  scope: ChatScope,
  token: string,
  conversationId: string,
  timestamp: string,
) {
  const field = readField(scope.side);
  const marker =
    scope.side === "customer" ? { customer_last_read: timestamp } : { shop_last_read: timestamp };
  let query = supabase
    .from("conversations")
    .update(marker)
    .eq("id", conversationId)
    .eq("shop_id", scope.shopId)
    .lt(field, timestamp);
  if (scope.side === "customer") query = query.eq("customer_id", scope.account);
  const { error } = await query.setHeader("Authorization", `Bearer ${token}`);
  if (error) throw error;
}

export type MessageIntent = {
  replyTo?: string | undefined;
  id: string;
  body: string;
  productId: string | null;
  draft: string;
};
type DeliveryResult = { status: "sent"; message: Message } | { status: "rejected" | "unconfirmed" };

export async function deliverMessage(
  scope: ChatScope,
  token: string,
  conversationId: string,
  intent: MessageIntent,
): Promise<DeliveryResult> {
  const bearer = `Bearer ${token}`;
  let rejected = false;
  try {
    const { data, error } = await supabase
      .from("messages")
      .insert({
        id: intent.id,
        conversation_id: conversationId,
        sender_id: scope.account,
        body: intent.body,
        product_id: intent.productId,
      })
      .select(MESSAGE_FIELDS)
      .maybeSingle()
      .setHeader("Authorization", bearer);
    if (!error && data) return { status: "sent", message: data };
    // A rejected statement is known to have rolled back. A duplicate ID can be an earlier success.
    rejected = !!error?.code && /^(?:22\w{3}|23(?!505)\w{3}|42501|P0001)$/.test(error.code);
  } catch {
    // Check the exact client-generated ID when the request outcome is unknown.
  }
  try {
    const { data, error } = await supabase
      .from("messages")
      .select(MESSAGE_FIELDS)
      .eq("conversation_id", conversationId)
      .eq("sender_id", scope.account)
      .eq("id", intent.id)
      .maybeSingle()
      .setHeader("Authorization", bearer);
    if (!error && data) return { status: "sent", message: data };
    if (!error && rejected) return { status: "rejected" };
  } catch {
    // Retain the original ID for an explicit retry.
  }
  return { status: "unconfirmed" };
}

export async function customerThread(account:string, id:string, token:string) {
 const {data,error}=await supabase.from("conversations").select(CONVERSATION_FIELDS).eq("customer_id",account).eq("id",id).single().setHeader("Authorization","Bearer "+token);
 if(error)throw error;
 return data;
}

export async function getOrCreateConversation(
  scope: ChatScope,
  token: string,
  productId: string | undefined,
  fallbackName: string | null,
) {
  const bearer = `Bearer ${token}`;
  const find = () =>
    supabase
      .from("conversations")
      .select("id")
      .eq("shop_id", scope.shopId)
      .eq("customer_id", scope.account)
      .maybeSingle()
      .setHeader("Authorization", bearer);
  const found = await find();
  if (found.error) throw found.error;
  if (found.data) return found.data.id;
  const profile = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", scope.account)
    .maybeSingle()
    .setHeader("Authorization", bearer);
  const { data, error } = await supabase
    .from("conversations")
    .insert({
      shop_id: scope.shopId,
      customer_id: scope.account,
      customer_name: profile.data?.full_name || fallbackName,
      product_id: productId ?? null,
    })
    .select("id")
    .maybeSingle()
    .setHeader("Authorization", bearer);
  if (data && !error) return data.id;
  const existing = await find();
  if (existing.data && !existing.error) return existing.data.id;
  throw error ?? existing.error ?? new Error("Conversation creation was not confirmed");
}
