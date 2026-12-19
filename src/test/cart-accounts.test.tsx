import { it, expect, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppProvider, useApp } from "@/lib/app-state";
const auth = vi.hoisted(() => ({ change: vi.fn() }));
vi.mock("@/lib/roles", () => ({
  rolesQuery: () => ({ queryKey: ["roles"], queryFn: async () => [] }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: (cb: typeof auth.change) => {
        auth.change = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));
it("takes a guest cart into sign-in once and keeps account and shop lines separate across sign-outs", async () => {
  const client = new QueryClient();
  const item = {
    name: "Rice",
    productId: "one",
    shopId: "shop-a",
    stock: 10,
    unitPrice: 100,
    quantity: 1,
    image: null,
  };
  localStorage.setItem("bm.cart", JSON.stringify([item]));
  const { result, unmount } = renderHook(() => useApp(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <AppProvider>{children}</AppProvider>
      </QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.authReady).toBe(true));
  const sign = (id?: string) =>
    act(() => {
      auth.change(id ? "SIGNED_IN" : "SIGNED_OUT", id ? { user: { id } } : null);
    });
  sign("a");
  sign("a");
  expect(result.current.cart).toEqual([item]);
  expect(localStorage.getItem("bm.cart")).toBeNull();
  sign();
  expect(result.current.cart).toEqual([]);
  sign("b");
  expect(result.current.cart).toEqual([]);
  act(() => {
    result.current.addToCart({ ...item, shopId: "shop-b", productId: "two" });
  });
  sign("a");
  expect(result.current.cart).toEqual([item]);
  sign("b");
  expect(result.current.cart.map((l) => l.shopId)).toEqual(["shop-b"]);
  unmount();
  client.clear();
  localStorage.clear();
});
