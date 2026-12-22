import type { ComponentProps } from "react";
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DesktopUtilities } from "@/components/site/desktop-tools";
import { translate, type TKey } from "@/lib/i18n/dict";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, ...props }: ComponentProps<"a"> & { to: string }) => <a href={to} {...props} />,
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    // Two product lines holding five units: the badge counts lines (owner rule, Dec 23 2026).
    cart: [
      { shopId: "A", quantity: 2 },
      { shopId: "B", quantity: 3 },
    ],
    t: (key: TKey) => translate("en", key),
  }),
}));
vi.mock("@/lib/notify", () => ({
  useUnreadCounts: () => ({ messages: 105, shopMessages: 7, newOrders: 10 }),
}));

it("keeps shopping counts on the correct desktop shortcuts", () => {
  const { rerender } = render(<DesktopUtilities saved={1}>{null}</DesktopUtilities>);
  const cart = screen.getByRole("link", { name: "Cart · 2" });
  expect(cart.getAttribute("href")).toBe("/cart");
  expect(within(cart).getByText("2")).toBeTruthy();
  const chat = screen.getByRole("link", { name: "Chat · 105" });
  expect(chat.getAttribute("href")).toBe("/messages");
  expect(within(chat).getByText("99+")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Notifications" })).toBeNull();
  const saved = screen.getByRole("link", { name: "Saved · 1" });
  expect(saved.getAttribute("href")).toBe("/wishlist");
  expect(saved.querySelector(".text-primary")).toBeTruthy();
  expect(within(saved).getByText("1").className).toBe(within(cart).getByText("2").className);
  rerender(<DesktopUtilities saved={105}>{null}</DesktopUtilities>);
  expect(screen.getByRole("link", { name: "Saved · 105" })).toHaveTextContent("99+");
  rerender(<DesktopUtilities saved={0}>{null}</DesktopUtilities>);
  expect(screen.getByRole("link", { name: "Saved" }).textContent).toBe("");
});
