import { it, expect } from "vitest";
import { merchandiseSales, rankProducts } from "@/lib/domain/sales";
import type { PosReport, OrdersReport } from "@/lib/reports";
it("combines only completed POS and merchandise, never a partial total", () => {
  const a = { completed_count: 1, completed_total: 2500, voided_value: 1500 } as PosReport;
  const b = {
    completed_count: 1,
    merchandise_subtotal: 500000,
    completed_value: 509000,
    delivery_fees: 9000,
  } as OrdersReport;
  expect(merchandiseSales(a, b)).toBe(502500);
  expect(merchandiseSales(a, null)).toBeNull();
  expect(merchandiseSales(null, b)).toBeNull();
});
it("ranks all lines before limiting and uses ids even when names coincide", () => {
  const tickets = Array.from({ length: 22 }, (_, i) => ({
    id: String(i),
    number: i,
    amount: 100,
    count: 1,
    lines: [
      {
        product_id: i % 11 === 0 ? "repeat" : String(i),
        name: "same",
        quantity: i % 11 === 0 ? 9 : 10,
        line_total: 100,
      },
    ],
  }));
  const rows = rankProducts(tickets, 22, 2200);
  expect(rows).toHaveLength(10);
  expect(rows?.[0]).toEqual({ id: "repeat", name: "same", qty: 18, total: 200 });
  expect(rankProducts(tickets, 23, 2200)).toBeNull();
  tickets[1]!.count = 2;
  expect(rankProducts(tickets, 22, 2200)).toBeNull();
});
