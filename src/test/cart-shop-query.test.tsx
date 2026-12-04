import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { expect, it, vi } from "vitest";

const { maybeSingle } = vi.hoisted(() => ({ maybeSingle: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) },
}));

import { useCartShop } from "@/lib/queries";

it("surfaces a failed shop request and allows it to be retried", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const shop = { id: "shop-a", name: "Shop A" };
  maybeSingle
    .mockResolvedValueOnce({ data: null, error: { message: "Shop request failed" } })
    .mockResolvedValueOnce({ data: shop, error: null });
  const { result } = renderHook(() => useCartShop(shop.id), { wrapper });
  await waitFor(() => expect(result.current.isPending).toBe(false));
  expect(result.current.isError).toBe(true);
  await result.current.refetch();
  await waitFor(() => expect(result.current.data).toEqual(shop));
});
