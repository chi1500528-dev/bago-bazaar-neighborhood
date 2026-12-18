import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ShopFeedCard } from "@/components/site/shop-feed-card";
import type { Shop, Tile } from "@/lib/home-feed";
import { translate, type TKey } from "@/lib/i18n/dict";

vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    lang: "en",
    t: (key: TKey) => translate("en", key),
    pick: (_my: string, en: string) => en,
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search,
    ...rest
  }: {
    children: ReactNode;
    to: string;
    search?: { returnTo?: string };
    className?: string;
  }) => (
    <a href={to} data-return={search?.returnTo} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/site/bits", () => ({
  MediaImg: ({ path, alt }: { path: string; alt: string }) => <img src={path} alt={alt} />,
}));
vi.mock("@/lib/wishlist", () => ({
  HeartButton: () => <button type="button" aria-label="Save product" />,
}));
vi.mock("@/components/site/scroll-rail", () => ({
  ScrollRail: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/chat", () => ({
  ChatWithShop: ({ shopId, returnPath }: { shopId: string; returnPath: string }) => (
    <button type="button" data-shop={shopId} data-return={returnPath}>
      Chat with shop
    </button>
  ),
}));
// The chosen chip reads that shop's products for the category; never resolved here, so the card
// shows the matching tiles it already has.
const requested = vi.fn();
vi.mock("@/integrations/supabase/client", () => {
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "order", "limit", "in"]) builder[name] = () => builder;
  builder["eq"] = (column: string, value: unknown) => {
    requested(column, value);
    return builder;
  };
  builder["abortSignal"] = () => new Promise(() => undefined);
  return { supabase: { from: () => builder } };
});

afterEach(() => {
  cleanup();
  requested.mockClear();
});

const own = [
  { id: "baby", name: "Baby care" },
  { id: "toys", name: "Toys" },
];
function product(id: string, name: string, shop_category_id: string): Tile {
  return {
    id,
    shop_id: id.startsWith("a") ? "a" : "b",
    name,
    images: [id + ".webp"],
    price: 1000,
    sale_price: null,
    stock: 4,
    category_id: "marketplace-category",
    shop_category_id,
  };
}
function shop(id: string, name: string, products: Tile[], shop_categories = own): Shop {
  return { id, slug: id, name, logo_url: null, products, shop_categories, shop_follows: [] };
}
function mount(shops: Shop[], user?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      {shops.map((item) => (
        <ShopFeedCard
          key={item.id}
          shop={item}
          desktop={false}
          open={vi.fn()}
          user={user}
          returnTo="/"
          stripId={"strip-" + item.id}
        />
      ))}
    </QueryClientProvider>,
  );
}

it("filters two shop cards independently by the shop's own categories", () => {
  mount([
    shop("a", "Shop A", [
      product("a-bottle", "A bottle", "baby"),
      product("a-ball", "A ball", "toys"),
    ]),
    shop("b", "Shop B", [
      product("b-bottle", "B bottle", "baby"),
      product("b-ball", "B ball", "toys"),
    ]),
  ]);
  const cardA = screen.getByRole("heading", { name: "Shop A" }).closest("article")!;
  const cardB = screen.getByRole("heading", { name: "Shop B" }).closest("article")!;
  fireEvent.click(within(cardA).getByRole("button", { name: "Baby care" }));
  expect(within(cardA).getByRole("button", { name: /A bottle/ })).toBeVisible();
  expect(within(cardA).queryByRole("button", { name: /A ball/ })).toBeNull();
  expect(within(cardB).getByRole("button", { name: /B bottle/ })).toBeVisible();
  expect(within(cardB).getByRole("button", { name: /B ball/ })).toBeVisible();
  expect(within(cardB).getByRole("button", { name: "Baby care" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  // The chip reads that shop's catalog by its own category, never the marketplace category.
  expect(requested).toHaveBeenCalledWith("shop_id", "a");
  expect(requested).toHaveBeenCalledWith("shop_category_id", "baby");
  expect(requested).not.toHaveBeenCalledWith("shop_id", "b");
  fireEvent.click(within(cardA).getByRole("button", { name: "All" }));
  expect(within(cardA).getByRole("button", { name: /A ball/ })).toBeVisible();
  expect(within(cardB).getByRole("button", { name: /B ball/ })).toBeVisible();
});

it("hides the chip row when the shop has no own categories or the only chip equals All", () => {
  mount([
    shop("a", "Shop A", [product("a-bottle", "A bottle", "baby")], []),
    shop("b", "Shop B", [product("b-bottle", "B bottle", "baby")], [own[0]!]),
  ]);
  expect(screen.queryByRole("group", { name: "Shop categories" })).toBeNull();
  expect(screen.getByRole("button", { name: /A bottle/ })).toBeVisible();
});

it("shows Follow with a plus, Following with a check, and a Chat button for that exact shop", () => {
  mount([shop("a", "Shop A", [])], "user-1");
  const card = screen.getByRole("heading", { name: "Shop A" }).closest("article")!;
  const follow = within(card).getByRole("button", { name: "Follow" });
  expect(follow).toHaveAttribute("aria-pressed", "false");
  expect(follow).not.toHaveTextContent("Follow");
  expect(follow.querySelector("svg")).toBeTruthy();
  const visit = within(card).getByRole("link", { name: "Visit shop" });
  expect(visit).not.toHaveTextContent("Visit shop");
  expect(visit).toHaveAttribute("href", "/shops/$slug");
  const chat = within(card).getByRole("button", { name: "Chat with shop" });
  expect(chat.compareDocumentPosition(visit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(chat).toHaveAttribute("data-shop", "a");
  expect(chat).toHaveAttribute("data-return", "/shops/a");
  expect(follow.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
