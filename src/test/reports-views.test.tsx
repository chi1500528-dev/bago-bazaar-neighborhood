import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, vi, it, expect } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { MerchantReports } from "@/components/site/reports";
import { LedgerRows } from "@/components/site/ledger";
const line = { name: "Latte", amount: 5000, category: "Coffee", qty: 1, cost: 2400 };
const data = {
  sales: [
    {
      number: 1,
      net: 5400,
      paid: 5670,
      discount: 600,
      tax: 270,
      method: "cash",
      actor: "staff-id",
      cashier: "Mya",
      items: [line],
      options: { base: 5000, modifier: "Extra shot", amount: 1000, discount: 10, rate: 5 },
    },
  ],
  online: [{ ...line, name: "Tea", amount: 900, cost: 400 }],
  shifts: [
    {
      id: "1",
      opened: "2026-01-01",
      closed: "2026-01-02",
      opening: 50000,
      expected: 55670,
      counted: 55670,
    },
  ],
};
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    lang: "en",
    t: (k: Parameters<typeof translate>[1], v: Parameters<typeof translate>[2]) =>
      translate("en", k, v),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async () => ({ data }) } }));
vi.mock("@/lib/reports", () => ({
  reports: {
    pos: async () => ({
      data: {
        completed_count: 1,
        completed_total: 5670,
        voided_count: 0,
        voided_value: 0,
        by_method: { cash: 5670 },
        sales: [{ status: "completed" }],
      },
    }),
    orders: async () => ({
      data: { completed_count: 1, merchandise_subtotal: 900, completed_total: 1900 },
    }),
  },
}));
vi.mock("@/components/site/sales-details", () => ({
  SalesDetails: ({ rows }: { rows: unknown[] }) => (rows.length ? <p>Receipt #1</p> : null),
}));
afterEach(cleanup);
it("keeps one net total, merchandise only, and the same custom dates across all ten views", async () => {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <MerchantReports shopId="A" />
    </QueryClientProvider>,
  );
  await screen.findByText("6,300 MMK");
  expect(screen.getAllByText("Net sales")).toHaveLength(1);
  screen.getByText("5,400 MMK");
  screen.getByText("900 MMK");
  screen.getByText("2,800 MMK");
  screen.getByText("3,500 MMK");
  expect(screen.queryByText(/Payment is unconfirmed/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Custom/i }));
  await screen.findByText("6,300 MMK");
  const dates = () =>
    Array.from(container.querySelectorAll<HTMLInputElement>("[data-date]"), (x) => x.dataset["date"]);
  const before = dates();
  expect(before).toHaveLength(2);
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.scrollIntoView ??= () => {};
  for (const [i, label] of [
    "Gross profit",
    "Latte × 1",
    "Coffee",
    "Mya",
    "5,670 MMK",
    "Receipt #1",
    "Extra shot",
    "600 MMK",
    "270 MMK",
    /55,670/,
  ].entries()) {
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Reports" }), { key: "Enter" });
    const choices = await screen.findAllByRole("option");
    expect(choices).toHaveLength(10);
    fireEvent.click(choices[i]!);
    screen.getByText(label);
    expect(dates()).toEqual(before);
    expect(!!screen.queryByLabelText("Rank items")).toBe(i === 1);
  }
});
const props = { shop: "A", refresh: () => {} };
it("caps ranking by quantity or sales at ten", async () => {
  const online = Array.from({ length: 11 }, (_, i) => ({
    ...line,
    name: "P" + i,
    qty: i + 1,
    amount: 11000 - i * 100,
  }));
  render(<LedgerRows {...props} data={{ ...data, sales: [], online }} view={1} />);
  expect(screen.getAllByText(/ × /)).toHaveLength(10);
  expect(screen.getAllByText(/ × /)[0]!.textContent).toBe("P10 × 11");
  fireEvent.keyDown(screen.getByLabelText("Rank items"), { key:"Enter" });
  fireEvent.click((await screen.findAllByRole("option"))[1]!);
  expect(screen.getAllByText(/ × /)[0]!.textContent).toBe("P0 × 1");
  expect(screen.queryByText("P10 × 11")).toBeNull();
});
it("withholds both metrics for missing or partial costs and keeps unassigned history", () => {
  const unknown = { ...line, cost: null, category: null };
  const fixture = {
    ...data,
    sales: [{ ...data.sales[0]!, actor: null, cashier: null, items: [unknown] }],
    online: [],
  };
  const { rerender } = render(<LedgerRows {...props} view={0} data={fixture} />);
  screen.getByText(/No costs recorded/);
  expect(screen.getAllByText("—")).toHaveLength(2);
  rerender(<LedgerRows {...props} view={0} data={{ ...fixture, online: data.online }} />);
  screen.getByText(/Partial cost/);
  expect(screen.getAllByText("—")).toHaveLength(2);
  for (const view of [2, 3]) {
    rerender(<LedgerRows {...props} view={view} data={fixture} />);
    screen.getByText("Unassigned");
  }
});
