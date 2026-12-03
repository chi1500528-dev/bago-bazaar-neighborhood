import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const catalog = vi.hoisted(() => ({ range: vi.fn(), filters: vi.fn() }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    township: null,
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
    pick: (_my: string, en: string) => en,
  }),
}));
vi.mock("@/lib/queries", () => ({
  PRODUCT_FIELDS: "id",
  townshipsQuery: { queryKey: ["townships"], queryFn: async () => [] },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const builder = {
        select: () => builder,
        eq: (field: string, value: unknown) => {
          catalog.filters(field, value);
          return builder;
        },
        order: () => builder,
        range: catalog.range,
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
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: translate("en", "common.more") })).toBeNull(),
  );
  qc.clear();
});
