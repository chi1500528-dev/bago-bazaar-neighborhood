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
    cart: [{ quantity: 2 }, { quantity: 3 }],
    t: (key: TKey) => translate("en", key),
  }),
}));
vi.mock("@/lib/notify", () => ({
  useUnreadCounts: () => ({ messages: 105, shopMessages: 7, newOrders: 10 }),
}));

it("keeps shopping counts on the correct desktop shortcuts", () => {
  render(<DesktopUtilities saved={1}>{null}</DesktopUtilities>);
  const cart = screen.getByRole("link", { name: "Cart · 5" });
  expect(cart.getAttribute("href")).toBe("/cart");
  expect(within(cart).getByText("5")).toBeTruthy();
  const chat = screen.getByRole("link", { name: "Chat · 105" });
  expect(chat.getAttribute("href")).toBe("/messages");
  expect(within(chat).getByText("99+")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Notifications" })).toBeNull();
  expect(screen.getByRole("link", { name: "Saved" }).querySelector(".text-primary")).toBeTruthy();
});
