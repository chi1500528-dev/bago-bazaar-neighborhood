import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { translate } from "@/lib/i18n/dict";

const mock = vi.hoisted(() => ({
  addresses: vi.fn(async (): Promise<unknown[]> => []),
  rpc: vi.fn(),
  clear: vi.fn(),
  navigate: vi.fn(),
  quote: vi.fn(),
  refetch: vi.fn(),
  shopFailed: false,
  tv: false,
  mixed: false,
  account: "customer-a",
  activeAccount: "customer-a",
  shopId: "shop-a",
  cartEmpty: false,
  saveAddress: vi.fn(),
  orderHeader: vi.fn(),
  addressHeader: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
  authSession: vi.fn(),
}));

function request(run: () => unknown, header = vi.fn()) {
  const builder = {
    setHeader: (name: string, value: string) => {
      header(name, value);
      return builder;
    },
    then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
      Promise.resolve().then(run).then(resolve, reject),
  };
  return builder;
}

vi.mock("sonner", () => ({
  toast: { error: mock.toastError, warning: mock.toastWarning, success: vi.fn() },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useNavigate: () => mock.navigate,
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/site/cards", () => ({ useTownshipName: () => () => "Bago" }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
    lang: "en",
    pick: (_my: string, en: string) => en,
    session: { user: { id: mock.account }, access_token: "token-" + mock.account },
    township: "bago",
    confirmPurchase: mock.clear,
    cart: mock.cartEmpty
      ? []
      : [
          ...(mock.mixed
            ? [
                {
                  productId: "another-item",
                  shopId: "shop-a",
                  name: "A only",
                  unitPrice: 6000,
                  quantity: 1,
                  stock: 8,
                },
              ]
            : []),
          {
            productId: "product-a",
            shopId: mock.shopId,
            name: mock.tv ? "TV" : "Existing item",
            unitPrice: mock.tv ? 500000 : 2500,
            quantity: mock.tv ? 1 : 2,
            stock: 10,
          },
        ],
  }),
}));
vi.mock("@/lib/queries", () => ({
  townshipsQuery: {
    queryKey: ["townships"],
    queryFn: async () => [{ id: "bago", name_en: "Bago", name_my: "Bago" }],
  },
  useCartShop: () => ({
    isError: mock.shopFailed,
    refetch: mock.refetch,
    data: mock.shopFailed
      ? undefined
      : {
          id: mock.shopId,
          name: "Existing shop",
          offers_delivery: true,
          offers_pickup: true,
          address: "Existing pickup address",
          township_id: "bago",
          phone: "0912345678",
          pickup_info: "Call on arrival",
        },
  }),
}));
vi.mock("@/lib/addresses", () => ({
  addressesQueryKey: () => ["addresses"],
  fetchAddresses: mock.addresses,
  addressesTable: () => ({
    insert: (payload: unknown) => request(() => mock.saveAddress(payload), mock.addressHeader),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, payload: unknown) =>
      request(() => mock.rpc(name, payload), mock.orderHeader),
    from: (table: string) => {
      if (table !== "products") {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        };
      }
      let lookup: unknown[] = [];
      const products = {
        ...request(() => mock.quote(...lookup)),
        select: () => products,
        eq: () => products,
        in: (...args: unknown[]) => {
          lookup = args;
          return products;
        },
      };
      return products;
    },
    auth: { getSession: mock.authSession },
  },
}));

import { Route } from "@/routes/checkout";
function mount() {
  const Component = Route.options.component;
  if (!Component) throw new Error("Missing checkout");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
  return { clear: () => qc.clear(), unmount: result.unmount };
}
function freshProduct(price = 2500, stock = 10) {
  return {
    data: [
      { id: "product-a", shop_id: mock.shopId, price, sale_price: null, stock, is_active: true },
    ],
    error: null,
  };
}
function fillPickup() {
  fireEvent.change(screen.getByLabelText("Recipient name"), { target: { value: "Customer" } });
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "0912345678" } });
  fireEvent.click(screen.getByRole("button", { name: /I'll pick it up/ }));
}
const receiptId = "0d56fe17-8181-4baa-8bb5-4a7b23567986";
const succeeded = { data: receiptId, error: null, status: 200 };
const gateway = { data: null, error: { message: "Bad Gateway" }, status: 502 };
beforeEach(() => {
  vi.spyOn(Route, "useSearch").mockReturnValue({});
  mock.quote.mockImplementation(async () => freshProduct());
  mock.rpc.mockResolvedValue(succeeded);
  mock.clear.mockReturnValue(true);
  mock.saveAddress.mockResolvedValue({ error: null });
  mock.authSession.mockImplementation(async () => ({
    data: {
      session: { user: { id: mock.activeAccount }, access_token: "token-" + mock.activeAccount },
    },
  }));
});
afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  mock.shopFailed = false;
  mock.tv = false;
  mock.mixed = false;
  mock.account = "customer-a";
  mock.activeAccount = "customer-a";
  mock.shopId = "shop-a";
  mock.cartEmpty = false;
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("focuses missing customer information without submitting an order", async () => {
  const qc = mount();
  await screen.findByLabelText("Recipient name");
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0] as HTMLElement);
  await waitFor(() => expect(screen.getByLabelText("Recipient name")).toHaveFocus());
  expect(mock.rpc).not.toHaveBeenCalled();
  qc.clear();
});
it("blocks duplicate checkout submissions and clears the cart only after mocked success", async () => {
  let complete: ((value: typeof succeeded) => void) | undefined;
  mock.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const qc = mount();
  fireEvent.change(await screen.findByLabelText("Recipient name"), {
    target: { value: "Customer" },
  });
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "0912345678" } });
  fireEvent.click(screen.getByRole("button", { name: /I'll pick it up/ }));
  const button = screen.getAllByRole("button", { name: "Place order" })[0];
  if (!button) throw new Error("Missing submit control");
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledTimes(1));
  expect(mock.orderHeader).toHaveBeenCalledWith("Authorization", "Bearer token-customer-a");
  expect(mock.clear).not.toHaveBeenCalled();
  complete?.(succeeded);
  await waitFor(() => expect(mock.clear).toHaveBeenCalledTimes(1));
  expect(mock.navigate).toHaveBeenCalledWith({ to: "/orders/$id", params: { id: receiptId } });
  qc.clear();
});
it("retains delivery fields when switching to pickup, where the address is not required; errors retain the cart", async () => {
  mock.rpc.mockResolvedValue({
    data: null,
    error: { code: "P0001", message: "OUT_OF_STOCK:product-a" },
    status: 400,
  });
  const qc = mount();
  const name = await screen.findByLabelText("Recipient name");
  fireEvent.change(name, { target: { value: "Customer" } });
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "0912345678" } });
  fireEvent.change(screen.getByLabelText("Delivery address"), {
    target: { value: "Saved draft" },
  });
  fireEvent.click(screen.getByRole("button", { name: /I'll pick it up/ }));
  expect(screen.queryByLabelText("Delivery address")).toBeNull();
  expect(screen.getByText("Call on arrival")).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0] as HTMLElement);
  await waitFor(() =>
    expect(mock.rpc).toHaveBeenCalledWith(
      "place_order",
      expect.objectContaining({
        p_method: "pickup",
        p_address: "",
        p_items: [{ product_id: "product-a", quantity: 2, expected_unit_price: 2500 }],
      }),
    ),
  );
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.navigate).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByRole("button", { name: /Shop delivery/ })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: /Shop delivery/ }));
  expect(screen.getByLabelText("Delivery address")).toHaveValue("Saved draft");
  qc.clear();
});

it("offers retry and a cart link when shop lookup fails", async () => {
  mock.shopFailed = true;
  const qc = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(mock.refetch).toHaveBeenCalledOnce();
  expect(
    screen
      .getAllByRole<HTMLAnchorElement>("link")
      .some((link) => link.getAttribute("href") === "/cart"),
  ).toBe(true);
  expect(screen.queryByRole("button", { name: "Place order" })).toBeNull();
  qc.clear();
});

it("shows revised prices and requires another confirmation if the price changes again", async () => {
  mock.quote
    .mockResolvedValueOnce(freshProduct(3100))
    .mockResolvedValueOnce(freshProduct(3400))
    .mockResolvedValueOnce(freshProduct(3400));
  const qc = mount();
  await screen.findByLabelText("Recipient name");
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  const label = "Confirm new prices and place order";
  const firstConfirm = await screen.findAllByRole("button", { name: label });
  expect(screen.getAllByText("6,200 MMK").length).toBeGreaterThan(0);
  expect(mock.rpc).not.toHaveBeenCalled();

  fireEvent.click(firstConfirm[0]!);
  await waitFor(() => expect(screen.getAllByText("6,800 MMK").length).toBeGreaterThan(0));
  expect(mock.rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: label })[0]!);
  await waitFor(() =>
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith(
      "place_order",
      expect.objectContaining({
        p_items: [{ product_id: "product-a", quantity: 2, expected_unit_price: 3400 }],
      }),
    ),
  );
  expect(mock.quote).toHaveBeenCalledTimes(3);
  await waitFor(() => expect(mock.clear).toHaveBeenCalledOnce());
  qc.clear();
});

async function leaveUncertainOrder(response: unknown = gateway) {
  mock.rpc.mockResolvedValueOnce(response);
  const initial = mount();
  await screen.findByLabelText("Recipient name");
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  await screen.findByRole("button", { name: "Check order or retry" });
  expect(mock.rpc).toHaveBeenCalledOnce();
  expect(mock.clear).not.toHaveBeenCalled();
  const original = mock.rpc.mock.calls[0];
  initial.unmount();
  initial.clear();
  return original;
}

it("recovers an uncertain order after remount with its original key and payload, even without a cart", async () => {
  const original = await leaveUncertainOrder();
  mock.cartEmpty = true;
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledTimes(2));
  expect(mock.rpc.mock.calls[1]).toEqual(original);
  expect(mock.quote).toHaveBeenCalledOnce();
  await waitFor(() => expect(mock.navigate).toHaveBeenCalled());
  expect(mock.clear).toHaveBeenCalledWith(expect.objectContaining({ payload: original?.[1] }));
  restored.clear();
});

it("retries the stored shop's order and keeps an unrelated shop's current cart", async () => {
  const original = await leaveUncertainOrder();
  mock.shopId = "shop-b";
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.navigate).toHaveBeenCalled());
  expect(mock.rpc.mock.calls[1]).toEqual(original);
  expect(mock.rpc.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ p_shop_id: "shop-a" }));
  expect(mock.clear).toHaveBeenCalledWith(expect.objectContaining({ payload: original?.[1] }));
  restored.clear();
});

it("keeps an unresolved order out of another signed-in account's checkout", async () => {
  const original = await leaveUncertainOrder();
  mock.account = "customer-b";
  mock.activeAccount = "customer-b";
  const other = mount();
  expect(await screen.findByLabelText("Recipient name")).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Check order or retry" })).toBeNull();
  expect(mock.rpc).toHaveBeenCalledOnce();
  other.unmount();
  other.clear();
  mock.account = "customer-a";
  mock.activeAccount = "customer-a";
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.navigate).toHaveBeenCalled());
  expect(mock.rpc.mock.calls[1]).toEqual(original);
  restored.clear();
});

it("preserves an uncertain request when retry authentication expires before order lookup", async () => {
  const original = await leaveUncertainOrder();
  mock.rpc.mockResolvedValueOnce({
    data: null,
    error: { code: "P0001", message: "AUTH_REQUIRED" },
    status: 400,
  });
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Check order or retry" })).toBeEnabled(),
  );
  expect(mock.clear).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.navigate).toHaveBeenCalled());
  expect(mock.rpc.mock.calls[1]).toEqual(original);
  expect(mock.rpc.mock.calls[2]).toEqual(original);
  restored.clear();
});

it("does not treat a malformed successful reply as order confirmation", async () => {
  const original = await leaveUncertainOrder({
    data: "unexpected result",
    error: null,
    status: 200,
  });
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.navigate).toHaveBeenCalled());
  expect(mock.rpc.mock.calls[1]).toEqual(original);
  restored.clear();
});

it("requests confirmation when the database detects a price change after preflight", async () => {
  mock.quote
    .mockResolvedValueOnce(freshProduct())
    .mockResolvedValueOnce(freshProduct(3300))
    .mockResolvedValueOnce(freshProduct(3300));
  mock.rpc.mockResolvedValueOnce({
    data: null,
    error: { code: "P0001", message: "PRICE_CHANGED" },
    status: 400,
  });
  const checkout = mount();
  await screen.findByLabelText("Recipient name");
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  const confirm = await screen.findAllByRole("button", {
    name: "Confirm new prices and place order",
  });
  expect(screen.getAllByText("6,600 MMK").length).toBeGreaterThan(0);
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.rpc).toHaveBeenCalledOnce();
  fireEvent.click(confirm[0]!);
  await waitFor(() => expect(mock.navigate).toHaveBeenCalled());
  const original = mock.rpc.mock.calls[0]?.[1];
  expect(mock.rpc.mock.calls[1]?.[1]).toEqual(
    expect.objectContaining({
      p_items: [{ product_id: "product-a", quantity: 2, expected_unit_price: 3300 }],
    }),
  );
  expect(mock.rpc.mock.calls[1]?.[1].p_idempotency_key).not.toEqual(original.p_idempotency_key);
  checkout.clear();
});

it("reports a failed address save independently of a confirmed delivery order", async () => {
  mock.saveAddress.mockResolvedValue({ error: { message: "Address save failed" } });
  const checkout = mount();
  fireEvent.change(await screen.findByLabelText("Recipient name"), {
    target: { value: "Customer" },
  });
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "0912345678" } });
  fireEvent.change(screen.getByLabelText("Delivery address"), {
    target: { value: "Fixture address" },
  });
  const save = screen.getByRole("checkbox", { name: /save.*address/i });
  fireEvent.click(save);
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  await waitFor(() =>
    expect(mock.navigate).toHaveBeenCalledWith({
      to: "/orders/$id",
      params: { id: receiptId },
    }),
  );
  expect(mock.clear).toHaveBeenCalledOnce();
  expect(mock.saveAddress).toHaveBeenCalledOnce();
  const messages = [...mock.toastError.mock.calls, ...mock.toastWarning.mock.calls].flat();
  expect(messages).toContain("Your order was placed, but the address could not be saved.");
  checkout.clear();
});

it("blocks an unsubmitted order when the verified account differs from the checkout account", async () => {
  mock.activeAccount = "customer-b";
  const checkout = mount();
  await screen.findByLabelText("Recipient name");
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  await waitFor(() => expect(mock.authSession).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(screen.getAllByRole("button", { name: "Place order" })[0]).toBeEnabled(),
  );
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.clear).not.toHaveBeenCalled();
  checkout.clear();
});

it("preserves the committed order key when removing the persisted cart fails", async () => {
  mock.clear.mockReturnValueOnce(false);
  const checkout = mount();
  await screen.findByLabelText("Recipient name");
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  await waitFor(() => expect(mock.navigate).toHaveBeenCalledOnce());
  expect(mock.rpc).toHaveBeenCalledOnce();
  checkout.unmount();
  checkout.clear();
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.navigate).toHaveBeenCalledTimes(2));
  expect(mock.rpc.mock.calls[1]).toEqual(mock.rpc.mock.calls[0]);
  expect(window.sessionStorage.length).toBe(0);
  restored.clear();
});

it("keeps a confirmed result recoverable if the account changes while the order is in flight", async () => {
  mock.rpc.mockImplementationOnce(async () => {
    mock.activeAccount = "customer-b";
    return succeeded;
  });
  const checkout = mount();
  await screen.findByLabelText("Recipient name");
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  await waitFor(() => expect(mock.authSession).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Check order or retry" })).toBeEnabled(),
  );
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.navigate).not.toHaveBeenCalled();
  expect(window.sessionStorage.length).toBe(1);
  mock.activeAccount = "customer-a";
  fireEvent.click(screen.getByRole("button", { name: "Check order or retry" }));
  await waitFor(() => expect(mock.navigate).toHaveBeenCalledOnce());
  expect(mock.rpc.mock.calls[1]).toEqual(mock.rpc.mock.calls[0]);
  checkout.clear();
});

it("quotes only B and recovers the same committed order after timeout without blocking A", async () => {
  mock.mixed = true;
  mock.shopId = "shop-b";
  vi.mocked(Route.useSearch).mockReturnValue({ shop: "shop-b" });
  const committed = new Map<string, string>();
  mock.rpc.mockImplementation(async (_, payload) => {
    const key = payload.p_idempotency_key;
    if (!committed.has(key)) {
      committed.set(key, crypto.randomUUID());
      throw new Error("Timeout after commit");
    }
    return { ...succeeded, data: committed.get(key) };
  });
  const initial = mount();
  await screen.findByLabelText("Recipient name");
  expect(screen.queryByText("A only")).toBeNull();
  fillPickup();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0]!);
  await waitFor(() => expect(mock.toastError).toHaveBeenCalled());
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.quote).toHaveBeenCalledExactlyOnceWith("id", ["product-a"]);
  expect(mock.rpc.mock.calls[0]?.[1]).toMatchObject({
    p_shop_id: "shop-b",
    p_items: [{ product_id: "product-a", quantity: 2 }],
  });
  initial.unmount();
  initial.clear();

  vi.mocked(Route.useSearch).mockReturnValue({ shop: "shop-a" });
  const a = mount();
  await screen.findByLabelText("Recipient name");
  expect(screen.queryByRole("button", { name: "Check order or retry" })).toBeNull();
  a.unmount();
  a.clear();

  vi.mocked(Route.useSearch).mockReturnValue({ shop: "shop-b" });
  const restored = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check order or retry" }));
  await waitFor(() =>
    expect(mock.navigate).toHaveBeenCalledWith({
      to: "/orders/$id",
      params: { id: [...committed.values()][0] },
    }),
  );
  expect(mock.rpc.mock.calls[1]).toEqual(mock.rpc.mock.calls[0]);
  expect(committed.size).toBe(1);
  expect(mock.clear).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ payload: mock.rpc.mock.calls[0]?.[1] }),
  );
  restored.clear();
});

it("keeps the same merchandise amount for both fulfillment choices", async () => {
  mock.tv = true;
  mock.quote.mockResolvedValue(freshProduct(500000));
  const q = mount();
  for (const choice of [/I'll pick it up/, /Shop delivery/]) {
    const button = await screen.findByRole("button", { name: choice });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(screen.getAllByText("500,000 MMK").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/delivery fee/i)).toBeNull();
  }
  q.clear();
});

it("fills untouched fields but preserves an edited name when the saved address arrives late", async () => {
  let finish!: (v: unknown[]) => void;
  mock.addresses.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = mount();
  fireEvent.change(await screen.findByLabelText("Recipient name"), { target: { value: "Edited" } });
  finish([
    { id: "a", is_default: true, recipient_name: "Previous", phone: "091111111", address: "Test" },
  ]);
  await waitFor(() => expect(screen.getByLabelText("Phone number")).toHaveValue("091111111"));
  expect(screen.getByLabelText("Recipient name")).toHaveValue("Edited");
  view.clear();
});

it("shows KBZPay and WavePay but only places an order with COD", async () => {
  const qc = mount();
  await screen.findByLabelText("Recipient name");
  const place = () => screen.getAllByRole("button", { name: "Place order" })[0] as HTMLElement;
  fireEvent.click(screen.getByRole("button", { name: /I'll pick it up/ }));
  expect(place()).toBeEnabled();
  for (const choice of ["KBZPay", "WavePay"]) {
    fireEvent.click(screen.getByRole("radio", { name: choice }));
    expect(screen.getByText(/Online payment is not available yet/)).toBeVisible();
    expect(place()).toBeDisabled();
    fireEvent.click(place());
  }
  expect(mock.rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("radio", { name: /COD/ }));
  expect(screen.queryByText(/Online payment is not available yet/)).toBeNull();
  expect(place()).toBeEnabled();
  qc.clear();
});
