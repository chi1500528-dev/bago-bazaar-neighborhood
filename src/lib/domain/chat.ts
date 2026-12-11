// Platform-neutral inbox rules: pin/archive ordering, search and quick-reply limits.

export type InboxView = "all" | "unread" | "archived";
export type ChatStateRow = {
  conversation_id: string;
  pinned_at: string | null;
  archived_at: string | null;
};
export type ChatFlags = { pinned: Record<string, string>; archived: Record<string, string> };

export const QUICK_REPLY_MAX = 300;
export const QUICK_REPLY_LIMIT = 12;
/** Read marker that is older than any message, so the conversation shows as unread. */
export const UNREAD_MARKER = "1970-01-01T00:00:00.000Z";

export function chatFlags(rows: ChatStateRow[]): ChatFlags {
  const flags: ChatFlags = { pinned: {}, archived: {} };
  for (const row of rows) {
    if (row.pinned_at) flags.pinned[row.conversation_id] = row.pinned_at;
    if (row.archived_at) flags.archived[row.conversation_id] = row.archived_at;
  }
  return flags;
}

/**
 * `rows` arrive newest first. Archived conversations only show in the archived view;
 * elsewhere pinned conversations always come first, each group keeping newest-first order.
 */
export function arrangeInbox<Row extends { id: string }>(
  rows: Row[],
  options: {
    flags: ChatFlags;
    view: InboxView;
    query: string;
    text: (row: Row) => string;
    unread: (row: Row) => boolean;
  },
): Row[] {
  const { flags, view, text, unread } = options;
  const query = options.query.trim().toLocaleLowerCase();
  const shown = rows.filter((row) => {
    const archived = row.id in flags.archived;
    if (view === "archived" ? !archived : archived) return false;
    if (view === "unread" && !unread(row)) return false;
    return !query || text(row).toLocaleLowerCase().includes(query);
  });
  if (view === "archived") return shown;
  return [
    ...shown.filter((row) => row.id in flags.pinned),
    ...shown.filter((row) => !(row.id in flags.pinned)),
  ];
}

/** Returns the reply text to save, or null when it is empty or too long. */
export function cleanQuickReply(text: string): string | null {
  const body = text.trim().replace(/\s+/g, " ");
  return body && body.length <= QUICK_REPLY_MAX ? body : null;
}
