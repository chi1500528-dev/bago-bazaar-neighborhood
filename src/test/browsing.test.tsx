import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const catalog = vi.hoisted(() => ({
  range: vi.fn(),
  shops: vi.fn(),
  filters: vi.fn(),
  order: vi.fn(),
  search: vi.fn(),
  lower: vi.fn(),
  upper: vi.fn(),
  included: vi.fn(),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    township: "saved-township-preserve",
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
    pick: (_my: string, en: string) => en,
  }),
}));
vi.mock("@/lib/queries", () => ({
  PRODUCT_FIELDS: "id",
  SHOP_FIELDS: "id",
  categoriesQuery: { queryKey: ["categories"], queryFn: async () => [] },
  categoryShopsQuery: (id: string) => ({
    queryKey: ["category-shops", id],
    queryFn: async () => [],
  }),
  warm: (queries: Promise<unknown>[]) => Promise.all(queries),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let range: [number, number] = [0, 11];
      let countOnly = false;
      const builder = {
        select: (_fields: string, options?: { head?: boolean }) => { countOnly = !!options?.head; return builder; },
        eq: (field: string, value: unknown) => {
          catalog.filters(field, value);
          return builder;
        },
        order: (field: string, options: unknown) => {
          catalog.order(field, options);
          return builder;
        },
        or: (value: string) => {
          for (const bound of value.matchAll(/sale_price\.(gte|lte)\.(\d+)/g)) {
            (bound[1] === "gte" ? catalog.lower : catalog.upper)("price", Number(bound[2]));
          }
          if (value.includes("name.ilike")) catalog.search(value);
          return builder;
        },
        gte: (field: string, value: unknown) => {
          catalog.lower(field, value);
          return builder;
        },
        lte: (field: string, value: unknown) => {
          catalog.upper(field, value);
          return builder;
        },
        gt: () => builder,
        in: (field: string, values: string[]) => {
          catalog.included(field, values);
          return builder;
        },
        limit: async () => ({ data: catalog.shops() ?? [], error: null }),
        range: (start: number, end: number) => {
          range = [start, end];
          return builder;
        },
        abortSignal: () => countOnly ? Promise.resolve({ data: null, count: 0, error: null }) : catalog.range(...range),
      };
      return builder;
    },
  },
}));
vi.mock("@/components/site/shop-search-row", () => ({ ShopSearchRow: ({ shop }: { shop: { name: string } }) => <span>{shop.name}</span> }));
vi.mock("@/components/site/cards", () => ({
  useAddToCart: () => ({ add: vi.fn(), dialog: null }),
  ShopCard: ({ s }: { s: { name: string } }) => <span>{s.name}</span>,
  ProductCard: ({ p }: { p: { name: string } }) => <span>{p.name}</span>,
}));
vi.mock("@/components/site/scroll-rail", () => ({
  ScrollRail: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/bits", () => ({
  EmptyState: ({ text, action }: { text: string; action?: ReactNode }) => (
    <div>
      {text}
      {action}
    </div>
  ),
  ErrorBox: () => null,
  CategoryIcon: () => null,
  MediaImg: () => null,
  LoadingGrid: () => null,
  Section: ({
    children,
    action,
    title,
  }: {
    children: ReactNode;
    action?: ReactNode;
    title?: string;
  }) => (
    <section aria-label={title}>
      {action}
      {children}
    </section>
  ),
}));

import { ProductBrowser } from "@/components/site/browser";
import { MobileHomeSearch } from "@/components/site/home-search";
import { Route as CategoryRoute } from "@/routes/c.$slug";
import { Route as SearchRoute } from "@/routes/search";

it("sends old category links to the redesigned Categories page with the category kept", async () => {
  const root = createRootRoute();
  const categories = createRoute({
    getParentRoute: () => root,
    path: "/categories",
    validateSearch: (search: Record<string, unknown>) => search,
    component: () => <p>Categories page</p>,
  });
  const options = {
    ...CategoryRoute.options,
    id: "/c/$slug",
    path: "/c/$slug",
    getParentRoute: () => root,
  };
  const router = createRouter({
    routeTree: root.addChildren([CategoryRoute.update(options), categories]),
    history: createMemoryHistory({ initialEntries: ["/c/kitchen"] }),
  });
  render(<RouterProvider router={router} />);
  // The old screen never renders, for a main category or a subcategory bookmark.
  expect(await screen.findByText("Categories page")).toBeVisible();
  expect(router.state.location.pathname).toBe("/categories");
  expect(router.state.location.search).toEqual({ category: "kitchen" });
  await act(() => router.navigate({ to: "/c/$slug", params: { slug: "cookware" } }));
  expect(router.state.location.pathname).toBe("/categories");
  expect(router.state.location.search).toEqual({ category: "cookware" });
});

async function chooseSort(sort: HTMLElement, name: string) {
  // jsdom lacks the pointer and scrolling APIs used by Radix Select.
  const proto = HTMLElement.prototype;
  proto.hasPointerCapture ??= () => false;
  proto.scrollIntoView ??= () => {};
  fireEvent.keyDown(sort, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name }));
}

it("restores the catalog sort, query and applied filter after Back", async () => {
  catalog.range.mockResolvedValue({ data: [], error: null });
  const root = createRootRoute();
  const detail = createRoute({ getParentRoute: () => root, path: "/about" });
  const options = {
    ...SearchRoute.options,
    id: "/search",
    path: "/search",
    getParentRoute: () => root,
  };
  const router = createRouter({
    routeTree: root.addChildren([SearchRoute.update(options), detail]),
    history: createMemoryHistory({ initialEntries: ['/search?q=kettle&filters={"max":"90000"}'] }),
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const sortLabel = translate("en", "filter.sort");
  const sort = await screen.findByRole("combobox", { name: sortLabel });
  sort.focus();
  await chooseSort(sort, "Price: low to high");
  await waitFor(() => expect(catalog.order).toHaveBeenCalledWith("price", { ascending: true }));
  expect(sort).toHaveFocus();
  await act(() => router.navigate({ to: "/about" }));
  act(() => router.history.back());
  expect(await screen.findByRole("combobox", { name: sortLabel })).toHaveTextContent(
    "Price: low to high",
  );
  expect(screen.getByRole("searchbox")).toHaveValue("kettle");
  expect(screen.getByRole("button", { name: "Remove filter: Max: 90000" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Remove filter: Max: 90000" }));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Remove filter: Max: 90000" })).toBeNull(),
  );
  expect(screen.getByRole("combobox", { name: sortLabel })).toHaveTextContent("Price: low to high");
  qc.clear();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("preserves real Discover More pagination, appending the next range with public visibility filters", async () => {
  const first = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Existing ${i}` }));
  catalog.range.mockResolvedValueOnce({ data: first, error: null }).mockResolvedValueOnce({
    data: [{ id: "12", name: "Next catalog item" }],
    error: null,
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProductBrowser />
    </QueryClientProvider>,
  );
  await screen.findByText("Existing 0");
  fireEvent.click(screen.getByRole("button", { name: translate("en", "common.more") }));
  await screen.findByText("Next catalog item");
  expect(screen.getByText("Existing 0")).toBeVisible();
  expect(catalog.range).toHaveBeenNthCalledWith(1, 0, 11);
  expect(catalog.range).toHaveBeenNthCalledWith(2, 12, 23);
  expect(catalog.filters).toHaveBeenCalledWith("is_active", true);
  expect(catalog.filters).toHaveBeenCalledWith("shops.status", "approved");
  expect(catalog.filters).toHaveBeenCalledWith("shops.is_active", true);
  expect(catalog.filters).not.toHaveBeenCalledWith("shops.township_id", expect.anything());
  expect(catalog.order).toHaveBeenCalledWith("id", { ascending: true });
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: translate("en", "common.more") })).toBeNull(),
  );
  qc.clear();
});

it("browses shop products beyond 60 with scoped server pagination and no repeated IDs", async () => {
  catalog.range.mockImplementation(async (start: number, end: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(end + 1, 73) - start) }, (_, i) => ({
      id: String(start + i),
      name: `Shop item ${start + i}`,
    })),
    error: null,
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProductBrowser
        shopId="real-shop"
        shopCategories={[{ id: "real-category", name: "Real category" }]}
      />
    </QueryClientProvider>,
  );
  await screen.findByText("Shop item 0");
  for (let page = 1; page <= 6; page++) {
    fireEvent.click(screen.getByRole("button", { name: translate("en", "common.more") }));
    await screen.findByText(`Shop item ${page * 12}`);
  }
  expect(screen.getAllByText("Shop item 0")).toHaveLength(1);
  expect(catalog.range).toHaveBeenCalledWith(60, 71);
  expect(catalog.range).toHaveBeenCalledWith(72, 83);
  expect(catalog.filters).toHaveBeenCalledWith("shop_id", "real-shop");
  // The shop page picks a category with its button row; there is no side filter card.
  expect(screen.queryByRole("combobox", { name: translate("en", "filter.category") })).toBeNull();
  expect(screen.getAllByRole("button", { name: translate("en", "filter.title") })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Real category" }));
  await waitFor(() =>
    expect(catalog.filters).toHaveBeenCalledWith("shop_category_id", "real-category"),
  );
  expect(screen.getByRole("button", { name: "Real category" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: translate("en", "shop.all") }));
  expect(screen.getByRole("button", { name: "Real category" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await chooseSort(screen.getByRole("combobox", { name: translate("en", "filter.sort") }), "Price: low to high");
  await waitFor(() => expect(catalog.order).toHaveBeenCalledWith("price", { ascending: true }));
  qc.clear();
});

it("mobile draft filters apply only on confirmation, with Clear All remaining cancellable", async () => {
  catalog.range.mockResolvedValue({ data: [], error: null });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProductBrowser />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(catalog.range).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: translate("en", "filter.title") }));
  let sheet = within(screen.getByRole("dialog"));
  fireEvent.change(sheet.getByRole("textbox", { name: translate("en", "filter.min") }), {
    target: { value: "500" },
  });
  expect(catalog.lower).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(catalog.lower).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: translate("en", "filter.title") }));
  sheet = within(screen.getByRole("dialog"));
  expect(sheet.getByRole("textbox", { name: translate("en", "filter.min") })).toHaveValue("");
  fireEvent.change(sheet.getByRole("textbox", { name: translate("en", "filter.min") }), {
    target: { value: "900" },
  });
  fireEvent.click(sheet.getByRole("button", { name: translate("en", "filter.apply") }));
  await waitFor(() => expect(catalog.lower).toHaveBeenCalledWith("price", 900));
  fireEvent.click(screen.getByRole("button", { name: /Filter products/ }));
  sheet = within(screen.getByRole("dialog"));
  fireEvent.click(sheet.getByRole("button", { name: translate("en", "filter.clear") }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("textbox", { name: translate("en", "filter.min") })).toHaveValue("900");
  qc.clear();
});

it("opens catalog results from Home with or without a query and clears only applied filters", async () => {
  catalog.range
    .mockResolvedValueOnce({ data: [{ id: "1", name: "Lower-priced result" }], error: null })
    .mockResolvedValueOnce({ data: [{ id: "2", name: "Filtered kettle" }], error: null })
    .mockResolvedValueOnce({ data: [{ id: "2", name: "Filtered kettle" }], error: null })
    .mockResolvedValueOnce({ data: [{ id: "3", name: "Other kettle" }], error: null });
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: MobileHomeSearch });
  const searchOptions = {
    ...SearchRoute.options,
    id: "/search",
    path: "/search",
    getParentRoute: () => root,
  };
  const router = createRouter({
    routeTree: root.addChildren([home, SearchRoute.update(searchOptions)]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  const openFilters = async () => {
    const search = await screen.findByRole("searchbox");
    fireEvent.click(within(search.parentElement!).getByRole("button", { name: "Filter products" }));
    return within(await screen.findByRole("dialog", { name: "Filter products" }));
  };
  const apply = (sheet: Awaited<ReturnType<typeof openFilters>>) =>
    fireEvent.click(sheet.getByRole("button", { name: "Apply filters" }));
  const dismiss = async () => {
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };

  let sheet = await openFilters();
  fireEvent.change(sheet.getByRole("textbox", { name: "Max" }), { target: { value: "100" } });
  apply(sheet);
  expect(await screen.findByText("Lower-priced result")).toBeVisible();
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(catalog.upper).toHaveBeenCalledWith("price", 100);
  expect(catalog.search).not.toHaveBeenCalled();

  await act(() => router.navigate({ to: "/" }));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "kettle" } });
  sheet = await openFilters();
  fireEvent.change(sheet.getByRole("textbox", { name: "Min" }), { target: { value: "900" } });
  await dismiss();
  expect(screen.getByRole("searchbox")).toHaveValue("kettle");
  expect(catalog.lower).not.toHaveBeenCalled();
  expect(router.state.location.pathname).toBe("/");

  sheet = await openFilters();
  expect(sheet.getByRole("textbox", { name: "Min" })).toHaveValue("");
  fireEvent.change(sheet.getByRole("textbox", { name: "Min" }), { target: { value: "500" } });
  apply(sheet);
  expect(await screen.findByText("Filtered kettle")).toBeVisible();
  expect(screen.getByRole("searchbox")).toHaveValue("kettle");
  expect(catalog.lower).toHaveBeenCalledWith("price", 500);
  expect(catalog.search).toHaveBeenCalledWith(
    "and(or(name.ilike.%kettle%,description.ilike.%kettle%),or(sale_price.gte.500,and(sale_price.is.null,price.gte.500)))",
  );

  await chooseSort(screen.getByRole("combobox", { name: "Sort" }), "Price: high to low");
  await waitFor(() => expect(router.state.location.search).toMatchObject({ sort: "price_desc" }));
  expect(await screen.findByText("Filtered kettle")).toBeVisible();

  sheet = await openFilters();
  fireEvent.click(sheet.getByRole("button", { name: "Clear all" }));
  await dismiss();
  expect(screen.getByText("Filtered kettle")).toBeVisible();
  expect(screen.getByRole("button", { name: "Remove filter: Min: 500" })).toBeVisible();
  expect(screen.getByRole("searchbox")).toHaveValue("kettle");
  expect(router.state.location.search).toMatchObject({ q: "kettle", sort: "price_desc" });

  sheet = await openFilters();
  fireEvent.click(sheet.getByRole("button", { name: "Clear all" }));
  catalog.search.mockClear();
  catalog.lower.mockClear();
  apply(sheet);
  expect(await screen.findByText("Other kettle")).toBeVisible();
  expect(screen.getByRole("searchbox")).toHaveValue("kettle");
  expect(screen.queryByRole("button", { name: "Remove filter: Min: 500" })).toBeNull();
  expect(catalog.search).toHaveBeenCalledWith(
    "and(or(name.ilike.%kettle%,description.ilike.%kettle%))",
  );
  expect(catalog.lower).not.toHaveBeenCalled();
  qc.clear();
});

it("keeps matching shops above products and clears applied filters without losing the query", async () => {
  catalog.shops.mockReturnValue([{ id: "shop", name: "Pantry Shop" }]);
  catalog.range.mockResolvedValue({ data: [{ id: "p", name: "Pantry item" }], error: null });
  const root = createRootRoute();
  const options = {
    ...SearchRoute.options,
    id: "/search",
    path: "/search",
    getParentRoute: () => root,
  };
  const search = SearchRoute.update(options);
  const router = createRouter({
    routeTree: root.addChildren([search]),
    history: createMemoryHistory({ initialEntries: ["/search?q=Pantry"] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const order = () => screen.getAllByRole("region").map((el) => el.getAttribute("aria-label")?.replace(/ \(\d+\)$/, ""));
  await screen.findByText("Pantry Shop");
  expect(order()).toEqual(["Shops", "Products"]);
  fireEvent.click(screen.getByRole("button", { name: "Filter products" }));
  const sheet = within(await screen.findByRole("dialog"));
  fireEvent.click(sheet.getByRole("checkbox"));
  fireEvent.click(sheet.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Remove filter: In stock only" })).toBeVisible());
  expect(order()).toEqual(["Shops", "Products"]);
  fireEvent.click(screen.getByRole("button", { name: "Remove filter: In stock only" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Remove filter: In stock only" })).toBeNull());
  await waitFor(() => expect(order()).toEqual(["Shops", "Products"]));
  expect(screen.getByRole("searchbox")).toHaveValue("Pantry");
  client.clear();
  catalog.shops.mockReset();
});
