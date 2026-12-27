import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ListFilter } from "@/components/site/list-filter";
import { CatalogFilterSheet } from "@/components/site/catalog-filters";
import { translate, type TKey } from "@/lib/i18n/dict";
import { emptyCatalogFilters } from "@/lib/catalog";

const native = vi.hoisted(() => ({ listen: vi.fn(), remove: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" } }));
vi.mock("@capacitor/app", () => ({ App: { addListener: native.listen } }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({ t: (key: TKey) => translate("en", key) }),
}));
vi.mock("@/lib/catalog", () => ({
  emptyCatalogFilters: { category: "", min: "", max: "", inStock: false, method: "" },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("keeps a long category list inside Filters and handles Android Back one layer at a time", async () => {
  const apply = vi.fn();
  native.listen.mockResolvedValue({ remove: native.remove });
  render(
    <CatalogFilterSheet
      filters={emptyCatalogFilters}
      onApply={apply}
      trigger={<button>Open filters</button>}
      categories={Array.from({ length: 45 }, (_, i) => ({ id: String(i), name: "Category " + i }))}
    />,
  );
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("Open filters");
  await waitFor(() =>
    expect(native.listen).toHaveBeenCalledWith("backButton", expect.any(Function)),
  );
  const back = native.listen.mock.calls[0]![1];
  click("Category All");
  const list = within(screen.getByRole("dialog")).getByRole("group", { name: "Category" });
  expect(within(list).getAllByRole("button")).toHaveLength(46);
  act(() => back());
  expect(screen.queryByRole("group", { name: "Category" })).toBeNull();
  click("Category All");
  click("Category 44");
  act(() => back());
  await waitFor(() => expect(native.remove).toHaveBeenCalledOnce());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(apply).not.toHaveBeenCalled();
  click("Open filters");
  click("Category All");
  click("Category 44");
  click("Apply filters");
  expect(apply).toHaveBeenCalledWith({ ...emptyCatalogFilters, category: "44" });
});

it("keeps scoped filter drafts local until Apply and discards them on Android Back", async () => {
  const apply = vi.fn();
  native.listen.mockResolvedValue({ remove: native.remove });
  render(
    <ListFilter
      label="Stock"
      value="in"
      options={[
        ["in", "Available"],
        ["out", "Sold out"],
      ]}
      apply={apply}
    />,
  );
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("Stock");
  click("Sold out");
  await waitFor(() => expect(native.listen).toHaveBeenCalled());
  act(() => { native.listen.mock.calls.at(-1)![1](); });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(apply).not.toHaveBeenCalled();
  click("Stock");
  expect(screen.getByRole("button", { name: "Available" })).toHaveAttribute("aria-pressed", "true");
  click(translate("en", "filter.clear"));
  expect(apply).not.toHaveBeenCalled();
  click(translate("en", "filter.apply"));
  expect(apply).toHaveBeenCalledWith("");
});
