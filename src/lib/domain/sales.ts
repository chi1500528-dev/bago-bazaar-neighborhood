import { sortTop } from "./reports";
import type { PosReport, OrdersReport } from "../reports";

export function merchandiseSales(pos?: PosReport | null, online?: OrdersReport | null) {
  if (
    !pos ||
    !online ||
    ![
      pos.completed_count,
      pos.completed_total,
      online.completed_count,
      online.merchandise_subtotal,
    ].every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    return null;
  const total = pos.completed_total + online.merchandise_subtotal;
  return Number.isSafeInteger(total) ? total : null;
}

export type SoldLine = {
  product_id: string | null;
  name: string;
  quantity: number;
  line_total: number;
};
export type Ticket = {
  id: string;
  number: number;
  amount: number;
  lines: SoldLine[];
  count: number;
};
export function rankProducts(tickets: Ticket[], expectedCount: number, expectedAmount: number) {
  if (
    tickets.length !== expectedCount ||
    new Set(tickets.map((t) => t.id)).size !== expectedCount ||
    tickets.reduce((s, t) => s + t.amount, 0) !== expectedAmount
  )
    return null;
  const grouped = new Map<string, { id: string; name: string; qty: number; total: number }>();
  for (const ticket of tickets) {
    if (
      !ticket.count ||
      ticket.lines.length !== ticket.count ||
      ticket.lines.reduce((s, l) => s + l.line_total, 0) !== ticket.amount
    )
      return null;
    for (const line of ticket.lines) {
      const id = line.product_id;
      if (
        !id ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity <= 0 ||
        !Number.isSafeInteger(line.line_total)
      )
        return null;
      const row = grouped.get(id) ?? { id, name: line.name, qty: 0, total: 0 };
      row.qty += line.quantity;
      row.total += line.line_total;
      grouped.set(id, row);
    }
  }
  return sortTop([...grouped.values()].sort((a, b) => a.id.localeCompare(b.id))).slice(0, 10);
}
