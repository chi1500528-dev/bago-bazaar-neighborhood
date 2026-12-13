import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  eq: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
  statuses: vi.fn(),
  delete: vi.fn(),
  result: { data: [], count: 73, error: null as null | Error },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const builder = {
        select: () => builder,
        eq: (key: string, value: string) => {
          mock.eq(key, value);
          return builder;
        },
        order: (key: string, options: unknown) => {
          mock.order(key, options);
          return builder;
        },
        in: (key: string, statuses: string[]) => {
          mock.statuses(key, statuses);
          return builder;
        },
        range: (start: number, end: number) => {
          mock.range(start, end);
          return builder;
        },
        delete: () => {
          mock.delete();
          return builder;
        },
        then: (resolve: (value: typeof mock.result) => unknown) =>
          Promise.resolve(mock.result).then(resolve),
      };
      return builder;
    },
  },
}));
import { customerOrders, clearOwnWishlist } from "@/lib/customer-shopping";

beforeEach(() => {
  vi.clearAllMocks();
  mock.result.error = null;
});
it("Active lists every order that is not yet completed or cancelled", async () => {
  await customerOrders("customer-a", "active", null, 0);
  expect(mock.statuses).toHaveBeenCalledWith("status", [
    "pending",
    "confirmed",
    "preparing",
    "ready",
    "out_for_delivery",
  ]);
});
it("scopes History to the customer, filters by status and pages deterministically", async () => {
  await customerOrders("customer-a", "history", null, 5);
  expect(mock.eq).toHaveBeenCalledWith("customer_id", "customer-a");
  expect(mock.range).toHaveBeenCalledWith(60, 71);
  expect(mock.order).toHaveBeenCalledWith("created_at", { ascending: false });
  expect(mock.order).toHaveBeenCalledWith("id", { ascending: false });
  expect(mock.statuses).toHaveBeenLastCalledWith("status", ["completed", "cancelled"]);
  await customerOrders("customer-a", "history", "cancelled", 0);
  expect(mock.statuses).toHaveBeenLastCalledWith("status", ["cancelled"]);
});
it("clear all deletes only the current customer's wishlist, never another user's records", async () => {
  await clearOwnWishlist("customer-a");
  expect(mock.delete).toHaveBeenCalledTimes(1);
  expect(mock.eq).toHaveBeenCalledWith("user_id", "customer-a");
});
it("clear all refuses a missing user and propagates database failure", async () => {
  await expect(clearOwnWishlist("")).rejects.toThrow();
  expect(mock.delete).not.toHaveBeenCalled();
  mock.result.error = new Error("denied");
  await expect(clearOwnWishlist("customer-a")).rejects.toThrow("denied");
});
