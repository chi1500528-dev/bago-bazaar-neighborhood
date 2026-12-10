import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ userId: "customer-a", scoped: vi.fn() }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({ session: mock.userId ? { user: { id: mock.userId } } : null }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: async (column: string, id: string) => {
          mock.scoped(column, id);
          return { data: (id === "customer-a" ? ["p1", "p2"] : ["p3"]).map(product_id => ({ product_id })), error: null };
        },
      }),
    }),
  },
}));
import { useWishlistIds } from "@/lib/wishlist";

afterEach(() => { cleanup(); vi.clearAllMocks(); mock.userId = "customer-a"; });

it("counts only the current account's saved products and switches cache on account change", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result, rerender } = renderHook(() => useWishlistIds(), { wrapper });
  await waitFor(() => expect(result.current.data?.size).toBe(2));
  expect(mock.scoped).toHaveBeenCalledWith("user_id", "customer-a");
  mock.userId = "customer-b";
  rerender();
  await waitFor(() => expect(result.current.data?.size).toBe(1));
  expect(result.current.data?.has("p1")).toBe(false);
  expect(mock.scoped).toHaveBeenCalledWith("user_id", "customer-b");
  client.clear();
});

it("does not fetch saved items while signed out", () => {
  mock.userId = "";
  const client = new QueryClient();
  renderHook(() => useWishlistIds(), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  expect(mock.scoped).not.toHaveBeenCalled();
  client.clear();
});