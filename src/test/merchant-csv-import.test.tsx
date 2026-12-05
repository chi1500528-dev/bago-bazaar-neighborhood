import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CsvImport } from "@/components/site/product-import";
import type { CsvStockScope, ImportStockIntent } from "@/lib/csv-stock-recovery";
import { translate } from "@/lib/i18n/dict";

const api = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  history: vi.fn(),
  rpc: vi.fn(),
  getSession: vi.fn(),
  stored: new Map<string, ImportStockIntent[]>(),
  failRead: false,
  failWrite: false,
  account: { user: { id: "owner" }, access_token: "fixture-token" },
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: api.account,
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
  }),
}));
vi.mock("@/lib/csv-stock-recovery", () => {
  const key = (scope: CsvStockScope) => JSON.stringify([scope.accountId, scope.shopId]);
  const read = async (scope: CsvStockScope) => {
    if (api.failRead) throw new Error("Storage unavailable");
    return api.stored.get(key(scope)) ?? [];
  };
  return {
    readImportStock: read,
    reserveImportStock: async (scope: CsvStockScope, intent: ImportStockIntent) => {
      if (api.failWrite) throw new Error("Write failed");
      api.stored.set(key(scope), [...(await read(scope)), intent]);
    },
    updateImportStock: async (
      scope: CsvStockScope,
      intent: ImportStockIntent,
      next: ImportStockIntent | null,
    ) => {
      if (api.failWrite) throw new Error("Write failed");
      const rows = (await read(scope)).flatMap((row) =>
        row.key === intent.key && row.phase === intent.phase ? (next ? [next] : []) : [row],
      );
      api.stored.set(key(scope), rows);
      return rows;
    },
  };
});
vi.mock("@/lib/queries", () => ({
  shopCategoriesQuery: () => ({ queryKey: ["fixture-categories"], queryFn: async () => [] }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: api.getSession },
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const chain = {
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return chain;
        },
        select: () => chain,
        order: () => chain,
        range: async () => ({ data: [product], error: null }),
        maybeSingle: () => ({
          setHeader: (_header: string, token: string) => {
            if (table !== "products" || !("changes" in filters))
              throw new Error("Unexpected CSV recovery read");
            return api.update(filters, token);
          },
        }),
        insert: table === "product_imports" ? api.history : api.insert,
        update: (changes: Record<string, unknown>) => {
          Object.assign(filters, { changes });
          return chain;
        },
      };
      return chain;
    },
    rpc: (name: string, args: Record<string, unknown>) => ({
      setHeader: (_header: string, token: string) => api.rpc(name, args, token),
    }),
  },
}));

const product = {
  id: "tea",
  name: "Tea",
  sku: "TEA",
  price: 100,
  stock: 7,
  sale_price: null,
  barcode: null,
  description: null,
  shop_category_id: null,
};
const originalScope = JSON.stringify(["owner", "shop-a"]);
const mixedRows = "name,price,stock,sku\nTea,200,8,TEA\nRice,300,4,RICE";
const ambiguous = { data: null, error: { message: "Connection lost" } };
const confirmed = { data: "26100000-0000-4000-8000-000000000001", error: null };
const savedRows = () => api.stored.get(originalScope) ?? [];
const retryLabel = "Check and retry stock updates";

function open(shopId = "shop-a") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = () => (
    <QueryClientProvider client={client}>
      <CsvImport shopId={shopId} onDone={vi.fn()} />
    </QueryClientProvider>
  );
  const ui = render(view());
  return {
    ...ui,
    close: () => {
      ui.unmount();
      client.clear();
    },
  };
}

async function importRows(csv: string, selectChanges = false) {
  const ui = open();
  await waitFor(() => expect(ui.container.querySelector('input[type="file"]')).toBeTruthy());
  fireEvent.change(ui.container.querySelector('input[type="file"]')!, {
    target: { files: [{ name: "fixture.csv", text: async () => csv }] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
  if (selectChanges) {
    fireEvent.click(await screen.findByRole("checkbox", { name: /^price\b/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^stock\b/ }));
  }
  const save = screen.getByRole("button", { name: "Save" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  return ui;
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  api.account = { user: { id: "owner" }, access_token: "fixture-token" };
  api.failRead = false;
  api.failWrite = false;
  api.stored.clear();
  api.getSession.mockImplementation(async () => ({ data: { session: api.account } }));
  api.update.mockResolvedValue({ data: { id: "tea" }, error: null });
  api.insert.mockResolvedValue({ error: null });
  api.history.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("persists mixed-row intent before metadata, then recovers just the original stock command after reopening", async () => {
  api.update.mockImplementationOnce(async () => {
    expect(savedRows()[0]).toMatchObject({ previous: 7, count: 8, phase: "metadata" });
    return { data: { id: "tea" }, error: null };
  });
  api.rpc
    .mockImplementationOnce(async () => {
      expect(savedRows()[0]).toMatchObject({
        previous: 7,
        count: 8,
        phase: "ready",
        detailsSaved: true,
      });
      return ambiguous;
    })
    .mockResolvedValueOnce(confirmed);
  const first = await importRows(mixedRows, true);
  expect(await screen.findByText("Product details saved.")).toBeVisible();
  expect(api.history).toHaveBeenCalledWith(
    expect.objectContaining({ added: 1, updated: 0, failed: 1 }),
  );
  const command = api.rpc.mock.calls[0]?.[1];
  expect(command).toMatchObject({
    p_shop_id: "shop-a",
    p_product_id: "tea",
    p_expected_count: 7,
    p_new_count: 8,
    p_idempotency_key: savedRows()[0]?.key,
  });
  first.close();

  const otherShop = open("shop-b");
  await waitFor(() => expect(otherShop.container.querySelector('input[type="file"]')).toBeTruthy());
  expect(screen.queryByRole("button", { name: retryLabel })).toBeNull();
  otherShop.close();
  api.account = { user: { id: "another-owner" }, access_token: "unrelated-token" };
  const otherUser = open();
  await waitFor(() => expect(otherUser.container.querySelector('input[type="file"]')).toBeTruthy());
  expect(screen.queryByRole("button", { name: retryLabel })).toBeNull();
  otherUser.close();

  api.account = { user: { id: "owner" }, access_token: "renewed-token" };
  open();
  fireEvent.click(await screen.findByRole("button", { name: retryLabel }));
  expect(await screen.findByText("Confirmed 1 outstanding stock updates.")).toBeVisible();
  expect(api.rpc).toHaveBeenLastCalledWith("adjust_import_stock", command, "Bearer renewed-token");
  expect(api.rpc).toHaveBeenCalledTimes(2);
  expect(api.update).toHaveBeenCalledTimes(1);
  expect(api.insert).toHaveBeenCalledTimes(1);
  expect(api.history).toHaveBeenCalledTimes(1);
  expect(savedRows()).toEqual([]);
});

it("retains a stock conflict for review and never submits it again on reopen", async () => {
  api.rpc.mockResolvedValueOnce(ambiguous).mockResolvedValueOnce({
    data: null,
    error: { code: "P0001", message: "STOCK_CONFLICT" },
  });
  const first = await importRows(mixedRows, true);
  fireEvent.click(await screen.findByRole("button", { name: retryLabel }));
  expect(await screen.findByText(/Stock changed since preview/)).toBeVisible();
  first.close();
  open();
  expect(await screen.findByText(/Stock changed since preview/)).toBeVisible();
  expect(screen.queryByRole("button", { name: retryLabel })).toBeNull();
  expect(api.rpc).toHaveBeenCalledTimes(2);
  expect(api.update).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Dismiss after review" }));
  await waitFor(() => expect(savedRows()).toEqual([]));
});

it("keeps unconfirmed metadata in review and never sends stock or repeats the original writes", async () => {
  api.update.mockRejectedValueOnce(new Error("Interrupted metadata reply"));
  const first = await importRows(mixedRows, true);
  expect(await screen.findByText(/Product details could not be confirmed/)).toBeVisible();
  first.close();
  open();
  expect(await screen.findByText(/Product details could not be confirmed/)).toBeVisible();
  expect(screen.queryByRole("button", { name: retryLabel })).toBeNull();
  expect(api.rpc).not.toHaveBeenCalled();
  expect(api.update).toHaveBeenCalledTimes(1);
  expect(api.history).toHaveBeenCalledTimes(1);
  expect(api.insert).toHaveBeenCalledTimes(1);
});

it("keeps the same intent when the RPC is unavailable or a success body is malformed", async () => {
  api.rpc
    .mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Missing function" } })
    .mockResolvedValueOnce({ data: "unknown", error: null })
    .mockResolvedValueOnce(confirmed);
  await importRows(mixedRows, true);
  const command = () => api.rpc.mock.calls[0]?.[1];
  fireEvent.click(await screen.findByRole("button", { name: retryLabel }));
  await waitFor(() => expect(screen.getByRole("button", { name: retryLabel })).toBeEnabled());
  expect(api.rpc).toHaveBeenCalledTimes(2);
  expect(savedRows()[0]?.key).toBe(command()?.p_idempotency_key);
  fireEvent.click(screen.getByRole("button", { name: retryLabel }));
  expect(await screen.findByText("New 1 · Updated 1 · Failed 0 · Skipped 0")).toBeVisible();
  expect(
    api.rpc.mock.calls.every(
      ([name, args]) =>
        name === "adjust_import_stock" && JSON.stringify(args) === JSON.stringify(command()),
    ),
  ).toBe(true);
});

it("does not dispatch under a different live session or discard the original intent", async () => {
  api.rpc.mockResolvedValue(ambiguous);
  const first = await importRows(mixedRows, true);
  const retry = await screen.findByRole("button", { name: retryLabel });
  api.getSession.mockResolvedValue({
    data: { session: { user: { id: "other" }, access_token: "other" } },
  });
  fireEvent.click(retry);
  await waitFor(() => expect(screen.getByRole("button", { name: retryLabel })).toBeEnabled());
  expect(savedRows()).toHaveLength(1);
  expect(api.rpc).toHaveBeenCalledTimes(1);
  first.close();
});

it("does not submit stock or its metadata when reservation fails", async () => {
  api.failWrite = true;
  await importRows(mixedRows, true);
  expect(await screen.findByText(/Stock recovery could not be saved/)).toBeVisible();
  expect(api.rpc).not.toHaveBeenCalled();
  expect(api.update).not.toHaveBeenCalled();
});

it("shows unreadable recovery storage and blocks new stock submission", async () => {
  api.failRead = true;
  await importRows(mixedRows, true);
  expect(
    await screen.findByText(/Browser storage for stock recovery is unavailable/),
  ).toBeVisible();
  expect(api.rpc).not.toHaveBeenCalled();
  expect(api.update).not.toHaveBeenCalled();
});

it("does not reinsert rows individually when a bulk insert has an unknown outcome", async () => {
  api.insert.mockResolvedValue(ambiguous);
  await importRows("name,price,stock,sku\nRice,300,4,RICE");
  expect(await screen.findByText(/Save was not confirmed/)).toBeVisible();
  expect(api.insert).toHaveBeenCalledTimes(1);
});
