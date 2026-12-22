import { describe, expect, it } from "vitest";
import {
  emptyReadState,
  filterNotices,
  groupByDay,
  isUnread,
  markAllRead,
  markRead,
  parseReadState,
  type Notice,
} from "@/lib/domain/notifications";

const now = Date.parse("2026-12-23T05:00:00Z"); // 11:30 in Yangon
const notice = (key: string, kind: Notice["kind"], at: string): Notice => ({ key, kind, at });
const list = [
  notice("order:1", "orders", "2026-12-23T03:00:00Z"),
  notice("promo:1", "promotions", "2026-12-22T10:00:00Z"),
  notice("order:2", "orders", "2026-12-20T10:00:00Z"),
];

describe("customer notifications", () => {
  it("groups by Yangon day as Today, Yesterday and earlier dates, newest first", () => {
    const days = groupByDay([...list].reverse(), now);
    expect(days.map((d) => d.label)).toEqual(["today", "yesterday", "date"]);
    expect(days.map((d) => d.items.map((n) => n.key))).toEqual([["order:1"], ["promo:1"], ["order:2"]]);
    // 18:00 UTC is already the next day in Yangon.
    expect(groupByDay([notice("order:3", "orders", "2026-12-22T18:00:00Z")], now)[0]?.label).toBe("today");
  });
  it("filters All, Orders and Promotions without any chat kind", () => {
    expect(filterNotices(list)).toHaveLength(3);
    expect(filterNotices(list, "orders").map((n) => n.key)).toEqual(["order:1", "order:2"]);
    expect(filterNotices(list, "promotions").map((n) => n.key)).toEqual(["promo:1"]);
  });
  it("starts unread, marks one item, and marks all only for what is listed", () => {
    expect(list.every((n) => isUnread(emptyReadState, n))).toBe(true);
    const one = markRead(emptyReadState, list[2]!);
    expect(isUnread(one, list[2]!)).toBe(false);
    expect(isUnread(one, list[0]!)).toBe(true);
    const all = markAllRead(one, list);
    expect(list.some((n) => isUnread(all, n))).toBe(false);
    expect(isUnread(all, notice("order:9", "orders", "2026-12-23T04:00:00Z"))).toBe(true);
    expect(markAllRead(emptyReadState, [])).toBe(emptyReadState);
  });
  it("ignores damaged saved read marks", () => {
    expect(parseReadState("x")).toEqual(emptyReadState);
    expect(parseReadState({ all: "nope", keys: [1, "order:1"] })).toEqual({ all: null, keys: ["order:1"] });
  });
});
