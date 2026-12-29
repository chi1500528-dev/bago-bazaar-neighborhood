import { expect, it, vi } from "vitest";
import { availablePage } from "@/lib/domain/pos-availability";
it("finds authorized matches beyond the unfiltered search limit and continues past an empty page of matches", async () => {
  const items = Array.from({ length: 300 }, (_, id) => ({ id, stock: id < 250 ? 0 : 1 }));
  const page = vi.fn(async (offset: number, limit: number) => items.slice(offset, offset + limit));
  const signal = new AbortController().signal;
  const found = await availablePage(page, "stock", signal, 25);
  expect(found).toEqual(items.slice(250, 275));
  expect(page).toHaveBeenCalledTimes(2);
  expect(await availablePage(page, "out", signal)).toEqual(items.slice(0, 250));
});
it("discards a stale page when the shop or search changes", async () => {
  const controller = new AbortController();
  const page = async () => {
    controller.abort();
    return [{ stock: 2 }];
  };
  await expect(availablePage(page, "stock", controller.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
});
