import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const mock = vi.hoisted(() => ({
  account: "owner-a",
  search: "shop",
  lookup: vi.fn(),
  update: vi.fn(),
  alert: vi.fn(),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
    pick: (_my: string, en: string) => en,
    lang: "en",
    session: { user: { id: mock.account }, access_token: `${mock.account}-token` },
  }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/queries", () => ({
  categoriesQuery: { queryKey: ["categories"], queryFn: async () => [] },
  townshipsQuery: { queryKey: ["townships"], queryFn: async () => [] },
}));
vi.mock("@/components/site/upload", () => ({ ImageField: () => null }));
vi.mock("@/components/site/receipt-settings", () => ({
  ReceiptSettingsCard: ({
    onDraftState,
  }: {
    onDraftState?: (state: { dirty: boolean; busy: boolean }) => void;
  }) => (
    <>
      <button type="button" onClick={() => onDraftState?.({ dirty: true, busy: false })}>
        Edit receipt draft
      </button>
      <button type="button" onClick={() => onDraftState?.({ dirty: true, busy: true })}>
        Start receipt save
      </button>
    </>
  ),
}));
vi.mock("@/lib/notify", () => ({ useUnreadCounts: () => ({ newOrders: 0, shopMessages: 0 }) }));
vi.mock("@/components/site/pos", () => ({
  confirmLeavePos: () => true,
  PosSell: () => <input aria-label="Fixture POS search" />,
}));
vi.mock("@/components/site/chat", () => ({ ChatInbox: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: mock.alert } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(),
    from: () => ({
      select: () => ({
        eq: (_column: string, user: string) => ({ order: () => mock.lookup(user) }),
      }),
      update: (payload: unknown) => {
        let id: string;
        const request = {
          eq: (column: string, value: string) => {
            if (column === "id") id = value;
            return request;
          },
          setHeader: () => request,
          select: () => request,
          maybeSingle: () => mock.update(id, payload),
          then: (resolve: (outcome: unknown) => void, reject: () => void) =>
            Promise.resolve(mock.update(id, payload)).then(resolve, reject),
        };
        return request;
      },
    }),
  },
}));

import { Route } from "@/routes/merchant";

const shop = (id: string, name: string, address: string) => ({
  id,
  name,
  address,
  slug: id,
  status: "pending",
  offers_delivery: true,
  offers_pickup: false,
});
const shopA = shop("shop-a", "Shop A", "Address A");
const shopB = shop("shop-b", "Shop B", "Address B");
const shopC = shop("shop-c", "Shop C", "Address C");

function mount() {
  const view = Route.options.component;
  if (typeof view !== "function") throw new Error("Missing merchant route component");
  const Component = view;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const renderView = () => (
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>
  );
  const screen = render(renderView());
  return { ...screen, qc, rerenderAccount: () => screen.rerender(renderView()) };
}

beforeEach(() => {
  localStorage.clear();
  mock.account = "owner-a";
  mock.search = "shop";
  mock.lookup.mockReset().mockResolvedValue({ data: [shopA, shopB], error: null });
  mock.update.mockReset().mockResolvedValue({ data: { id: "shop-b" }, error: null });
  mock.alert.mockClear();
  vi.spyOn(Route, "useSearch").mockImplementation(() => ({ tab: mock.search as "shop" }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("puts Sell ahead of Today on mobile and keeps the sale mounted across widths", async () => {
  mock.search = "sell";
  let notifyResize: (() => void) | undefined;
  vi.stubGlobal("innerWidth", 390);
  vi.spyOn(window, "matchMedia").mockImplementation(
    () =>
      ({
        addEventListener: (_type: string, handler: () => void) => {
          notifyResize = handler;
        },
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  mount();
  const search = await screen.findByRole("textbox", { name: "Fixture POS search" });
  const today = screen.getByRole("region", { name: translate("en", "merchant.today") });
  expect(search.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(search, { target: { value: "unfinished sale" } });
  vi.stubGlobal("innerWidth", 1280);
  act(() => notifyResize?.());
  expect(today.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Fixture POS search" })).toBe(search);
  expect(search).toHaveValue("unfinished sale");
});

it("loads Shop B fields and submits them to Shop B after discarding the Shop A draft", async () => {
  const discard = vi.spyOn(window, "confirm").mockReturnValue(true);
  mount();
  fireEvent.change(await screen.findByDisplayValue("Shop A"), {
    target: { value: "Draft from A" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(screen.getByDisplayValue("Address B")).toBeInTheDocument();
  expect(screen.queryByDisplayValue("Draft from A")).not.toBeInTheDocument();
  expect(discard).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mock.update).toHaveBeenCalledWith(
      "shop-b",
      expect.objectContaining({ name: "Shop B", address: "Address B" }),
    ),
  );
});

it("keeps the active draft in place when the owner cancels a shop switch", async () => {
  const discard = vi.spyOn(window, "confirm").mockReturnValue(false);
  mount();
  fireEvent.change(await screen.findByDisplayValue("Shop A"), {
    target: { value: "Draft from A" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();
  expect(screen.getByDisplayValue("Draft from A")).toBeInTheDocument();
  expect(discard).toHaveBeenCalledOnce();
});

it("guards shop navigation when receipt settings are dirty or saving", async () => {
  const discard = vi.spyOn(window, "confirm").mockReturnValue(false);
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Edit receipt draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(discard).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Start receipt save" }));
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(discard).toHaveBeenCalledOnce();
  expect(mock.alert).toHaveBeenCalledWith(translate("en", "merchant.shop_settings_saving"));
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();
});

it("asks the owner to retry a failed shop lookup before offering enrollment", async () => {
  mock.lookup.mockResolvedValueOnce({ data: null, error: new Error("Disconnected") });
  mock.lookup.mockResolvedValueOnce({ data: [], error: null });
  mount();
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByRole("heading", { name: "Open your shop" })).not.toBeInTheDocument();
  fireEvent.click(retry);
  expect(await screen.findByRole("heading", { name: "Open your shop" })).toBeInTheDocument();
});

it("does not switch shops during a save and ignores a late response from another account", async () => {
  let finishSave: (response: unknown) => void = () => {};
  const saving = new Promise((resolve) => {
    finishSave = resolve;
  });
  mock.update.mockReturnValue(saving);
  mock.lookup.mockImplementation((id) =>
    Promise.resolve({ data: id === "owner-a" ? [shopA, shopB] : [shopC], error: null }),
  );
  const page = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await waitFor(() => expect(mock.update).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "Shop B" }));
  expect(screen.getByRole("button", { name: "Shop A", pressed: true })).toBeInTheDocument();
  expect(screen.getByDisplayValue("Address A")).toBeInTheDocument();
  mock.account = "owner-b";
  page.rerenderAccount();
  expect(await screen.findByDisplayValue("Address C")).toBeInTheDocument();
  await act(async () => finishSave({ data: { id: "shop-a" }, error: null }));
  expect(screen.getByDisplayValue("Address C")).toBeInTheDocument();
});
