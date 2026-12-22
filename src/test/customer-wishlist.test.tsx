import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { translate } from "@/lib/i18n/dict";
const mock = vi.hoisted(() => ({ clear: vi.fn(), scoped: vi.fn() }));
vi.mock("@/lib/customer-shopping", () => ({ clearOwnWishlist: mock.clear }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    t: (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
      translate("en", key, vars),
    session: { user: { id: "customer-a" } },
  }),
}));
vi.mock("@/components/site/account-layout", () => ({
  AccountLayout: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/site/cards", () => ({
  useAddToCart: () => ({ add: vi.fn(), dialog: null }),
  ProductCard: () => null,
}));
vi.mock("@/lib/queries", () => ({ PRODUCT_FIELDS: "id" }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const builder = {
        select: () => builder,
        eq: (key: string, id: string) => {
          mock.scoped(key, id);
          return builder;
        },
        order: async () => ({ data: [{ products: { id: "product-a" } }], error: null }),
      };
      return builder;
    },
  },
}));
import { Route } from "@/routes/wishlist";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("requires confirmation, keeps cancellation safe, and refreshes both saved-heart and wishlist caches after success", async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const Component = Route.options.component;
  if (!Component) throw new Error("Missing wishlist");
  mock.clear.mockResolvedValue(undefined);
  vi.spyOn(Route, "useSearch").mockReturnValue({});
  render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
  // One heading row: the title with the count beside it, no separate count line.
  expect(await screen.findByText("(1)")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Saved products(1)");
  expect(screen.queryByText("1 saved products")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
  expect(mock.clear).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(mock.clear).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
  fireEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", { name: "Clear all" }),
  );
  await waitFor(() => expect(mock.clear).toHaveBeenCalledWith("customer-a"));
  expect(mock.scoped).toHaveBeenCalledWith("user_id", "customer-a");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["wishlist"] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["wishlist-ids"] });
  qc.clear();
});
