import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { HeartButton, useWishlistIds } from "@/lib/wishlist";
const m = vi.hoisted(() => ({ insert: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({ session: { user: { id: "a" } }, t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: m.error, success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: m.insert }) },
}));
it("updates Saved and the badge immediately and rolls back only the failed item", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["wishlist-ids", "a"], new Set(["old"]));
  let fail!: () => void;
  m.insert.mockImplementationOnce(
    () =>
      new Promise((r) => {
        fail = () => r({ error: new Error("private") });
      }),
  );
  function Count() {
    return <output>{useWishlistIds().data?.size}</output>;
  }
  render(
    <QueryClientProvider client={client}>
      <HeartButton productId="new" />
      <Count />
    </QueryClientProvider>,
  );
  const button = screen.getByRole("button");
  fireEvent.click(button);
  await screen.findByText("2");
  expect(button).toHaveAttribute("aria-pressed", "true");
  fail();
  await screen.findByText("1");
  await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "false"));
  expect(m.error).toHaveBeenCalledWith("err.generic");
  client.clear();
});
