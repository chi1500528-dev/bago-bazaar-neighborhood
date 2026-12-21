import { expect, it } from "vitest";
import { orderBaseline, orderTime } from "@/lib/order-events";
it("keeps Yangon dates around midnight", () => {
  expect(orderTime("2026-12-13T16:31Z", "en")).toContain("23:01");
  expect(orderTime("2026-12-13T17:31Z", "en")).toMatch(/14 Dec.*00:01/);
});
it("baselines each owner and shop, ignores re-entry and repeats", () => {
  const r = (id: string, n: number, shop_id = "a") => ({
    id,
    shop_id,
    created_at: new Date(n).toISOString(),
    recipient_name: "same",
  });
  const poll = orderBaseline(),
    old = r("1", 1),
    recent = r("2", 2),
    added = [r("3", 3), r("4", 3)];
  expect(poll("me", ["a"], [recent]).size).toBe(0);
  expect(poll("me", ["a"], []).size).toBe(0);
  expect(poll("me", ["a", "b"], [old, recent, r("5", 9, "b")]).size).toBe(0);
  expect([...poll("me", ["a"], added)]).toEqual(["3", "4"]);
  for (const fn of [poll, orderBaseline()]) expect(fn("me", ["a"], added).size).toBe(0);
  expect(poll("other", ["a"], added).size).toBe(0);
});
it("keeps the last successful poll during failure, status changes and shop switches", () => {
  const poll = orderBaseline();
  const a = { shop_id: "a", created_at: "2026-12-13T17:29:00Z", id: "a1", status: "pending" };
  const b = { ...a, shop_id: "b", id: "b1" };
  const read = (rows: (typeof a)[] | null) => [...poll("one", ["a", "b"], rows)];
  expect(read([a, b])).toEqual([]);
  expect(read(null)).toEqual([]);
  expect(read([{ ...a, status: "ready" }, b])).toEqual([]);
  expect(read([a, b, { ...b, id: "b2", created_at: "2026-12-13T17:31:00Z" }])).toEqual(["b2"]);
  expect(read([a, b])).toEqual([]);
  expect(poll("one", ["a"], [a]).size).toBe(0);
  expect(read([a, b])).toEqual([]);
});
