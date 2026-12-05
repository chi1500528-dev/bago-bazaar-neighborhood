import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { Route } from "@/routes/receipt.$id";

const fixture = vi.hoisted(() => ({
  sale: vi.fn(),
  items: vi.fn(),
  shop: vi.fn(),
  user: "owner-a",
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => ({ id: "sale-1" }),
  }),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: fixture.user }, access_token: "fixture-token" },
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
  }),
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/site/bits", () => ({
  EmptyState: ({ text, action }: { text: string; action?: ReactNode }) => (
    <div>
      <p>{text}</p>
      {action}
    </div>
  ),
  MediaImg: () => null,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(),
    from: (table: string) => {
      const lookup = table === "shops" ? fixture.shop : fixture.sale;
      return {
        select: (_columns: string, options?: { count: string }) => ({
          eq: (_field: string, id: string) => ({
            maybeSingle: () => ({
              setHeader: (_header: string, authorization: string) => lookup(id, authorization),
            }),
            order: () => ({
              setHeader: (_header: string, authorization: string) =>
                fixture.items(id, options, authorization),
            }),
          }),
        }),
      };
    },
  },
}));

const sale = {
  shop_id: "shop-a",
  sale_number: 17,
  created_at: "2026-12-03T02:30:00Z",
  status: "voided",
  payment_method: "cash",
  total: 3000,
  subtotal: 3000,
  cash_received: 5000,
  change_due: 2000,
};
const lines = [
  { id: "line", name: "Fixture tea", quantity: 2, unit_price: 1500, line_total: 3000 },
];

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const Page = Route.options.component!;
  const view = () => (
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>
  );
  const { rerender } = render(view());
  return () => rerender(view());
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  fixture.sale.mockReset();
  fixture.items.mockReset();
  fixture.shop.mockReset();
  fixture.user = "owner-a";
});

it("withholds Print for an incomplete receipt, then renders the complete voided receipt on retry", async () => {
  fixture.sale.mockResolvedValue({ data: sale, error: null });
  fixture.items.mockResolvedValueOnce({ data: lines, count: 2, error: null });
  fixture.items.mockResolvedValueOnce({ data: lines, count: 1, error: null });
  fixture.shop.mockResolvedValue({
    data: { name: "Fixture shop", receipt_settings: { lang: "my", paper_width: 58 } },
    error: null,
  });
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  show();
  const retry = await screen.findByRole("button", { name: translate("en", "common.retry") });
  expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  fireEvent.click(retry);
  const item = await screen.findByText("Fixture tea");
  const paper = item.closest(".receipt");
  expect(paper).toHaveStyle({ width: "58mm" });
  expect(paper).toHaveTextContent(translate("my", "pos.voided"));
  fireEvent.click(screen.getByRole("button", { name: "80mm" }));
  expect(paper).toHaveStyle({ width: "80mm" });
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledTimes(1);
  expect(fixture.items).toHaveBeenCalledWith("sale-1", { count: "exact" }, "Bearer fixture-token");
});

it("does not display the previously cached receipt after changing accounts", async () => {
  fixture.sale.mockResolvedValueOnce({ data: sale, error: null });
  fixture.sale.mockResolvedValueOnce({ data: null, error: null });
  fixture.items.mockResolvedValue({ data: lines, count: 1, error: null });
  fixture.shop.mockResolvedValue({
    data: { name: "Fixture shop", receipt_settings: { lang: "en", paper_width: 80 } },
    error: null,
  });
  const refresh = show();
  const item = await screen.findByText("Fixture tea");
  expect(item.closest(".receipt")).toHaveTextContent(translate("en", "pos.voided"));
  fixture.user = "owner-b";
  refresh();
  expect(screen.queryByText("Fixture tea")).toBeNull();
  await screen.findByText(translate("en", "err.generic"));
});
