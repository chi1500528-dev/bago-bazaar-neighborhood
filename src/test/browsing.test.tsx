import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const catalog = vi.hoisted(() => ({
  range: vi.fn(),
  filters: vi.fn(),
  order: vi.fn(),
  search: vi.fn(),
  lower: vi.fn(),
  upper: vi.fn(),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    township: "saved-township-preserve",
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
    pick: (_my: string, en: string) => en,
  }),
}));
vi.mock("@/lib/queries", () => ({
  PRODUCT_FIELDS: "id",
  categoriesQuery: { queryKey: ["categories"], queryFn: async () => [] },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let range: [number, number] = [0, 11];
      const builder = {
        select: () => builder,
        eq: (field: string, value: unknown) => {
          catalog.filters(field, value);
          return builder;
        },
        order: (field: string, options: unknown) => {
          catalog.order(field, options);
          return builder;
        },
        or: (value: string) => {
          catalog.search(value);
          return builder;
        },
        gte: (field: string, value: unknown) => {
          catalog.lower(field, value);
          return builder;
        },
        lte: (field: string, value: unknown) => {
          catalog.upper(field, value);
          return builder;
        },
        gt: () => builder,
        in: () => builder,
        range: (start: number, end: number) => {
          range = [start, end];
          return builder;
        },
        abortSignal: () => catalog.range(...range),
      };
      return builder;
    },
  },
}));
vi.mock("@/components/site/cards", () => ({
  useAddToCart: () => ({ add: vi.fn(), dialog: null }),
  ProductCard: ({ p }: { p: { name: string } }) => <span>{p.name}</span>,
}));
vi.mock("@/components/site/bits", () => ({
  EmptyState: () => null,
  ErrorBox: () => null,
  LoadingGrid: () => null,
}));

import { ProductBrowser } from "@/components/site/browser";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("preserves real Discover More pagination, appending the next range with public visibility filters", async () => {
  const first = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Existing ${i}` }));
  catalog.range.mockResolvedValueOnce({ data: first, error: null }).mockResolvedValueOnce({
    data: [{ id: "12", name: "Next catalog item" }],
    error: null,
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProductBrowser />
    </QueryClientProvider>,
  );
  await screen.findByText("Existing 0");
  fireEvent.click(screen.getByRole("button", { name: translate("en", "common.more") }));
  await screen.findByText("Next catalog item");
  expect(screen.getByText("Existing 0")).toBeVisible();
  expect(catalog.range).toHaveBeenNthCalledWith(1, 0, 11);
  expect(catalog.range).toHaveBeenNthCalledWith(2, 12, 23);
  expect(catalog.filters).toHaveBeenCalledWith("is_active", true);
  expect(catalog.filters).toHaveBeenCalledWith("shops.status", "approved");
  expect(catalog.filters).toHaveBeenCalledWith("shops.is_active", true);
  expect(catalog.filters).not.toHaveBeenCalledWith("shops.township_id", expect.anything());
  expect(catalog.order).toHaveBeenCalledWith("id", { ascending: true });
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: translate("en", "common.more") })).toBeNull(),
  );
  qc.clear();
});

it("browses shop products beyond 60 with scoped server pagination and no repeated IDs", async () => {
  catalog.range.mockImplementation(async (start: number, end: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(end + 1, 73) - start) }, (_, i) => ({
      id: String(start + i),
      name: `Shop item ${start + i}`,
    })),
    error: null,
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProductBrowser
        shopId="real-shop"
        shopCategories={[{ id: "real-category", name: "Real category" }]}
      />
    </QueryClientProvider>,
  );
  await screen.findByText("Shop item 0");
  for (let page = 1; page <= 6; page++) {
    fireEvent.click(screen.getByRole("button", { name: translate("en", "common.more") }));
    await screen.findByText(`Shop item ${page * 12}`);
  }
  expect(screen.getAllByText("Shop item 0")).toHaveLength(1);
  expect(catalog.range).toHaveBeenCalledWith(60, 71);
  expect(catalog.range).toHaveBeenCalledWith(72, 83);
  expect(catalog.filters).toHaveBeenCalledWith("shop_id", "real-shop");
  fireEvent.change(screen.getByRole("combobox", { name: translate("en", "filter.category") }), {
    target: { value: "real-category" },
  });
  await waitFor(() =>
    expect(catalog.filters).toHaveBeenCalledWith("shop_category_id", "real-category"),
  );
  fireEvent.change(screen.getByRole("combobox", { name: translate("en", "filter.sort") }), {
    target: { value: "price_asc" },
  });
  await waitFor(() => expect(catalog.order).toHaveBeenCalledWith("price", { ascending: true }));
  qc.clear();
});

it("mobile draft filters apply only on confirmation, with Clear All remaining cancellable", async () => {
  catalog.range.mockResolvedValue({ data: [], error: null });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProductBrowser />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(catalog.range).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: translate("en", "filter.title") }));
  const { within } = await import("@testing-library/react");
  let sheet = within(screen.getByRole("dialog"));
  fireEvent.change(sheet.getByRole("textbox", { name: translate("en", "filter.min") }), {
    target: { value: "500" },
  });
  expect(catalog.lower).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(catalog.lower).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: translate("en", "filter.title") }));
  sheet = within(screen.getByRole("dialog"));
  expect(sheet.getByRole("textbox", { name: translate("en", "filter.min") })).toHaveValue("");
  fireEvent.change(sheet.getByRole("textbox", { name: translate("en", "filter.min") }), {
    target: { value: "900" },
  });
  fireEvent.click(sheet.getByRole("button", { name: translate("en", "filter.apply") }));
  await waitFor(() => expect(catalog.lower).toHaveBeenCalledWith("price", 900));
  fireEvent.click(screen.getByRole("button", { name: /Filter products/ }));
  sheet = within(screen.getByRole("dialog"));
  fireEvent.click(sheet.getByRole("button", { name: translate("en", "filter.clear") }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("textbox", { name: translate("en", "filter.min") })).toHaveValue("900");
  qc.clear();
});
