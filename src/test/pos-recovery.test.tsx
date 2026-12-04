import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const fixture = vi.hoisted(() => ({
  checkout: vi.fn(),
  from: vi.fn(),
  userId: "cashier-a",
  activeUserId: null as string | null,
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
      getSession: async () => {
        const id = fixture.activeUserId ?? fixture.userId;
        return { data: { session: { user: { id }, access_token: `token-${id}` } } };
      },
    },
  },
}));
vi.mock("@/lib/pos", () => ({
  pos: { day: async () => ({ data: null, error: null }), checkout: fixture.checkout },
  notInstalled: () => false,
}));
vi.mock("@/components/site/bits", () => ({ MediaImg: () => null, EmptyState: () => null }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  useBlocker: () => ({ status: "idle" }),
}));

import { PosSell } from "@/components/site/pos";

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

const completed = {
  data: { sale_id: "sale-42", sale_number: 42, total: 7500, change_due: 2500, replayed: true },
  error: null,
};

const clients: QueryClient[] = [];

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  window.localStorage.clear();
  fixture.userId = "cashier-a";
  fixture.activeUserId = null;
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

function setupPreflight() {
  const fresh = vi.fn().mockResolvedValue({ data: [product], error: null });
  fixture.from.mockReturnValue({
    select: () => ({
      in: fresh,
      eq: () => ({ order: vi.fn().mockResolvedValue({ data: [product], error: null }) }),
    }),
  });
  return fresh;
}

function submitSale() {
  fireEvent.click(screen.getByRole("button", { name: `Add ${product.name}` }));
  fireEvent.change(screen.getByLabelText(translate("en", "pos.received")), {
    target: { value: "10000" },
  });
  fireEvent.click(screen.getAllByRole("button", { name: translate("en", "pos.finish") })[0]!);
}

describe("POS recovery with isolated checkout fixtures", () => {
  it("keeps the same sale and key after an ambiguous gateway response", async () => {
    const preflight = setupPreflight();
    fixture.checkout
      .mockResolvedValueOnce({ data: null, error: { message: "Bad Gateway" }, status: 502 })
      .mockResolvedValueOnce(completed);
    mount();
    submitSale();

    const retry = await screen.findByRole("button", { name: translate("en", "pos.retry") });
    expect(screen.getByLabelText(translate("en", "pos.received"))).toBeDisabled();
    fireEvent.click(retry);
    expect(await screen.findByText(translate("en", "pos.done", { n: 42 }))).toBeInTheDocument();
    expect(fixture.checkout).toHaveBeenCalledTimes(2);
    expect(fixture.checkout.mock.calls[1]).toEqual(fixture.checkout.mock.calls[0]);
    expect(fixture.checkout.mock.calls[0]?.[0]).toMatchObject({
      cash: 10000,
      expectedTotal: 7500,
      items: [{ product_id: product.id, quantity: 1 }],
      payment: "cash",
      shopId: "shop-a",
    });
    expect(fixture.checkout.mock.calls[0]?.[1]).toBe("token-cashier-a");
    expect(preflight).toHaveBeenCalledTimes(1);
  });

  it("recovers a sale interrupted by reload without exposing it to another shop or user", async () => {
    setupPreflight();
    fixture.checkout.mockImplementationOnce(() => new Promise(() => {}));
    fixture.checkout.mockResolvedValueOnce(completed);
    const initial = mount();
    submitSale();
    await waitFor(() => expect(fixture.checkout).toHaveBeenCalledTimes(1));
    initial.unmount();

    const otherShop = mount("shop-b");
    expect(screen.queryByRole("button", { name: translate("en", "pos.retry") })).toBeNull();
    otherShop.unmount();
    fixture.userId = "cashier-b";
    const otherUser = mount();
    expect(screen.queryByRole("button", { name: translate("en", "pos.retry") })).toBeNull();
    otherUser.unmount();

    fixture.userId = "cashier-a";
    const restored = mount();
    expect(screen.getByLabelText(translate("en", "pos.received"))).toHaveValue("10000");
    fireEvent.click(screen.getByRole("button", { name: translate("en", "pos.retry") }));
    expect(await screen.findByText(translate("en", "pos.done", { n: 42 }))).toBeInTheDocument();
    expect(fixture.checkout.mock.calls[1]).toEqual(fixture.checkout.mock.calls[0]);
    restored.unmount();
    mount();
    expect(screen.queryByRole("button", { name: translate("en", "pos.retry") })).toBeNull();
  });

  it("leaves an interrupted sale frozen if a session change or forbidden retry blocks reconciliation", async () => {
    setupPreflight();
    fixture.checkout
      .mockResolvedValueOnce({ data: null, error: { message: "Bad Gateway" }, status: 502 })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "P0001", message: "FORBIDDEN" },
        status: 400,
      })
      .mockResolvedValueOnce(completed);
    const previous = mount();
    submitSale();
    await screen.findByRole("button", { name: translate("en", "pos.retry") });
    previous.unmount();

    mount();
    fixture.activeUserId = "cashier-b";
    fireEvent.click(screen.getByRole("button", { name: translate("en", "pos.retry") }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: translate("en", "pos.retry") })).toBeEnabled(),
    );
    expect(fixture.checkout).toHaveBeenCalledTimes(1);

    fixture.activeUserId = "cashier-a";
    fireEvent.click(screen.getByRole("button", { name: translate("en", "pos.retry") }));
    await waitFor(() => expect(fixture.checkout).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: translate("en", "pos.retry") })).toBeEnabled(),
    );
    expect(screen.getByLabelText(translate("en", "pos.received"))).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: translate("en", "pos.retry") }));
    expect(await screen.findByText(translate("en", "pos.done", { n: 42 }))).toBeInTheDocument();
    expect(fixture.checkout.mock.calls[1]).toEqual(fixture.checkout.mock.calls[0]);
    expect(fixture.checkout.mock.calls[2]).toEqual(fixture.checkout.mock.calls[0]);
  });

  it("preserves typing that began after an earlier scan was queued", async () => {
    let resolveScan: (result: { data: (typeof product)[]; error: null }) => void = () => {};
    const barcodeLookup = new Promise<{ data: (typeof product)[]; error: null }>((resolve) => {
      resolveScan = resolve;
    });
    fixture.from.mockReturnValue({
      select: () => ({
        eq: () => ({ eq: () => ({ order: () => ({ limit: () => barcodeLookup }) }) }),
      }),
    });
    mount();
    const input = screen.getByPlaceholderText(translate("en", "pos.search"));
    fireEvent.change(input, { target: { value: "00123" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "00456" } });
    await act(async () => resolveScan({ data: [product], error: null }));

    expect(input).toHaveValue("00456");
    expect(screen.getByText(/1 items/)).toBeInTheDocument();
    expect(fixture.checkout).not.toHaveBeenCalled();
  });
});
