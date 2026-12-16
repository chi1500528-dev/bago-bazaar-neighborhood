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
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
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
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));

afterEach(cleanup);

const categories = [
  { id: "fashion", parent_id: null, name_my: "အဝတ်အထည်", name_en: "Fashion" },
  { id: "men", parent_id: "fashion", name_my: "အမျိုးသားဝတ်", name_en: "Men's Clothing" },
  { id: "women", parent_id: "fashion", name_my: "အမျိုးသမီးဝတ်", name_en: "Women's Clothing" },
];
function product(id: string, name: string, category_id: string): Tile {
  return {
    id,
    shop_id: id.startsWith("a") ? "a" : "b",
    name,
    images: [id + ".webp"],
    price: 1000,
    sale_price: null,
    stock: 4,
    category_id,
  };
}
function shop(id: string, name: string, products: Tile[]): Shop {
  return { id, slug: id, name, logo_url: null, products, shop_follows: [] };
}
function mount(shops: Shop[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      {shops.map((item) => (
        <ShopFeedCard
          key={item.id}
          shop={item}
          categories={categories}
          desktop={false}
          open={vi.fn()}
          user={undefined}
          returnTo="/"
          stripId={"strip-" + item.id}
        />
      ))}
    </QueryClientProvider>,
  );
}

it("filters two shop cards independently and local All restores only that card", () => {
  mount([
    shop("a", "Shop A", [product("a-shirt", "A shirt", "men"), product("a-dress", "A dress", "women")]),
    shop("b", "Shop B", [product("b-shirt", "B shirt", "men"), product("b-dress", "B dress", "women")]),
  ]);
  const cardA = screen.getByRole("heading", { name: "Shop A" }).closest("article")!;
  const cardB = screen.getByRole("heading", { name: "Shop B" }).closest("article")!;
  fireEvent.click(within(cardA).getByRole("button", { name: "Men's Clothing" }));
  expect(within(cardA).getByRole("button", { name: /A shirt/ })).toBeVisible();
  expect(within(cardA).queryByRole("button", { name: /A dress/ })).toBeNull();
  expect(within(cardB).getByRole("button", { name: /B shirt/ })).toBeVisible();
  expect(within(cardB).getByRole("button", { name: /B dress/ })).toBeVisible();
  expect(within(cardB).getByRole("button", { name: "Men's Clothing" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  fireEvent.click(within(cardA).getByRole("button", { name: "All" }));
  expect(within(cardA).getByRole("button", { name: /A dress/ })).toBeVisible();
  expect(within(cardB).getByRole("button", { name: /B dress/ })).toBeVisible();
});

it("hides chips when a card has only one useful category choice", () => {
  mount([shop("a", "Shop A", [product("a-shirt", "A shirt", "men")])]);
  expect(screen.queryByRole("group", { name: "Shop categories" })).toBeNull();
  expect(screen.getByRole("button", { name: /A shirt/ })).toBeVisible();
});
