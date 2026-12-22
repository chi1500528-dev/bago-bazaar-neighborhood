import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, cleanup } from "@testing-library/react";
import { type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "@/lib/app-state";
import type { OrderIntent } from "@/lib/domain/checkout";

vi.mock("@/lib/roles", () => ({ rolesQuery: () => ({ queryKey: ["roles"], enabled: false }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "test" } } } }),
      onAuthStateChange: (cb: (event: string, s: unknown) => void) => {
        cb("INITIAL_SESSION", { user: { id: "test" } });
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  },
}));

const a = {
  shopId: "A",
  productId: "a",
  name: "A1",
  quantity: 1,
  stock: 10,
  image: null,
  unitPrice: 100,
};
const b = { ...a, shopId: "B", productId: "b", name: "B1", quantity: 2 };
function openCart() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AppProvider>{children}</AppProvider>
    </QueryClientProvider>
  );
  return renderHook(useApp, { wrapper });
}
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

function start() {
  const view = openCart();
  act(() => {
    view.result.current.addToCart(a);
    view.result.current.addToCart(b);
  });
  const line = view.result.current.cart[1]!;
  const order: OrderIntent = {
    accountId: "test",
    shopName: "B",
    saveAddress: false,
    defaultAddress: false,
    cartSnapshot: [{ productId: "b", lineId: line.lineId, removed: 0 }],
    payload: {
      p_shop_id: "B",
      p_items: [{ product_id: "b", quantity: 2, expected_unit_price: 100 }],
      p_method: "pickup",
      p_recipient_name: "Test",
      p_phone: "09000000",
      p_address: "",
      p_township_id: null,
      p_note: "",
      p_idempotency_key: "fixture-123",
    },
  };
  return { view, order };
}
it("buys B first and restores A alone from persisted storage", () => {
  const { view, order } = start();
  act(() => {
    expect(view.result.current.confirmPurchase(order)).toBe(true);
  });
  view.unmount();
  expect(openCart().result.current.cart).toMatchObject([a]);
});
it("preserves new B quantities and products across reload and duplicate confirmation", () => {
  const { view, order } = start();
  const extra = { ...b, productId: "extra" };
  act(() => {
    view.result.current.addToCart(b);
    view.result.current.addToCart(extra);
  });
  view.unmount();
  const restored = openCart();
  act(() => {
    restored.result.current.confirmPurchase(order);
    restored.result.current.confirmPurchase(order);
  });
  restored.unmount();
  expect(openCart().result.current.cart).toMatchObject([a, b, extra]);
});
it("does not deduct a removed and re-added line or later increments", () => {
  const { view, order } = start();
  act(() => {
    view.result.current.setQty("b", 1);
    view.result.current.setQty("b", 4);
    view.result.current.confirmPurchase(order);
  });
  expect(view.result.current.cart).toMatchObject([a, { ...b, quantity: 3 }]);
  act(() => {
    view.result.current.removeLine("b");
    view.result.current.addToCart(b);
    view.result.current.confirmPurchase(order);
  });
  expect(view.result.current.cart).toMatchObject([a, b]);
});

it("keeps a TV at its merchandise price in a multi-shop cart", async () => {
  const { cartTotals } = await import("@/lib/domain/rules");
  const { result } = openCart();
  act(() => {
    result.current.addToCart({ ...a, name: "TV", unitPrice: 500000 });
    result.current.addToCart(b);
  });
  expect(cartTotals(result.current.cart.filter((line) => line.shopId === "A"))).toEqual({
    subtotal: 500000,
    total: 500000,
  });
});

it("refuses a recovery from a different account", () => {
  const { view, order } = start();
  expect(view.result.current.confirmPurchase({ ...order, accountId: "someone-else" })).toBe(false);
  expect(view.result.current.cart).toMatchObject([a, b]);
});

it("clears only the cart in use and leaves another account's cart alone", () => {
  const other = { ...a, productId: "other", name: "Other account" };
  localStorage.setItem("bm.cart.other-account", JSON.stringify([other]));
  const view = openCart();
  act(() => {
    view.result.current.addToCart(a);
    view.result.current.addToCart(b);
  });
  expect(view.result.current.cart).toHaveLength(2);
  act(() => view.result.current.clearCart());
  expect(view.result.current.cart).toEqual([]);
  expect(openCart().result.current.cart).toEqual([]);
  expect(JSON.parse(localStorage.getItem("bm.cart.other-account")!)).toMatchObject([other]);
});
