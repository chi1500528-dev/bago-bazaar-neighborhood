import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { posDraftKey } from "@/lib/domain/pos-session";

const fixture = vi.hoisted(() => ({
  checkout: vi.fn(),
  from: vi.fn(),
  userId: "cashier-a",
}));

vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: fixture.userId } },
    lang: "en",
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: fixture.from,
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: fixture.userId }, access_token: "token" } },
      }),
    },
  },
}));
vi.mock("@/lib/pos", () => ({
  pos: {
    day: async () => ({
      data: { revenue: 0, count: 0, voided: 0, by_method: {}, sales: [] },
      error: null,
    }),
    checkout: fixture.checkout,
  },
  notInstalled: () => false,
}));
vi.mock("@/components/site/bits", () => ({ MediaImg: () => null, EmptyState: () => null }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  useBlocker: () => ({ status: "idle" }),
}));

import { PosSell, confirmLeavePos, posGuard } from "@/components/site/pos";

const en = (key: Parameters<typeof translate>[1]) => translate("en", key);
const product = {
  id: "test-product",
  name: "Test item",
  sku: "PRODUCT",
  barcode: "00123",
  price: 7500,
  sale_price: null,
  stock: 4,
  images: [],
};
const clients: QueryClient[] = [];

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  window.localStorage.clear();
  fixture.userId = "cashier-a";
  vi.resetAllMocks();
});

function mount(shopId = "shop-a") {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  clients.push(client);
  client.setQueryData(["pos-products", shopId], [product]);
  client.setQueryData(["pos-day", shopId], { data: null, error: null });
  return render(
    <QueryClientProvider client={client}>
      <PosSell shopId={shopId} />
    </QueryClientProvider>,
  );
}
const addTwo = () => {
  const add = screen.getByRole("button", { name: `Add ${product.name}` });
  fireEvent.click(add);
  fireEvent.click(add);
};

describe("Counter POS unpaid draft", () => {
  it("restores the same quantities for the same account and shop after leaving, without a sale", () => {
    const first = mount();
    addTwo();
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
    // Leaving for Orders or Messages needs no discard warning.
    const ask = vi.spyOn(window, "confirm");
    expect(posGuard.state).toBe("dirty");
    expect(confirmLeavePos(en)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    first.unmount();

    mount();
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
    expect(fixture.checkout).not.toHaveBeenCalled();
    expect(fixture.from).not.toHaveBeenCalled();
  });

  it("never shows one shop's or account's draft in another", () => {
    const a = mount("shop-a");
    addTwo();
    a.unmount();

    const b = mount("shop-b");
    expect(screen.queryByText(/\d+ items/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `Add ${product.name}` }));
    b.unmount();

    fixture.userId = "cashier-b";
    const other = mount("shop-a");
    expect(screen.queryByText(/\d+ items/)).toBeNull();
    other.unmount();

    fixture.userId = "cashier-a";
    mount("shop-a");
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
  });

  it("opening Sales history keeps the current sale", async () => {
    mount();
    addTwo();
    fireEvent.click(screen.getByRole("button", { name: /History/ }));
    const history = await screen.findByRole("dialog");
    expect(within(history).getByText(en("pos.history"))).toBeInTheDocument();
    fireEvent.keyDown(history, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
    expect(window.localStorage.getItem(posDraftKey("cashier-a", "shop-a"))).not.toBeNull();
  });

  it("discards only after staff confirm, then forgets the draft", () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const first = mount();
    addTwo();
    fireEvent.click(screen.getAllByRole("button", { name: en("pos.discard") })[0]!);
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: en("pos.discard") })[0]!);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/\d+ items/)).toBeNull();
    expect(window.localStorage.getItem(posDraftKey("cashier-a", "shop-a"))).toBeNull();
    first.unmount();
    mount();
    expect(screen.queryByText(/\d+ items/)).toBeNull();
  });

  it("rechecks stock before completing: a restored draft above today's stock is not submitted", async () => {
    const first = mount();
    addTwo();
    first.unmount();
    fixture.from.mockReturnValue({
      select: () => ({
        in: vi.fn().mockResolvedValue({ data: [{ ...product, stock: 1 }], error: null }),
      }),
    });
    mount();
    fireEvent.click(screen.getAllByRole("button", { name: en("pos.finish") })[0]!);
    expect(
      await screen.findByText(
        `${en("pos.no_stock")} · ${translate("en", "pos.stock_n", { n: 1 })}`,
      ),
    ).toBeInTheDocument();
    expect(fixture.checkout).not.toHaveBeenCalled();
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
  });
});
