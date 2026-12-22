/**
 * Customer Notifications: real order status events and published promotions only. Chat stays in
 * Messages. Read marks are kept per account on the device in use until a synced store is approved.
 */
export type NoticeKind = "orders" | "promotions";
export type Notice = {
  /** Unique across kinds, e.g. "order:<history id>" or "promo:<promotion id>". */
  key: string;
  kind: NoticeKind;
  /** When the real event happened (status change time, promotion start). */
  at: string;
};
export type ReadState = { all: string | null; keys: string[] };
export const emptyReadState: ReadState = { all: null, keys: [] };
const KEPT_KEYS = 300;

export function parseReadState(raw: unknown): ReadState {
  if (!raw || typeof raw !== "object") return emptyReadState;
  const value = raw as { all?: unknown; keys?: unknown };
  return {
    all: typeof value.all === "string" && Number.isFinite(Date.parse(value.all)) ? value.all : null,
    keys: Array.isArray(value.keys)
      ? value.keys.filter((key): key is string => typeof key === "string").slice(-KEPT_KEYS)
      : [],
  };
}

export function isUnread(state: ReadState, notice: Notice) {
  if (state.keys.includes(notice.key)) return false;
  return !state.all || Date.parse(notice.at) > Date.parse(state.all);
}

export function markRead(state: ReadState, notice: Notice): ReadState {
  if (!isUnread(state, notice)) return state;
  return { ...state, keys: [...state.keys, notice.key].slice(-KEPT_KEYS) };
}

/** Marks exactly what is listed now: nothing that arrives later is read in advance. */
export function markAllRead(state: ReadState, shown: readonly Notice[]): ReadState {
  const latest = shown.reduce((max, notice) => Math.max(max, Date.parse(notice.at)), -Infinity);
  if (!Number.isFinite(latest)) return state;
  const all = state.all && Date.parse(state.all) >= latest ? state.all : new Date(latest).toISOString();
  // Promotions scheduled for later keep their own marks; older individual marks are covered.
  return { all, keys: state.keys.filter((key) => shown.every((notice) => notice.key !== key)) };
}

export function filterNotices<T extends Notice>(notices: readonly T[], kind?: NoticeKind) {
  return kind ? notices.filter((notice) => notice.kind === kind) : [...notices];
}

const dayKey = (time: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(new Date(time));

export type NoticeDay<T> = { day: string; label: "today" | "yesterday" | "date"; items: T[] };

/** Newest first, grouped by the Yangon calendar day the event happened on. */
export function groupByDay<T extends Notice>(notices: readonly T[], now: number): NoticeDay<T>[] {
  const today = dayKey(now);
  const yesterday = dayKey(now - 86_400_000);
  const days: NoticeDay<T>[] = [];
  const sorted = [...notices].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  for (const notice of sorted) {
    const day = dayKey(Date.parse(notice.at));
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(notice);
    else
      days.push({
        day,
        label: day === today ? "today" : day === yesterday ? "yesterday" : "date",
        items: [notice],
      });
  }
  return days;
}
