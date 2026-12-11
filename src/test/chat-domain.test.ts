import { expect, it } from "vitest";
import {
  QUICK_REPLY_MAX,
  arrangeInbox,
  chatFlags,
  cleanQuickReply,
  type InboxView,
} from "@/lib/domain/chat";

// Newest first, as the inbox loads them.
const rows = [
  { id: "a", name: "Aye Aye", last: "Is it in stock?", unread: true },
  { id: "b", name: "Ko Min", last: "Thank you", unread: false },
  { id: "c", name: "Su Su", last: "Delivery fee?", unread: true },
  { id: "d", name: "Zaw", last: "ok", unread: false },
];
const flags = chatFlags([
  { conversation_id: "c", pinned_at: "2026-12-01T00:00:00Z", archived_at: null },
  { conversation_id: "d", pinned_at: "2026-12-02T00:00:00Z", archived_at: null },
  { conversation_id: "b", pinned_at: null, archived_at: "2026-12-03T00:00:00Z" },
]);
const ids = (view: InboxView, query = "") =>
  arrangeInbox(rows, {
    flags,
    view,
    query,
    text: (row) => `${row.name} ${row.last}`,
    unread: (row) => row.unread,
  }).map((row) => row.id);

it("always lists pinned conversations first and keeps newest-first order inside each group", () => {
  expect(ids("all")).toEqual(["c", "d", "a"]);
});

it("hides archived conversations everywhere except the archived view", () => {
  expect(ids("all")).not.toContain("b");
  expect(ids("unread")).toEqual(["c", "a"]);
  expect(ids("archived")).toEqual(["b"]);
});

it("searches names and the last message without regard to letter case", () => {
  expect(ids("all", "  DELIVERY ")).toEqual(["c"]);
  expect(ids("all", "aye")).toEqual(["a"]);
  expect(ids("archived", "min")).toEqual(["b"]);
  expect(ids("all", "min")).toEqual([]);
});

it("accepts quick replies of 1 to 300 characters only", () => {
  expect(cleanQuickReply("  Yes,   we deliver \n today ")).toBe("Yes, we deliver today");
  expect(cleanQuickReply("   ")).toBeNull();
  expect(cleanQuickReply("x".repeat(QUICK_REPLY_MAX))).toHaveLength(QUICK_REPLY_MAX);
  expect(cleanQuickReply("x".repeat(QUICK_REPLY_MAX + 1))).toBeNull();
});
