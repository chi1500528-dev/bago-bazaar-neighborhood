import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { OrderDetail } from "@/components/site/order-detail";
import { translate } from "@/lib/i18n/dict";

vi.mock("@/components/site/chat", () => ({ ChatWithShop: () => <span>Chat</span> }));
const api = vi.hoisted(() => ({ load: vi.fn(), rpc: vi.fn(), error: vi.fn(), filter: vi.fn() }));
// The back arrow beside the title is a router link; a plain anchor stands in for it here.
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; "aria-label"?: string }) => (
    <a href={to} aria-label={rest["aria-label"]}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: api.error } }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    lang: "en",
    session: { user: { id: "customer" } },
    t: (key: Parameters<typeof translate>[1], args?: Parameters<typeof translate>[2]) =>
      translate("en", key, args),
  }),
}));
vi.mock("@/components/site/cards", () => ({ useTownshipName: () => () => "Bago" }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: (name: string, value: string) => {
          api.filter(name, value);
          return query;
        },
        maybeSingle: api.load,
      };
      return query;
    },
    rpc:(name:string,args:unknown)=>name==="order_pay_v1"?Promise.resolve({data:null,error:null}):api.rpc(name,args),
  },
}));

const order = {
  id: "order-a",
  order_no: 42,
  status: "pending",
  created_at: "2026-12-01T00:00:00Z",
  phone: "091111111",
  recipient_name: "Customer",
  delivery_method: "pickup",
  shops: { name: "Bago Shop", phone: "092222222" },
  order_items: [],
  order_status_history: [],
  subtotal: 12000,
  total: 12000,
};

function show(merchant = false, remembered?: typeof order) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  });
  if (remembered) qc.setQueryData(["order", order.id, "customer"], remembered);
  render(
    <QueryClientProvider client={qc}>
      <OrderDetail
        id={order.id}
        {...(merchant
          ? ({ as: "merchant", merchantShopId: "shop-a" } as const)
          : ({ as: "customer" } as const))}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("distinguishes a merchant order read failure from an unavailable order", async () => {
  api.load.mockResolvedValueOnce({ error: new Error("offline") }).mockResolvedValue({ data: null });
  show(true);
  fireEvent.click(await screen.findByRole("button", { name: translate("en", "common.retry") }));
  expect(await screen.findByText("This order is unavailable.")).toBeVisible();
  expect(api.filter).toHaveBeenCalledWith("shop_id", "shop-a");
});

it("requires the merchant to confirm a stock-restoring cancellation", async () => {
  api.load.mockResolvedValue({ data: order });
  api.rpc.mockImplementation(async () => {
    api.load.mockResolvedValue({ data: { ...order, status: "cancelled" } });
    return { error: null };
  });
  show(true);
  fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByText(/return.*inventory/i)).toBeVisible();
  expect(api.rpc).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel order" }));
  expect(api.rpc).toHaveBeenCalledExactlyOnceWith("update_order_status", {
    p_order_id: order.id,
    p_status: "cancelled",
  });
  expect(await screen.findByText(translate("en", "status.cancelled"))).toBeVisible();
});

it("offers retry for a failed order load and shows the merchant phone on recovery", async () => {
  api.load
    .mockResolvedValueOnce({ error: new Error("offline") })
    .mockResolvedValue({ data: order });
  show();
  fireEvent.click(await screen.findByRole("button", { name: translate("en", "common.retry") }));
  expect(await screen.findByRole("link", { name: /092222222/ })).toHaveAttribute(
    "href",
    "tel:092222222",
  );
  expect(screen.queryByRole("link", { name: /091111111/ })).toBeNull();
  expect(api.filter).toHaveBeenCalledWith("customer_id", "customer");
});

it("rechecks the order after an interrupted response and respects the updated cancellation rule", async () => {
  api.load.mockResolvedValue({ data: order });
  api.rpc.mockImplementation(async () => {
    api.load.mockResolvedValue({ data: { ...order, status: "confirmed" } });
    throw new Error("response lost");
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
  fireEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel order" }),
  );
  expect(await screen.findByText(translate("en", "status.confirmed"))).toBeVisible();
  expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  expect(api.rpc).toHaveBeenCalledTimes(1);
});

it("requires confirmation for a cancellable order and reads its saved status after submitting", async () => {
  api.load.mockResolvedValue({ data: order });
  api.rpc.mockImplementation(async () => {
    api.load.mockResolvedValue({ data: { ...order, status: "cancelled" } });
    return { error: null };
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
  let dialog = screen.getByRole("alertdialog");
  expect(api.rpc).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: translate("en", "common.cancel") }));
  expect(api.rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
  dialog = screen.getByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel order" }));
  expect(api.rpc).toHaveBeenCalledExactlyOnceWith("update_order_status", {
    p_order_id: order.id,
    p_status: "cancelled",
  });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull());
});

it("never shows a remembered status: a cancelled order opens on loading, then Cancelled", async () => {
  let arrive: (v: unknown) => void = () => {};
  api.load.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
  show(false, order);
  expect(screen.getByRole("status")).toHaveTextContent(translate("en", "common.loading"));
  expect(screen.queryByText(translate("en", "status.pending"))).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  arrive({
    data: {
      ...order,
      status: "cancelled",
      order_status_history: [
        { id: "h1", status: "pending", created_at: "2026-12-01T00:00:00Z" },
        { id: "h2", status: "cancelled", created_at: "2026-12-01T01:00:00Z" },
      ],
    },
  });
  expect(await screen.findAllByText(translate("en", "status.cancelled"))).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("offers retry instead of a remembered status when the refresh fails", async () => {
  api.load
    .mockResolvedValueOnce({ error: new Error("offline") })
    .mockResolvedValue({ data: { ...order, status: "cancelled" } });
  show(false, order);
  const retry = await screen.findByRole("button", { name: translate("en", "common.retry") });
  expect(screen.queryByText(translate("en", "status.pending"))).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  fireEvent.click(retry);
  expect(await screen.findByText(translate("en", "status.cancelled"))).toBeVisible();
  expect(screen.queryByText(translate("en", "status.pending"))).toBeNull();
});

it.each([
  ["confirmed", "pickup", "Mark ready for pickup", "ready"],
  ["confirmed", "delivery", "Send out for delivery", "out_for_delivery"],
  ["preparing", "pickup", "Mark ready for pickup", "ready"],
  ["preparing", "delivery", "Send out for delivery", "out_for_delivery"],
])("offers the hand-over step for a %s %s order", async (status, method, label, next) => {
  api.load.mockResolvedValue({ data: { ...order, status, delivery_method: method } });
  api.rpc.mockResolvedValue({ error: null });
  show(true);
  const action = await screen.findByRole("button", { name: label });
  expect(screen.queryByRole("button", { name: "Start preparing" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel order" })).toBeVisible();
  fireEvent.click(action);
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledExactlyOnceWith("update_order_status", {
      p_order_id: order.id,
      p_status: next,
    }),
  );
});

it.each([
  ["pickup", 0],
  ["delivery", 0],
  ["delivery", 9000],
] as const)("shows merchandise only for %s even with saved fee %i", async (method, fee) => {
  api.load.mockResolvedValue({
    data: {
      ...order,
      delivery_method: method,
      subtotal: 500000,
      delivery_fee: fee,
      total: 500000 + fee,
    },
  });
  show();
  expect(await screen.findByText("500,000 MMK")).toBeVisible();
  expect(screen.queryByText("509,000 MMK")).toBeNull();
  expect(screen.queryByText("Delivery fee")).toBeNull();
});
