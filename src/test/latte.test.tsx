import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { translate, type TKey } from "@/lib/i18n/dict";
import { amounts } from "@/lib/domain/ticket";
import { MerchantReports } from "@/components/site/reports";
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({ lang: "en", t: (k: TKey) => translate("en", k) }),
}));
vi.mock("@/lib/reports", () => ({
  reports: {
    pos: async () => ({
      data: {
        completed_total: 5670,
        completed_count: 1,
        by_method: { cash: 5670 },
        sales: [{ sale_number: 1, status: "completed", total: 5670 }],
        voided_count: 0,
        voided_value: 0,
      },
    }),
    orders: async () => ({ data: { completed_count: 0, merchandise_subtotal: 0 } }),
  },
}));
vi.mock("@/components/site/sales-details", () => ({
  SalesDetails: ({ rows }: { rows: unknown[] }) => <div>{rows.length} receipt</div>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => ({
      data: {
        sales: [
          {
            number: 1,
            paid: 5670,
            net: 5400,
            tax: 270,
            discount: 600,
            method: "cash",
            actor: "staff-01",
            cashier: "May",
            items: [{ name: "Latte", amount: 5000, qty: 1, category: "Coffee", cost: 2400 }],
            options: { modifier: "Extra shot", amount: 1000, discount: 10, rate: 5 },
          },
        ],
        online: [],
        shifts: [
          {
            id: "a",
            opening: 50000,
            opened: "2026-12-01",
            closed: "2026-12-02",
            counted: 55670,
            expected: 55670,
          },
        ],
      },
    }),
  },
}));
afterEach(cleanup);
it("reconciles one latte across all ten report selections", async () => {
  expect(
    amounts({ base: 5000, amount: 1000, modifier: "Extra shot", discount: 10, rate: 5 }),
  ).toEqual({ discount: 600, net: 5400, tax: 270, total: 5670 });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MerchantReports shopId="fixture" />
    </QueryClientProvider>,
  );
  await screen.findByText("Gross profit");
  for (const [name, values] of Object.entries({
    "Sales summary": ["5,400", "3,000", "2,400"],
    "Sales by item": ["Latte × 1", "5,400"],
    "Sales by category": ["Coffee", "5,400"],
    "Sales by employee": ["May", "5,400"],
    "Sales by payment type": ["Cash", "5,670"],
    Receipts: ["1 receipt"],
    "Sales by modifier": ["Extra shot", "1,000"],
    Discounts: ["600"],
    Taxes: ["270"],
    Shifts: ["55,670"],
  })) {
    fireEvent.click(screen.getByRole("button", { name }));
    for (const value of values) expect(document.body.textContent).toContain(value);
  }
});
