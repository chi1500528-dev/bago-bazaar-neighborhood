import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { StaffPage } from "@/components/site/staff-page";
import { permissionGroups, permittedTabs, type Assignment } from "@/lib/staff-access";
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useBlocker: () => {},
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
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
  WorkspaceHeader: ({ onStaffHome, staffSlug }: { onStaffHome: () => void; staffSlug: string }) =>
    <button onClick={onStaffHome}>Logo {staffSlug}</button>,
}));
vi.mock("@/components/site/bits", () => ({
  LoadingGrid: () => null,
  MediaImg: () => null,
  EmptyState: () => null,
  StatusBadge: () => null,
}));
vi.mock("@/hooks/use-media-query", () => ({ useDeskLayout:()=>true, useMediaQuery: () => true }));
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
function mount(shop: Assignment, unread = () => 0) {
  rpc.mockImplementation((name, { action, args, op, p_member, p_slug }) => {
    if (name === "staff_workspace_v1") {
      expect(p_member).toBe(shop.membership);
      expect(p_slug).toBe(shop.slug);
      if (op === "unread") return { data: unread() };
      return {
        data:
          op === "catalog"
            ? {
                rows: [
                  { id: "p", name: "Latte", price: 5000, sale_price: null, stock: 5, images: [] },
                ],
              }
            : op === "day"
              ? { sales: [], revenue: 0, count: 0, voided: 0, by_method: {} }
              : ["inbox", "states"].includes(op)
                ? []
                : { rows: [], count: 0, counts: {} },
      };
    }

    if (name === "staff_report_range_v1") {
      const input = rpc.mock.calls.at(-1)![1];
      expect(input.p_slug).toBe(shop.slug);
      expect(input.p_membership).toBe(shop.membership);
      const items = [{ name: "Tea", qty: 1, amount: 6500, category: "Drinks" }];
      return {
        data: shop.tools.includes("reports")
          ? {
              sales: [
                {
                  number: 1,
                  at: "2026-12-01T00:00:00Z",
                  method: "cash",
                  net: 6500,
                  paid: 6500,
                  tax: 0,
                  discount: 0,
                  actor: "1",
                  cashier: "Staff",
                  options: { modifier: "Milk", amount: 500, rate: 0, discount: 0 },
                  items,
                },
              ],
              orders: [
                {
                  number: 2,
                  at: "2026-12-01T01:00:00Z",
                  method: "pickup",
                  items: [{ ...items[0], amount: 800 }],
                },
              ],
              shifts: [],
            }
          : null,
      };
    }
    expect(name).toBe("staff_access_v1");
    if (action === "workspaces")
      return { abortSignal: async () => ({ data: [{ ...shop }], error: null, status: 200 }) };
    if (action === "sale") return { data: { sale_number: 4 } };
    expect(args.slug).toBe(shop.slug);
    expect(args.membership).toBe(shop.membership);
    return {
      data: {
        orders: true,
        rows: action === "pos" ? [{ id: "p", name: "Latte", price: 5000, stock: 5 }] : [],
      },
    };
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    ...render(
      <QueryClientProvider client={qc}>
        <StaffPage slug="local" />
      </QueryClientProvider>,
    ),
    qc,
  };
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
it("the shop logo selects the first granted tab without opening POS", async () => {
  mount({ ...full, tools: ["products", "reports"], orders: false });
  await screen.findAllByText("Products");
  fireEvent.click(nav()[1]!);
  await screen.findByText("7,300 MMK");
  fireEvent.click(screen.getByText("Logo local"));
  expect(nav()[0]).toHaveAttribute("aria-current", "page");
  expect(screen.queryByText(/7,300 MMK/)).toBeNull();
  expect(rpc.mock.calls.some(([, params]) => params.op === "catalog")).toBe(false);
});
it("opens POS only and never queries Reports even with a report URL hint", async () => {
  window.history.replaceState(null, "", "/staff/workspace/local?tab=reports");
  mount({ ...full, tools: ["pos"], orders: false });
  await screen.findByText("Latte");
  expect(nav()).toHaveLength(1);
  expect(rpc.mock.calls.map((c) => c[1].action ?? c[1].op)).toEqual([
    "workspaces",
    "catalog",
    "day",
  ]);
});
it("keeps child-only access independent", () => {
  expect(permissionGroups[0]).toEqual(["pos", "adjust"]);
  expect(permittedTabs({ ...full, orders: false, tools: ["adjust"] })).toEqual([]);
  expect(permittedTabs({ ...full, orders: false, tools: ["stock", "manage"] })).toEqual([
    "orders",
    "products",
  ]);
  expect(permittedTabs({ ...full, orders: false, tools: [] })).toEqual([]);
});

it("shares all ten views with Reports-only staff without owner reads, exports or writes", async () => {
  const { container } = mount({ ...full, tools: ["reports"], orders: false });
  await screen.findByText("7,300 MMK");
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.scrollIntoView ??= () => {};
  fireEvent.click(screen.getByRole("button", { name: /Custom/i }));
  await screen.findByText("7,300 MMK");
  const dates = () =>
    Array.from(container.querySelectorAll<HTMLInputElement>("[data-date]"), (x) => x.dataset["date"]);
  const before = dates();
  for (const [index, pattern] of [
    /Net sales/,
    /Tea × 2/,
    /Drinks/,
    /Staff$/,
    /6,500/,
    /#1/,
    /Milk/,
    /#1/,
    /#1/,
    /No shifts/,
  ].entries()) {
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Reports" }), { key: "Enter" });
    const choices = await screen.findAllByRole("option");
    expect(choices).toHaveLength(10);
    fireEvent.click(choices[index]!);
    expect(screen.getAllByText(pattern).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(
      /gross profit|cost of goods|csv|export|open shift|close shift/i,
    );
    expect(dates()).toEqual(before);
    if (index === 1) screen.getByLabelText("Rank items");
    if (index === 5) {
      fireEvent.click(screen.getByText(/#1/));
      screen.getByText(/Tea × 1/);
      const online = screen.getAllByRole("tab")[1]!;
      fireEvent.mouseDown(online, { button: 0 });
      await screen.findByText(/#2/);
      expect(container.querySelector('a[href*="receipt"]')).toBeNull();
    }
  }
  expect(
    rpc.mock.calls.every(
      ([name, args]) =>
        name === "staff_report_range_v1" ||
        (name === "staff_access_v1" && args.action === "workspaces"),
    ),
  ).toBe(true);
});

it.each([true, false])("gates the real register adjustment fields (grant %s)", async (enabled) => {
  localStorage.clear();
  mount({ ...full, orders: false, tools: enabled ? ["pos", "adjust"] : ["pos"] });
  fireEvent.click(await screen.findByText("Latte"));
  await screen.findByRole("button", { name: "Remove item" });
  expect(!!screen.queryByText("Modifier, discount and tax")).toBe(enabled);
  localStorage.clear();
});
it("replays an old pending register ticket before allowing a new sale", async () => {
  localStorage.clear();
  const key = "bm.staff.sale.employee.m",
    args = { membership: "m", slug: "local", key: "original-key", total: 5000 };
  localStorage.setItem(key, JSON.stringify({ op: "sale", args }));
  mount({ ...full, orders: false, tools: ["pos"] });
  fireEvent.click(await screen.findByText(translate("en", "pos.retry")));
  await screen.findByText("Latte");
  expect(rpc).toHaveBeenCalledWith("staff_access_v1", { action: "sale", args });
  expect(localStorage.getItem(key)).toBeNull();
});

it("shows the scoped Messages badge on both bars and hides it at zero or after revocation", async () => {
  const account = { ...full };
  let n = 32;
  const { qc } = mount(account, () => n);
  const badges = () =>
    screen.getAllByRole("navigation").flatMap((el) => within(el).queryAllByText("32"));
  await waitFor(() => expect(badges()).toHaveLength(2));
  expect(
    badges().every(
      (el) =>
        el.classList.contains("bg-gold") && el.closest("button")?.textContent?.includes("Messages"),
    ),
  ).toBe(true);
  n = 0;
  await qc.invalidateQueries({ queryKey: ["staff-unread", "employee", "m", "local"] });
  await waitFor(() => expect(badges()).toHaveLength(0));
  expect(nav()[4]?.textContent).toBe("Messages");
  n = 32;
  await qc.invalidateQueries({ queryKey: ["staff-unread"] });
  await waitFor(() => expect(badges()).toHaveLength(2));
  account.tools = ["pos"];
  await qc.invalidateQueries({ queryKey: ["staff-workspaces"] });
  await waitFor(() =>
    expect(nav().map((el) => el.textContent)).toEqual(["Counter POS", "Online Orders"]),
  );
  expect(badges()).toHaveLength(0);
});

it("hides a previously successful Staff screen when the next membership read is denied", async () => {
  const { qc } = mount({ ...full });
  await screen.findByText("Latte");
  rpc.mockImplementationOnce(() => ({
    abortSignal: async () => ({ error: { message: "denied" }, data: null, status: 403 }),
  }));
  await qc.invalidateQueries({ queryKey: ["staff-workspaces"] });
  await screen.findByText(translate("en", "startup.failed"));
  expect(screen.queryByText("Latte")).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: translate("en", "common.retry") }));
  await screen.findByText("Latte");
});
