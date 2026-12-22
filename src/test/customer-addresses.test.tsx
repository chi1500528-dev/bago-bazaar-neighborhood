import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { AddressBook } from "@/components/site/address-book";

const api = vi.hoisted(() => ({ fetch: vi.fn(), write: vi.fn(), error: vi.fn() }));
// The back arrow beside the title is a router link; a plain anchor stands in for it here.
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; "aria-label"?: string }) => (
    <a href={to} aria-label={rest["aria-label"]}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: api.error, success: vi.fn() } }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: "customer" } },
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
  }),
}));
vi.mock("@/lib/queries", () => ({
  townshipsQuery: { queryKey: ["townships"], queryFn: async () => [] },
}));
vi.mock("@/components/site/cards", () => ({ useTownshipName: () => () => "Bago" }));
vi.mock("@/components/site/account-layout", () => ({
  AccountLayout: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/addresses", () => ({
  addressesQueryKey: (id: string) => ["addresses", id],
  fetchAddresses: api.fetch,
  addressesTable: () => ({
    update: ({ is_default }: { is_default: boolean }) => {
      const result = () => api.write(is_default);
      const chain = {
        eq: () => chain,
        neq: () => chain,
        select: () => chain,
        single: result,
        then: (resolve: (value: unknown) => void) => result().then(resolve),
      };
      return chain;
    },
  }),
}));

const addresses = [
  { id: "old", label: "Home", is_default: true, address: "No. 1, First Street", recipient_name: "A", phone: "091" },
  { id: "new", label: "Office", is_default: false, address: "No. 2, Second Street", recipient_name: "B", phone: "092" },
];

function show() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AddressBook onEdit={vi.fn()} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("offers Retry after loading fails and distinguishes a later empty result", async () => {
  api.fetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
  show();
  fireEvent.click(await screen.findByRole("button", { name: translate("en", "common.retry") }));
  expect(await screen.findByText(translate("en", "addr.empty"))).toBeVisible();
});

it("keeps the old default when setting the new default fails", async () => {
  api.fetch.mockResolvedValue(addresses);
  api.write.mockImplementation(async (value: boolean) =>
    value ? { error: new Error("offline") } : { error: null },
  );
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: translate("en", "addr.make_default") }),
  );
  await waitFor(() => expect(api.error).toHaveBeenCalled());
  expect(api.write.mock.calls).toEqual([[true]]);
});

it("refreshes the list and lets the customer recover from a partial default change", async () => {
  api.fetch
    .mockResolvedValueOnce(addresses)
    .mockResolvedValue([addresses[0], { ...addresses[1], is_default: true }]);
  api.write
    .mockResolvedValueOnce({ data: { id: "new" }, error: null })
    .mockResolvedValueOnce({ error: new Error("cleanup failed") });
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: translate("en", "addr.make_default") }),
  );
  await waitFor(() =>
    expect(api.error).toHaveBeenCalledWith(translate("en", "addr.default_cleanup_failed")),
  );
  expect(api.write.mock.calls).toEqual([[true], [false]]);
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: translate("en", "addr.make_default") }),
    ).toHaveLength(2),
  );
  const office = screen.getByText("Office").closest("li")!;
  expect(
    within(office).getByRole("button", { name: translate("en", "addr.make_default") }),
  ).toBeEnabled();
});

it("keeps the customer's own label and never rewrites an older one-line address", async () => {
  const { addressType, addressTypeLabel, composeAddress, splitAddress, addressLabelFor } =
    await import("@/lib/domain/address");
  const t = (key: Parameters<typeof translate>[1]) => translate("en", key);
  expect(addressTypeLabel("Office", t)).toBe("Office");
  expect(addressType("အိမ်")).toBe("home");
  expect(addressLabelFor("other", "  Shop ")).toBe("Shop");
  expect(addressLabelFor("other", "")).toBeNull();
  expect(addressLabelFor("family", "ignored")).toBe("Family");
  const old = "No. 14, Hinthakone Ward, Bago";
  expect(splitAddress(old)).toEqual({ street: old, ward: "", note: "" });
  expect(composeAddress(splitAddress(old))).toBe(old);
  const parts = { street: "No. 15, Shwemawdaw Road", ward: "Hinthakone Ward", note: "Green door" };
  const saved = composeAddress(parts);
  expect(splitAddress(saved)).toEqual(parts);
  expect(splitAddress(composeAddress({ ...parts, ward: "" }))).toEqual({ ...parts, ward: "" });
  // Any text the form did not write stays whole, so opening and saving it changes nothing.
  for (const text of ["a\nb\nc", "a\nb\nc\nd", "a\n\n(x)", "line (not a note)"]) {
    expect(composeAddress(splitAddress(text))).toBe(text);
  }
});
