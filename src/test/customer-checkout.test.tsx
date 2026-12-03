import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { translate } from "@/lib/i18n/dict";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), clear: vi.fn(), navigate: vi.fn() }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useNavigate: () => mock.navigate,
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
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
    session: { user: { id: "customer-a" } },
    township: "bago",
    clearCart: mock.clear,
    cart: [
      {
        productId: "product-a",
        shopId: "shop-a",
        name: "Existing item",
        unitPrice: 2500,
        quantity: 2,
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
    data: {
      id: "shop-a",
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
  fetchAddresses: async () => [],
  addressesTable: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mock.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

import { Route } from "@/routes/checkout";
function mount() {
  const Component = Route.options.component;
  if (!Component) throw new Error("Missing checkout");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
  return qc;
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("expands and focuses missing customer information without submitting an order", async () => {
  const qc = mount();
  await screen.findByLabelText("Recipient name");
  fireEvent.click(screen.getByRole("button", { name: "Customer information" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0] as HTMLElement);
  await waitFor(() => expect(screen.getByLabelText("Recipient name")).toHaveFocus());
  expect(mock.rpc).not.toHaveBeenCalled();
  qc.clear();
});
it("blocks duplicate checkout submissions and clears the cart only after mocked success", async () => {
  let complete: ((value: { data: string; error: null }) => void) | undefined;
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
  expect(mock.rpc).toHaveBeenCalledTimes(1);
  expect(mock.clear).not.toHaveBeenCalled();
  complete?.({ data: "mock-order", error: null });
  await waitFor(() => expect(mock.clear).toHaveBeenCalledTimes(1));
  expect(mock.navigate).toHaveBeenCalledWith({ to: "/orders/$id", params: { id: "mock-order" } });
  qc.clear();
});
it("retains delivery fields when switching to pickup, where the address is not required; errors retain the cart", async () => {
  mock.rpc.mockResolvedValue({ data: null, error: { message: "OUT_OF_STOCK" } });
  const qc = mount();
  const name = await screen.findByLabelText("Recipient name");
  fireEvent.change(name, { target: { value: "Customer" } });
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "0912345678" } });
  fireEvent.change(screen.getByLabelText("Delivery address"), {
    target: { value: "Saved draft" },
  });
  fireEvent.click(screen.getByRole("button", { name: /I'll pick it up/ }));
  expect(screen.queryByLabelText("Delivery address")).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "Place order" })[0] as HTMLElement);
  await waitFor(() =>
    expect(mock.rpc).toHaveBeenCalledWith(
      "place_order",
      expect.objectContaining({
        p_method: "pickup",
        p_address: "",
        p_items: [{ product_id: "product-a", quantity: 2 }],
      }),
    ),
  );
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Shop delivery/ }));
  expect(screen.getByLabelText("Delivery address")).toHaveValue("Saved draft");
  qc.clear();
});
