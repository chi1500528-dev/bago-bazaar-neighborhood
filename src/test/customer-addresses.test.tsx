import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { Route } from "@/routes/addresses";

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
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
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
  { id: "old", label: "Home", is_default: true },
  { id: "new", label: "Office", is_default: false },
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
