import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { StaffPage } from "@/components/site/staff-page";
import { permittedTabs, type Assignment } from "@/lib/staff-access";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    lang: "en",
    session: { user: { id: "employee" } },
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
  }),
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: React.ReactNode }) => children,
  WorkspaceHeader: () => null,
}));
vi.mock("@/components/site/bits", () => ({
  MediaImg: () => null,
  EmptyState: () => null,
  StatusBadge: () => null,
}));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => true }));
afterEach(() => {
  cleanup();
  rpc.mockReset();
});
const full: Assignment = {
  slug: "local",
  membership: "m",
  shop: "Shop A",
  name: "Cashier",
  orders: true,
  tools: ["manage", "pos", "products", "stock", "reports", "chat"],
};
function mount(shop: Assignment) {
  rpc.mockImplementation(async (name, { action, args }) => {
    expect(name).toBe("staff_access_v1");
    if (action === "workspaces") return { data: [{ ...shop }] };
    expect(args.slug).toBe(shop.slug);
    expect(args.membership).toBe(shop.membership);
    if (action === "reports")
      return {
        data: shop.tools.includes("reports")
          ? { pos: { total: 6500, count: 1 }, online: { total: 800, count: 1 } }
          : null,
      };
    return {
      data: {
        orders: true,
        rows: action === "pos" ? [{ id: "p", name: "Latte", price: 5000, stock: 5 }] : [],
      },
    };
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StaffPage slug="local" />
    </QueryClientProvider>,
  );
}
const nav = () => within(screen.getAllByRole("navigation")[0]!).getAllByRole("button");
it("renders both shared navigation bars in owner order, then removes the revoked report and its data", async () => {
  const account = { ...full };
  mount(account);
  await screen.findByText("Latte");
  for (const el of screen.getAllByRole("navigation"))
    expect(
      within(el)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Counter POS", "Online Orders", "Products", "Reports", "Messages"]);
  for (const i of [1, 2, 4, 3]) {
    fireEvent.click(nav()[i]!);
    await waitFor(() => expect(nav()[i]).toHaveAttribute("aria-current", "page"));
  }
  await screen.findByText(/6,500/);
  account.tools = ["pos"];
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByText("Latte");
  expect(screen.queryByText(/6,500/)).toBeNull();
  expect(screen.queryByText("Reports")).toBeNull();
  expect(nav()[0]).toHaveAttribute("aria-current", "page");
});
it("opens POS only and never queries Reports even with a report URL hint", async () => {
  window.history.replaceState(null, "", "/staff/workspace/local?tab=reports");
  mount({ ...full, tools: ["pos"], orders: false });
  await screen.findByText("Latte");
  expect(nav()).toHaveLength(1);
  expect(rpc.mock.calls.map((c) => c[1].action)).toEqual(["workspaces", "pos"]);
});
it("keeps child-only access independent", () => {
  expect(permittedTabs({ ...full, orders: false, tools: ["stock", "manage"] })).toEqual([
    "orders",
    "products",
  ]);
  expect(permittedTabs({ ...full, orders: false, tools: [] })).toEqual([]);
});
