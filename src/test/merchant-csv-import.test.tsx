import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CsvImport } from "@/components/site/product-import";
import { translate } from "@/lib/i18n/dict";

const api = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  history: vi.fn(),
  ledger: vi.fn(),
  current: vi.fn(),
  rpc: vi.fn(),
  account: { user: { id: "owner" }, access_token: "fixture-token" },
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: api.account,
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
  }),
}));
vi.mock("@/lib/queries", () => ({
  shopCategoriesQuery: () => ({ queryKey: ["fixture-categories"], queryFn: async () => [] }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      let columns: string;
      const chain = {
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return chain;
        },
        select: (value: string) => {
          columns = value;
          return chain;
        },
        order: () => chain,
        range: async () => ({ data: [product], error: null }),
        maybeSingle: () =>
          table === "products" && columns === "id"
            ? api.update(filters)
            : {
                setHeader: (_name: string, token: string) =>
                  (table === "stock_adjustments" ? api.ledger : api.current)(filters, token),
              },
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

async function importRows(csv: string, selectChanges = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onDone = vi.fn();
  const view = () => (
    <QueryClientProvider client={client}>
      <CsvImport shopId="shop-a" onDone={onDone} />
    </QueryClientProvider>
  );
  const { container, rerender } = render(view());
  fireEvent.change(container.querySelector('input[type="file"]')!, {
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
  return () => rerender(view());
}

const mixedRows = "name,price,stock,sku\nTea,200,8,TEA\nRice,300,4,RICE";
const ambiguous = { data: null, error: { message: "Connection lost" } };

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
  api.ledger.mockResolvedValue({ data: null, error: null });
  api.current.mockResolvedValue({ data: { stock: 7 }, error: null });
  api.update.mockResolvedValue({ data: { id: "tea" }, error: null });
  api.insert.mockResolvedValue({ error: null });
  api.history.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("reports partial success and retries only the outstanding stock command with its original key", async () => {
  api.rpc
    .mockResolvedValueOnce(ambiguous)
    .mockResolvedValueOnce({ data: "adjustment", error: null });
  const refresh = await importRows(mixedRows, true);
  expect(await screen.findByText("Product details saved.")).toBeVisible();
  expect(screen.getByText("New 1 · Updated 0 · Failed 0 · Skipped 0")).toBeVisible();
  expect(api.history).toHaveBeenCalledWith(
    expect.objectContaining({ added: 1, updated: 0, failed: 1 }),
  );

  api.account = { user: { id: "another-owner" }, access_token: "unrelated-token" };
  refresh();
  const retry = screen.getByRole("button", { name: "Check and retry stock updates" });
  expect(retry).toBeDisabled();
  api.account = { user: { id: "owner" }, access_token: "renewed-token" };
  refresh();
  fireEvent.click(retry);
  expect(await screen.findByText("New 1 · Updated 1 · Failed 0 · Skipped 0")).toBeVisible();
  expect(api.update.mock.calls).toEqual([
    [{ changes: { price: 200 }, shop_id: "shop-a", id: "tea" }],
  ]);
  expect(api.insert).toHaveBeenCalledTimes(1);
  expect(api.rpc).toHaveBeenCalledTimes(2);
  const command = api.rpc.mock.calls[0]?.[1];
  expect(command).toMatchObject({ p_product_id: "tea", p_new_count: 8, p_reason: "import" });
  expect(api.rpc).toHaveBeenLastCalledWith("adjust_stock", command, "Bearer renewed-token");
  expect(api.ledger).toHaveBeenLastCalledWith(
    { shop_id: "shop-a", product_id: "tea", idempotency_key: command.p_idempotency_key },
    "Bearer renewed-token",
  );
});

it("recognizes an adjustment logged before the connection was lost without changing stock again", async () => {
  api.rpc.mockResolvedValue(ambiguous);
  api.ledger
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: { id: "adjustment" }, error: null });
  await importRows(mixedRows, true);
  fireEvent.click(await screen.findByRole("button", { name: "Check and retry stock updates" }));
  expect(await screen.findByText("New 1 · Updated 1 · Failed 0 · Skipped 0")).toBeVisible();
  expect(api.rpc).toHaveBeenCalledTimes(1);
  expect(api.current).toHaveBeenCalledTimes(1);
});

it("leaves a later inventory count intact when the original adjustment was never logged", async () => {
  api.rpc.mockResolvedValue(ambiguous);
  api.current
    .mockResolvedValueOnce({ data: { stock: 7 }, error: null })
    .mockResolvedValueOnce({ data: { stock: 6 }, error: null });
  await importRows(mixedRows, true);
  fireEvent.click(await screen.findByRole("button", { name: "Check and retry stock updates" }));
  expect(await screen.findByText(/Stock changed since preview/)).toBeVisible();
  expect(api.rpc).toHaveBeenCalledTimes(1);
  expect(api.update).toHaveBeenCalledTimes(1);
});

it("does not reinsert rows individually when a bulk insert has an unknown outcome", async () => {
  api.insert.mockResolvedValue(ambiguous);
  await importRows("name,price,stock,sku\nRice,300,4,RICE");
  expect(await screen.findByText(/Save was not confirmed/)).toBeVisible();
  expect(api.insert).toHaveBeenCalledTimes(1);
});
