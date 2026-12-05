import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { Route } from "@/routes/addresses";

const api = vi.hoisted(() => ({ fetch: vi.fn(), rpc: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: api.error, success: vi.fn() } }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: "customer" }, access_token: "fixture-token" },
    pick: (_my: string, en: string) => en,
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
  }),
}));
vi.mock("@/lib/queries", () => ({
  townshipsQuery: {
    queryKey: ["townships"],
    queryFn: async () => [{ id: "bago", name_en: "Bago", name_my: "ပဲခူး" }],
  },
}));
vi.mock("@/components/site/cards", () => ({ useTownshipName: () => () => "Bago" }));
vi.mock("@/components/site/account-layout", () => ({
  AccountLayout: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/addresses", async (actual) => ({
  ...(await actual<typeof import("@/lib/addresses")>()),
  fetchAddresses: api.fetch,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, payload: unknown) => ({
      setHeader: (header: string, value: string) => api.rpc(name, payload, header, value),
    }),
  },
}));

const details = {
  recipient_name: "Fixture shopper",
  phone: "0912345678",
  township_id: "bago",
  address: "Fixture address",
};
const addresses = [
  { ...details, id: "old", label: "Home", is_default: true },
  { ...details, id: "new", label: "Office", is_default: false },
];

function show() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Page = Route.options.component!;
  render(
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>,
  );
}

const tr = (key: Parameters<typeof translate>[1]) => translate("en", key);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("offers Retry after loading fails and distinguishes a later empty result", async () => {
  api.fetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
  show();
  fireEvent.click(await screen.findByRole("button", { name: tr("common.retry") }));
  expect(await screen.findByText(tr("addr.empty"))).toBeVisible();
});

it("keeps the old default when the atomic selection fails", async () => {
  api.fetch.mockResolvedValue(addresses);
  api.rpc.mockResolvedValue({ error: new Error("offline") });
  show();
  fireEvent.click(await screen.findByRole("button", { name: tr("addr.make_default") }));
  await waitFor(() => expect(api.error).toHaveBeenCalled());
  expect(api.rpc).toHaveBeenCalledExactlyOnceWith(
    "set_default_address",
    { p_address_id: "new" },
    "Authorization",
    "Bearer fixture-token",
  );
  expect(
    within(screen.getByText("Home").closest("li")!).getByText(tr("addr.default")),
  ).toBeVisible();
});

it("refreshes the authoritative default after a selection response is interrupted", async () => {
  api.fetch.mockResolvedValueOnce(addresses).mockResolvedValue([
    { ...addresses[0], is_default: false },
    { ...addresses[1], is_default: true },
  ]);
  api.rpc.mockRejectedValueOnce(new Error("response lost"));
  show();
  fireEvent.click(await screen.findByRole("button", { name: tr("addr.make_default") }));
  const office = screen.getByText("Office").closest("li")!;
  expect(await within(office).findByText(tr("addr.default"))).toBeVisible();
  expect(api.rpc).toHaveBeenCalledOnce();
});

it.each([
  ["Office", true, "select"],
  ["Home", true, "keep"],
  ["Home", false, "clear"],
] as const)("saves %s details and default intent in one RPC", async (label, checked, action) => {
  api.fetch.mockResolvedValue(addresses);
  const address = addresses.find((row) => row.label === label)!;
  api.rpc.mockResolvedValue({ data: address.id, error: null });
  show();
  const row = (await screen.findByText(label)).closest("li")!;
  fireEvent.click(within(row).getByRole("button", { name: tr("common.edit") }));
  await screen.findByRole("option", { name: "Bago" });
  const checkbox = screen.getByRole("checkbox", {
    name: tr("addr.make_default"),
  }) as HTMLInputElement;
  if (checkbox.checked !== checked) fireEvent.click(checkbox);
  fireEvent.change(screen.getByPlaceholderText(tr("addr.label_ph")), {
    target: { value: "Edited" },
  });
  fireEvent.click(screen.getByRole("button", { name: tr("common.save") }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledExactlyOnceWith(
      "save_customer_address",
      {
        p_address_id: address.id,
        p_label: "Edited",
        p_recipient_name: details.recipient_name,
        p_phone: details.phone,
        p_township_id: details.township_id,
        p_address: details.address,
        p_default_action: action,
      },
      "Authorization",
      "Bearer fixture-token",
    ),
  );
});

it("lets the database decide whether a new address is first", async () => {
  api.fetch.mockResolvedValue([]);
  api.rpc.mockResolvedValue({ data: "created", error: null });
  show();
  await screen.findByText(tr("addr.empty"));
  fireEvent.click(screen.getByRole("button", { name: tr("addr.add") }));
  await screen.findByRole("option", { name: "Bago" });
  fireEvent.change(document.querySelector('input[autocomplete="name"]')!, {
    target: { value: details.recipient_name },
  });
  fireEvent.change(document.querySelector('input[type="tel"]')!, {
    target: { value: details.phone },
  });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "bago" } });
  fireEvent.change(document.querySelector("textarea")!, { target: { value: details.address } });
  fireEvent.click(screen.getByRole("button", { name: tr("common.save") }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledExactlyOnceWith(
      "save_customer_address",
      expect.objectContaining({ p_address_id: null, p_default_action: "first" }),
      "Authorization",
      "Bearer fixture-token",
    ),
  );
});
