import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RECEIPT_DEFAULTS } from "@/lib/domain/reports";
import { translate } from "@/lib/i18n/dict";

const fixture = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), account: "owner-a" }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: fixture.account } },
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
  }),
}));
vi.mock("@/lib/reports", () => ({
  reports: { receiptSettings: fixture.read, saveReceiptSettings: fixture.save },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: { user: { id: fixture.account }, access_token: `token-${fixture.account}` },
        },
      }),
    },
  },
}));
vi.mock("@/lib/pos", () => ({ notInstalled: () => false }));
vi.mock("@/components/site/receipt-paper", () => ({ ReceiptPaper: () => null }));

import { ReceiptSettingsCard } from "@/components/site/receipt-settings";

const shop = { name: "Shop", phone: null, address: null, logo_url: null };
const settings = (header_note: string) => ({ ...RECEIPT_DEFAULTS, header_note });
const loaded = (header_note: string) => ({ data: settings(header_note), error: null });
const clients: QueryClient[] = [];

function mount(shopId = "shop-a", draftState?: (state: { dirty: boolean; busy: boolean }) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const tree = (id: string) => (
    <QueryClientProvider client={client}>
      <ReceiptSettingsCard
        shopId={id}
        shop={shop}
        {...(draftState ? { onDraftState: draftState } : {})}
      />
    </QueryClientProvider>
  );
  const result = render(tree(shopId));
  return { client, switchShop: (id: string) => result.rerender(tree(id)), unmount: result.unmount };
}

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  fixture.account = "owner-a";
  vi.resetAllMocks();
});

describe("receipt settings isolation", () => {
  it("offers retry before making a failed initial load editable", async () => {
    fixture.read
      .mockResolvedValueOnce({ data: null, error: { message: "receipt read failed" } })
      .mockResolvedValueOnce(loaded("Settings recovered"));
    mount();
    const retry = await screen.findByRole("button", { name: translate("en", "common.retry") });
    expect(screen.queryByRole("button", { name: translate("en", "common.save") })).toBeNull();
    fireEvent.click(retry);
    expect(await screen.findByDisplayValue("Settings recovered")).toBeInTheDocument();
    expect(fixture.save).not.toHaveBeenCalled();
  });

  it("keeps unsaved edits through background refetch, then loads only the selected shop", async () => {
    fixture.read
      .mockResolvedValueOnce(loaded("Shop A"))
      .mockResolvedValueOnce(loaded("Shop A refresh"));
    const { client, switchShop } = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const header = await screen.findByDisplayValue("Shop A");
    fireEvent.change(header, { target: { value: "Unsaved Shop A" } });
    await act(() => client.invalidateQueries({ queryKey: ["receipt-settings", "shop-a"] }));
    await waitFor(() =>
      expect(client.getQueryData(["receipt-settings", "shop-a", "owner-a"])).toEqual(
        loaded("Shop A refresh"),
      ),
    );
    expect(screen.getByDisplayValue("Unsaved Shop A")).toBeInTheDocument();

    fixture.read
      .mockResolvedValueOnce({ data: null, error: { message: "Shop B load failed" } })
      .mockResolvedValueOnce(loaded("Shop B"));
    switchShop("shop-b");
    const retry = await screen.findByRole("button", { name: translate("en", "common.retry") });
    expect(screen.queryByDisplayValue("Unsaved Shop A")).toBeNull();
    fireEvent.click(retry);
    expect(await screen.findByDisplayValue("Shop B")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Unsaved Shop A")).toBeNull();
    expect(fixture.save).not.toHaveBeenCalled();
  });

  it("reports draft and save state and writes only the edited shop with its account token", async () => {
    fixture.read.mockResolvedValueOnce(loaded("Shop B"));
    let completeSave: (result: { error: null }) => void = () => {};
    fixture.save.mockReturnValue(
      new Promise<{ error: null }>((resolve) => {
        completeSave = resolve;
      }),
    );
    const reportDraft = vi.fn();
    const { unmount } = mount("shop-b", reportDraft);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const header = await screen.findByDisplayValue("Shop B");
    fireEvent.change(header, { target: { value: "New receipt header" } });
    expect(reportDraft).toHaveBeenLastCalledWith({ dirty: true, busy: false });
    const save = screen.getByRole("button", { name: translate("en", "common.save") });
    fireEvent.click(save);
    expect(save).toBeDisabled();
    expect(reportDraft).toHaveBeenLastCalledWith({ dirty: true, busy: true });
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledExactlyOnceWith(
        "shop-b",
        settings("New receipt header"),
        "token-owner-a",
      ),
    );
    await act(async () => completeSave({ error: null }));
    expect(reportDraft).toHaveBeenLastCalledWith({ dirty: false, busy: false });
    expect(screen.getByDisplayValue("New receipt header")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(header, { target: { value: "Abandoned edit" } });
    expect(reportDraft).toHaveBeenLastCalledWith({ dirty: true, busy: false });
    unmount();
    expect(reportDraft).toHaveBeenLastCalledWith({ dirty: false, busy: false });
  });
});
