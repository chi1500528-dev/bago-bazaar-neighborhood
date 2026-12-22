import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const mock = vi.hoisted(() => ({
  categories: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  account: "owner-a",
  search: "shop",
  lookup: vi.fn(),
  update: vi.fn(),
  alert: vi.fn(),
  summary: vi.fn(),
  page: vi.fn(),
  posDay: vi.fn(),
  onlineReport: vi.fn(),
  posReport: vi.fn(),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
    pick: (_my: string, en: string) => en,
    lang: "en",
    session: { user: { id: mock.account }, access_token: `${mock.account}-token` },
  }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({
    children,
    to,
    search,
  }: {
    children: ReactNode;
    to: string;
    search?: Record<string, string>;
  }) => <a href={search ? `${to}?${new URLSearchParams(search)}` : to}>{children}</a>,
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/queries", () => ({
  categoriesQuery: { queryKey: ["categories"], queryFn: async () => [] },
  townshipsQuery: { queryKey: ["townships"], queryFn: async () => [] },
  shopCategoriesQuery: (id: string) => ({
    queryKey: ["shop-categories", id],
    queryFn: async () => mock.categories(id),
  }),
}));
vi.mock("@/components/site/barcode-scanner", () => ({
  BarcodeScanner: ({
    open,
    onRead,
    onClose,
  }: {
    open: boolean;
    onRead: (s: string) => void;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog">
        <button onClick={() => onRead("123456")}>Read barcode</button>
        <button onClick={onClose}>Cancel scan</button>
      </div>
    ) : null,
}));
vi.mock("@/components/site/product-import", () => ({ ImportHistory: () => null }));
vi.mock("@/components/site/stock-actions", () => ({ StockActions: () => null }));
vi.mock("@/components/site/upload", () => ({ ImageField: () => null }));
vi.mock("@/components/site/receipt-settings", () => ({
  ReceiptSettingsCard: ({
    onDraftState,
  }: {
    onDraftState?: (state: { dirty: boolean; busy: boolean }) => void;
  }) => (
    <>
      <button type="button" onClick={() => onDraftState?.({ dirty: true, busy: false })}>
        Edit receipt draft
      </button>
      <button type="button" onClick={() => onDraftState?.({ dirty: true, busy: true })}>
        Start receipt save
      </button>
    </>
  ),
}));
vi.mock("@/lib/notify", () => ({ useUnreadCounts: () => ({ newOrders: 0, shopMessages: 0 }) }));
vi.mock("@/components/site/pos", () => ({
  confirmLeavePos: () => true,
  PosSell: () => <input aria-label="Fixture POS search" />,
}));
vi.mock("@/components/site/chat", () => ({ ChatInbox: () => null }));
vi.mock("@/lib/pos", () => ({ pos: { day: mock.posDay }, notInstalled: () => false }));
vi.mock("@/lib/reports", () => ({ reports: { orders: mock.onlineReport, pos: mock.posReport } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: mock.alert } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(),
    from: (table: string) => ({
      insert: mock.add,
      delete: () => ({ eq: mock.remove }),
      select: () => ({
        eq: (column: string, value: string) => {
          if (table === "shops") return { order: () => mock.lookup(value) };
          const filters: [string, string, unknown][] = [["eq", column, value]];
          const ordering: [string, unknown][] = [];
          let bounds: [number, number];
          const add = (op: string) => (field: string, input: unknown) => {
            filters.push([op, field, input]);
            return request;
          };
          const request = {
            eq: add("eq"),
            neq: add("neq"),
            gte: add("gte"),
            lt: add("lt"),
            lte: add("lte"),
            in: add("in"),
            or: (condition: string) => add("or")("search", condition),
            order: (field: string, options: unknown) => {
              ordering.push([field, options]);
              return request;
            },
            limit: () => mock.summary(table, filters),
            range: (from: number, to: number) => {
              bounds = [from, to];
              return request;
            },
            abortSignal: () =>
              bounds ? mock.page(table, filters, ordering, bounds) : mock.summary(table, filters),
            then: (resolve: (value: unknown) => void) =>
              Promise.resolve(
                bounds ? mock.page(table, filters, ordering, bounds) : mock.summary(table, filters),
              ).then(resolve),
          };
          return request;
        },
      }),
      update: (payload: unknown) => {
        let id: string;
        const request = {
          eq: (column: string, value: string) => {
            if (column === "id") id = value;
            return request;
          },
          setHeader: () => request,
          select: () => request,
          maybeSingle: () => mock.update(id, payload),
          then: (resolve: (outcome: unknown) => void, reject: () => void) =>
            Promise.resolve(mock.update(id, payload)).then(resolve, reject),
        };
        return request;
      },
    }),
  },
}));

import { Route } from "@/routes/merchant";

const shop = (id: string, name: string, address: string) => ({
  id,
  name,
  address,
  slug: id,
  status: "pending",
  offers_delivery: true,
  offers_pickup: false,
});

it("returns to the previous Low-stock page when its last product moves out of the filter", async () => {
  vi.mocked(Route.useSearch).mockReturnValue({ tab: "products", low: true });
  const records = Array.from({ length: 16 }, (_, index) => ({
    id: `product-${index + 1}`,
    name: `Fixture item ${index + 1}`,
    stock: 2,
    price: 1000,
    images: [],
    is_active: index % 2 === 0,
  }));
  mock.summary.mockImplementation(async () => ({ error: null, count: records.length, data: [] }));
  mock.page.mockImplementation(async (_table, _filters, _ordering, [from, to]) =>
    from >= records.length
      ? { error: { code: "PGRST103" }, count: null, data: null }
      : { error: null, count: records.length, data: records.slice(from, to + 1) },
  );
  const { qc } = mount();
  expect(await screen.findByText("Page 1 of 2")).toBeVisible();
  expect(screen.getByRole("button", { name: /^Low stock/, pressed: true })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: translate("en", "inv.next") }));
  expect(await screen.findByText("Fixture item 16")).toBeVisible();
  records.pop();
  await act(() => qc.invalidateQueries({ queryKey: ["my-products", "shop-a"] }));
  expect(await screen.findByText("Fixture item 1")).toBeVisible();
  expect(screen.getByRole("button", { name: /^Low stock/, pressed: true })).toBeVisible();
  expect(screen.queryByText("Fixture item 16")).toBeNull();
});

it("offers Retry for an inventory failure and hides unrelated rows while a new search loads", async () => {
  mock.search = "products";
  let finishSearch: (value: unknown) => void = () => {};
  mock.page
    .mockResolvedValueOnce({ error: { code: "OFFLINE" }, count: null, data: null })
    .mockResolvedValueOnce({
      error: null,
      count: 1,
      data: [{ id: "p1", name: "Fixture kettle", stock: 4, images: [], price: 1000 }],
    })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSearch = resolve;
        }),
    );
  mount();
  fireEvent.click(await screen.findByRole("button", { name: translate("en", "common.retry") }));
  expect(await screen.findByText("Fixture kettle")).toBeVisible();
  fireEvent.change(
    screen.getByRole("textbox", { name: translate("en", "merchant.search_products") }),
    { target: { value: "tea" } },
  );
  await waitFor(() => expect(mock.page).toHaveBeenCalledTimes(3));
  expect(screen.queryByText("Fixture kettle")).toBeNull();
  await act(() => finishSearch({ error: null, count: 0, data: [] }));
  expect(await screen.findByText(translate("en", "pos.no_results"))).toBeVisible();
});
const shopA = shop("shop-a", "Shop A", "Address A");
const shopB = shop("shop-b", "Shop B", "Address B");
const shopC = shop("shop-c", "Shop C", "Address C");

async function editShop() {
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
}
it("views saved details, validates changes, cancels and retains a failed save until retry", async () => {
  const record = {...shopA, opening_hours:"9:00 AM–9:00 PM"}; mock.lookup.mockResolvedValue({data:[record,shopB]});
  mount();
  expect(await screen.findByText("Address A")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  await editShop();
  // The hours dropdown shows its choice as text (theme-aware dropdown, not a native select).
  expect(screen.getByLabelText("Closes")).toHaveTextContent("21:00");
  expect(screen.getByLabelText("Opens")).toHaveTextContent("09:00");
  const save = () => screen.getByRole("button", { name: "Save" });
  expect(save()).toBeDisabled();
  const name = screen.getByDisplayValue("Shop A");
  fireEvent.change(name, { target: { value: " " } });
  expect(save()).toBeDisabled();
  fireEvent.change(name, { target: { value: "Different" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(mock.update).not.toHaveBeenCalled();
  await editShop();
  fireEvent.change(screen.getByDisplayValue("Address A"), { target: { value: "New street" } });
  mock.update
    .mockResolvedValueOnce({ error: { message: "offline" } })
    .mockResolvedValueOnce({ data: { id: "shop-a" } });
  fireEvent.click(save());
  await waitFor(() => expect(mock.alert).toHaveBeenCalled());
  expect(screen.getByDisplayValue("New street")).toBeVisible();
  mock.lookup.mockResolvedValue({ data: [{ ...record, address: "New street" }, shopB] });
  fireEvent.click(save());
  expect(await screen.findByText("New street")).toBeVisible();
  expect(mock.update.mock.calls.at(-1)?.[1].opening_hours).toBe(record.opening_hours); expect(screen.getByText(record.opening_hours)).toBeVisible();
  for (const key of [
    "public_delivery_note",
    "public_pickup_note",
    "maps_embed_url",
    "maps_open_url",
  ])
    expect(mock.update.mock.calls.at(-1)?.[1]).not.toHaveProperty(key);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});
it("displays a matched barcode in the selected inventory without writing a product", async () => {
  mock.search = "products";
  mock.page.mockImplementation((_table, filters) =>
    JSON.stringify(filters).includes("barcode.ilike.%123456%")
      ? {
          count: 1,
          error: null,
          data: [
            {
              id: "tea",
              images: [],
              name: "Matched tea",
              barcode: "123456",
              price: 4500,
              stock: 4,
              is_active: true,
            },
          ],
        }
      : { count: 0, error: null, data: [] },
  );
  mount();
  fireEvent.click(await screen.findByRole("button", { name: translate("en", "scan.button") }));
  fireEvent.click(screen.getByText("Read barcode"));
  expect(await screen.findByText("Matched tea")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mock.update).not.toHaveBeenCalled();
});
it("uses scanned input for shop inventory only and preserves manual input on cancel", async () => {
  mock.search = "products";
  mount();
  const input = await screen.findByRole("textbox", {
    name: translate("en", "merchant.search_products"),
  });
  const camera = () =>
    fireEvent.click(screen.getByRole("button", { name: translate("en", "scan.button") }));
  fireEvent.change(input, { target: { value: "manual" } });
  camera();
  fireEvent.click(screen.getByText("Cancel scan"));
  expect(input).toHaveValue("manual");
  camera();
  fireEvent.click(screen.getByText("Read barcode"));
  expect(input).toHaveValue("123456");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(await screen.findByText(translate("en", "pos.no_results"))).toBeVisible();
  expect(mock.page).toHaveBeenLastCalledWith(
    "products",
    expect.arrayContaining([
      ["eq", "shop_id", "shop-a"],
      ["or", "search", expect.stringContaining("barcode.ilike.%123456%")],
    ]),
    expect.anything(),
    expect.anything(),
  );
  expect(mock.update).not.toHaveBeenCalled();
});
it("expands only on request and refreshes the selected shop count after add, rename and confirmed deletion", async () => {
  mock.search = "products";
  const items = [{ id: "1", name: "Tea" }];
  mock.categories.mockImplementation((id) => (id === "shop-a" ? items.map((x) => ({ ...x })) : []));
  mock.add.mockImplementation(({ name }) => {
    items.push({ id: "2", name });
    return { error: null };
  });
  mock.update.mockImplementation((_id, { name }) => {
    items[0]!.name = name;
    return { error: null };
  });
  mock.remove.mockImplementation(() => {
    items.shift();
    return { error: null };
  });
  mount();
  const toggle = await screen.findByRole("button", { name: /Manage categories.*1/ });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  fireEvent.change(screen.getByPlaceholderText(translate("en", "merchant.cat_placeholder")), {
    target: { value: "Coffee" },
  });
  fireEvent.click(screen.getByRole("button", { name: translate("en", "merchant.cat_add") }));
  await screen.findByText("Coffee");
  expect(toggle).toHaveTextContent("2");
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
  const field = screen.getByDisplayValue("Tea");
  fireEvent.change(field, { target: { value: "Green tea" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText("Green tea");
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const del = screen.getAllByRole("button", { name: "Delete" })[0]!;
  fireEvent.click(del);
  expect(mock.remove).not.toHaveBeenCalled();
  fireEvent.click(del);
  await waitFor(() => expect(toggle).toHaveTextContent("1"));
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(await screen.findByRole("button", { name: /Manage categories.*0/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
function mount() {
  const view = Route.options.component;
  if (typeof view !== "function") throw new Error("Missing merchant route component");
  const Component = view;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const renderView = () => (
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>
  );
  const screen = render(renderView());
  return { ...screen, qc, rerenderAccount: () => screen.rerender(renderView()) };
}

beforeEach(() => {
  localStorage.clear();
  mock.account = "owner-a";
  mock.search = "shop";
  mock.categories.mockReset().mockReturnValue([]);
  mock.lookup.mockReset().mockResolvedValue({ data: [shopA, shopB], error: null });
  mock.update.mockReset().mockResolvedValue({ data: { id: "shop-b" }, error: null });
  mock.alert.mockClear();
  mock.summary.mockReset().mockResolvedValue({ error: null, count: 0, data: [] });
  mock.page.mockReset().mockImplementation((table, filters) => mock.summary(table, filters));
  mock.posDay
    .mockReset()
    .mockResolvedValue({ data: { revenue: 0, count: 0, voided: 0 }, error: null });
  mock.onlineReport.mockReset().mockResolvedValue({ data: null, error: new Error("offline") });
  mock.posReport.mockReset().mockResolvedValue({ data: null, error: new Error("offline") });
  vi.spyOn(Route, "useSearch").mockImplementation(() => ({ tab: mock.search as "shop" }));
});

it("reaches order 101 with stable page ranges and recovers when the last page disappears", async () => {
  const records = Array.from({ length: 101 }, (_, index) => ({
    id: `order-${String(101 - index).padStart(3, "0")}`,
    order_no: 101 - index,
    recipient_name: `Fixture customer ${101 - index}`,
    status: "pending",
    total: 1000,
    delivery_method: "pickup",
    created_at: "2026-12-01T12:00:00Z",
  }));
  mock.summary.mockImplementation(async (_table, filters) => ({
    error: null,
    count: records.length,
    data: filters.length > 1 ? [] : records.slice(0, 100),
  }));
  mock.page.mockImplementation(async (_table, _filters, _ordering, [from, to]) =>
    from >= records.length
      ? { error: { code: "PGRST103" }, count: null, data: null }
      : { error: null, count: records.length, data: records.slice(from, to + 1) },
  );
  mock.search = "orders";
  const { qc } = mount();
  expect(await screen.findByText("Page 1 of 5")).toBeVisible();
  for (let page = 2; page <= 5; page++) {
    fireEvent.click(screen.getByRole("button", { name: translate("en", "shopping.next") }));
    expect(await screen.findByText(`Page ${page} of 5`)).toBeVisible();
  }
  expect(screen.getByRole("button", { name: /Fixture customer 1\b/ })).toBeVisible();
  expect(mock.page).toHaveBeenLastCalledWith(
    "orders",
    expect.arrayContaining([["eq", "shop_id", "shop-a"]]),
    [
      ["created_at", { ascending: false }],
      ["id", { ascending: false }],
    ],
    [100, 124],
  );
  expect(screen.getByRole("button", { name: translate("en", "shopping.next") })).toBeDisabled();
  records.pop();
  await act(() => qc.invalidateQueries({ queryKey: ["shop-orders", "shop-a"] }));
  expect(await screen.findByText("Page 4 of 4")).toBeVisible();
});

it("uses the Yangon day and matching statuses from the order shortcut", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T18:00:00Z"));
  const search = vi.mocked(Route.useSearch);
  search.mockReturnValue({ tab: "orders", orderView: "today" });
  const view = mount();
  expect(await screen.findByRole("button", { name: "Today only", pressed: true })).toBeVisible();
  await waitFor(() =>
    expect(mock.summary).toHaveBeenCalledWith("orders", [
      ["eq", "shop_id", "shop-a"],
      ["in", "status", ["confirmed", "preparing", "ready", "out_for_delivery"]],
      ["gte", "created_at", "2026-12-03T17:30:00.000Z"],
      ["lt", "created_at", "2026-12-04T17:30:00.000Z"],
    ]),
  );
  search.mockReturnValue({ tab: "orders", orderView: "pending" });
  view.rerenderAccount();
  await waitFor(() =>
    expect(mock.summary).toHaveBeenCalledWith("orders", [
      ["eq", "shop_id", "shop-a"],
      ["in", "status", ["pending"]],
    ]),
  );
  expect(
    screen.getByRole("button", { name: translate("en", "orders.tab_new"), pressed: true }),
  ).toBeVisible();
});

it.each([
  ["mkt", "rep.mkt"],
  ["pos", "rep.pos"],
] as const)("opens the %s report and retries a failed request", async (channel, label) => {
  vi.mocked(Route.useSearch).mockReturnValue({ tab: "reports", channel });
  mount();
  fireEvent.click(await screen.findByRole("button",{name:"Receipts"}));
  const tab = await screen.findByRole("tab", { name: translate("en", label), selected: true });
  expect(tab).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: translate("en", "common.retry") }));
  const request = channel === "mkt" ? mock.onlineReport : mock.posReport;
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(channel === "mkt" ? mock.posReport : mock.onlineReport).toHaveBeenCalledOnce();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("shows Counter POS without the Today summary on phone and desktop with the sale mounted across widths", async () => {
  mock.search = "sell";
  let notifyResize: (() => void) | undefined;
  vi.stubGlobal("innerWidth", 390);
  vi.spyOn(window, "matchMedia").mockImplementation(
    () =>
      ({
        addEventListener: (_type: string, handler: () => void) => {
          notifyResize = handler;
        },
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  mount();
  const search = await screen.findByRole("textbox", { name: "Fixture POS search" });
  expect(screen.queryByRole("region", { name: translate("en", "merchant.today") })).toBeNull();
  fireEvent.change(search, { target: { value: "unfinished sale" } });
  vi.stubGlobal("innerWidth", 1280);
  act(() => notifyResize?.());
  expect(screen.queryByRole("region", { name: translate("en", "merchant.today") })).toBeNull();
  expect(screen.getByRole("textbox", { name: "Fixture POS search" })).toBe(search);
  expect(search).toHaveValue("unfinished sale");
});

it("loads Shop B fields and submits them to Shop B after discarding the Shop A draft", async () => {
  const discard = vi.spyOn(window, "confirm").mockReturnValue(true);
  mount();
  await editShop();
  fireEvent.change(await screen.findByDisplayValue("Shop A"), {
    target: { value: "Draft from A" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  await editShop();
  fireEvent.change(screen.getByDisplayValue("Address B"), { target: { value: "New Address B" } });
  expect(screen.getByDisplayValue("New Address B")).toBeInTheDocument();
  expect(screen.queryByDisplayValue("Draft from A")).not.toBeInTheDocument();
  expect(discard).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mock.update).toHaveBeenCalledWith(
      "shop-b",
      expect.objectContaining({ name: "Shop B", address: "New Address B" }),
    ),
  );
});

it("keeps the active draft in place when the owner cancels a shop switch", async () => {
  const discard = vi.spyOn(window, "confirm").mockReturnValue(false);
  mount();
  await editShop();
  fireEvent.change(await screen.findByDisplayValue("Shop A"), {
    target: { value: "Draft from A" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();
  expect(screen.getByDisplayValue("Draft from A")).toBeInTheDocument();
  expect(discard).toHaveBeenCalledOnce();
});

it("guards shop navigation when receipt settings are dirty or saving", async () => {
  const discard = vi.spyOn(window, "confirm").mockReturnValue(false);
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Edit receipt draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(discard).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Start receipt save" }));
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(discard).toHaveBeenCalledOnce();
  expect(mock.alert).toHaveBeenCalledWith(translate("en", "merchant.shop_settings_saving"));
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();
});

it("asks the owner to retry a failed shop lookup before offering enrollment", async () => {
  mock.lookup.mockResolvedValueOnce({ data: null, error: new Error("Disconnected") });
  mock.lookup.mockResolvedValueOnce({ data: [], error: null });
  mount();
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByRole("heading", { name: "Open your shop" })).not.toBeInTheDocument();
  fireEvent.click(retry);
  expect(await screen.findByRole("heading", { name: "Open your shop" })).toBeInTheDocument();
});

it("does not switch shops during a save and ignores a late response from another account", async () => {
  let finishSave: (response: unknown) => void = () => {};
  const saving = new Promise((resolve) => {
    finishSave = resolve;
  });
  mock.update.mockReturnValue(saving);
  mock.lookup.mockImplementation((id) =>
    Promise.resolve({ data: id === "owner-a" ? [shopA, shopB] : [shopC], error: null }),
  );
  const page = mount();
  await editShop();
  fireEvent.change(screen.getByDisplayValue("Shop A"), { target: { value: "Changed" } });
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await waitFor(() => expect(mock.update).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();
  expect(screen.getByDisplayValue("Address A")).toBeInTheDocument();
  mock.account = "owner-b";
  page.rerenderAccount();
  expect(await screen.findByText("Address C")).toBeInTheDocument();
  await act(async () => finishSave({ data: { id: "shop-a" }, error: null }));
  expect(screen.getByText("Address C")).toBeInTheDocument();
});

it("saves public notes and only the embed URL while keeping checkout instructions separate", async () => {
  mock.lookup.mockResolvedValue({
    data: [
      {
        ...shopB,
        offers_pickup: true,
        pickup_info: "Private counter",
        public_pickup_note: null,
        public_delivery_note: null,
        maps_embed_url: null,
        maps_open_url: null,
      },
    ],
    error: null,
  });
  mount();
  await editShop();
  fireEvent.change(await screen.findByLabelText("Public pickup note"), {
    target: { value: "Public note" },
  });
  fireEvent.change(screen.getByLabelText("Public delivery note"), {
    target: { value: "Delivery area" },
  });
  const embed = screen.getByLabelText("Google Maps embed URL or iframe snippet");
  fireEvent.change(embed, { target: { value: "https://example.invalid/" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(mock.update).not.toHaveBeenCalled();
  const src = "https://www.google.com/maps/embed?pb=!1m2!2m1!1sBago";
  fireEvent.change(embed, { target: { value: '<iframe src="' + src + '" width="600"></iframe>' } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mock.update).toHaveBeenCalledWith(
      "shop-b",
      expect.objectContaining({
        public_pickup_note: "Public note",
        public_delivery_note: "Delivery area",
        maps_embed_url: src,
        pickup_info: "Private counter",
      }),
    ),
  );
});
