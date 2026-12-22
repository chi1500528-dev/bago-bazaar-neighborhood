import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { it, expect, afterEach, vi } from "vitest";
import { translate, type TKey } from "@/lib/i18n/dict";
import { authReturnPath } from "@/lib/domain/auth-return";
import { feedSearch } from "@/lib/domain/mobile-home";
import { DesktopHome, MobileHome } from "@/components/site/mobile-home";
import { Promotions } from "@/components/site/admin-content";

const state = vi.hoisted(() => ({
  uid: "a",
  lang: "en" as "en" | "my",
  from: vi.fn(),
  navigate: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    authReady: true,
    session: { user: { id: state.uid } },
    lang: state.lang,
    t: (key: TKey) => translate(state.lang, key),
    pick: (my: string, en: string) => (state.lang === "my" ? my : en),
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: () => false,
  useRouter: () => ({}),
  useNavigate: () => state.navigate,
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/components/site/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/site/bits", () => ({
  MediaImg: ({ path }: { path: string }) => <img alt="" src={path} />,
  EmptyState: ({ text }: { text: string }) => <p>{text}</p>,
  ErrorBox: () => <p>Error</p>,
}));
vi.mock("@/components/site/cards", () => ({
  useAddToCart: () => ({}),
  ProductCard: ({ p }: { p: { name: string } }) => <div>{p.name}</div>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: state.from, storage: { from: () => ({ upload: state.upload }) } },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function mount(child: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{child}</QueryClientProvider>);
}
it("restricts Home return paths and paired product and shop identifiers", () => {
  expect(feedSearch({ tab: "featured" })).toEqual({ tab: "featured" });
  expect(authReturnPath("/?tab=featured")).toBe("/?tab=featured");
  expect(authReturnPath("/?tab=saved")).toBe("/?tab=saved");
  expect(authReturnPath("/?tab=following&redirect=evil")).toBeUndefined();
  expect(feedSearch({ view: "bogus", tab: "invalid" })).toEqual({});
});
it.each([
  ["my", "mobile"],
  ["en", "mobile"],
  ["my", "desktop"],
  ["en", "desktop"],
] as const)(
  "persists follows per account and separates the heart from Quick View in %s on %s",
  async (lang, layout) => {
    const Home = layout === "desktop" ? DesktopHome : MobileHome;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    state.lang = lang;
    state.uid = "a";
    const t = (key: TKey) => translate(lang, key);
    const followed = new Set<string>();
    const saved = new Set<string>();
    const product = {
      id: "item",
      shop_id: "shop",
      name: "Tea",
      images: ["tea"],
      price: 800,
      sale_price: 600,
    };
    let fail = true;
    state.from.mockImplementation((table: string) => {
      const uid = state.uid;
      let remove = false,
        fields = "";
      const b = {
        select: (value: string) => {
          fields = value;
          return b;
        },
        eq: () => b,
        order: () => b,
        limit: () => b,
        range: () => b,
        delete: () => {
          remove = true;
          return b;
        },
        insert: () => b,
        single: async () => {
          if (fail) {
            fail = false;
            return { error: true };
          }
          if (remove) followed.delete(uid);
          else followed.add(uid);
          return { error: null };
        },
        abortSignal: async () => ({
          data:
            fields.includes("shop_follows!inner") && !followed.has(uid)
              ? []
              : [
                  {
                    id: "shop",
                    name: "Leaf",
                    slug: "leaf",
                    products: [product],
                    shop_follows: followed.has(uid) ? [{ shop_id: "shop" }] : [],
                  },
                ],
        }),
        then: (resolve: (v: unknown) => void) => {
          if (!fields) {
            if (remove) saved.delete(uid);
            else saved.add(uid);
          }
          resolve({ data: saved.has(uid) ? [{ product_id: "item", products: product }] : [] });
        },
      };
      return b;
    });
    const button = (key: TKey) => screen.findByRole("button", { name: t(key) });
    let page = mount(<Home tab="shops" />);
    const rows = screen.getAllByRole("navigation");
    // The four Home shortcut tabs are gone on every device; only the Shops directory row is left.
    expect(rows).toHaveLength(1);
    expect(rows.at(-1)?.textContent).toBe(
      t("feed.all") + t("feed.featured") + t("feed.following"),
    );
    fireEvent.click(await button("feed.follow"));
    // The tap shows straight away, with no dots, and rolls back when the save fails.
    expect(screen.getByRole("button", { name: t("feed.following") })).toBeEnabled();
    expect(screen.queryByText("…")).toBeNull();
    await waitFor(() => expect(fail).toBe(false));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: t("feed.follow") })).toBeEnabled(),
    );
    fireEvent.click(await button("feed.follow"));
    await button("feed.following");
    fireEvent.click(await button("wish.add"));
    await button("wish.remove");
    expect(state.navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Tea/ }));
    expect(state.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        search: { tab: "shops", view: "item", shop: "shop" },
        resetScroll: false,
      }),
    );
    page.unmount();
    page = mount(<Home tab="saved" />);
    await screen.findByText("Tea");
    page.unmount();
    state.uid = "b";
    page = mount(<Home tab="following" />);
    await screen.findByText(t("feed.empty"));
    state.uid = "a";
    page.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <Home tab="following" />
      </QueryClientProvider>,
    );
    fireEvent.click(await button("feed.following"));
    await screen.findByText(t("feed.empty"));
  },
);
it("previews the current banner, replaces only on success and restores the default after deleting the last promotion", async () => {
  state.lang = "en";
  let row: Record<string, unknown> | null = {
    id: "one",
    is_home_banner: true,
    is_active: true,
    title_my: "ဈေး",
    title_en: "Local",
    image_url: "@desktop",
    starts_at: "2026-01-01T00:00:00Z",
    link: "/?tab=shops",
  };
  state.from.mockImplementation(() => {
    let change: Record<string, unknown> | null = null,
      remove = false;
    const b = {
      select: () => b,
      eq: () => b,
      range: () => b,
      order: () => b,
      setHeader: () => b,
      maybeSingle: () => b,
      abortSignal: async () => ({ data: row ? [row] : [] }),
      update: (v: Record<string, unknown>) => {
        change = v;
        return b;
      },
      delete: () => {
        remove = true;
        return b;
      },
      then: (resolve: (v: unknown) => void) => {
        row = remove ? null : { ...row, ...change };
        resolve({ data: { id: "one" } });
      },
    };
    return b;
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal("createImageBitmap", async () => ({ close: () => {}, width: 100, height: 50 }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
  state.upload
    .mockResolvedValueOnce({ error: new Error("offline") })
    .mockResolvedValueOnce({ error: null });
  mount(<Promotions account="a" authorization="fixture" />);
  fireEvent.click(await screen.findByText("Edit"));
  const dialog = within(screen.getByRole("dialog"));
  const upload = () =>
    fireEvent.change(document.querySelector("input[type=file]")!, {
      target: { files: [new File(["test"], "art.png", { type: "image/png" })] },
    });
  upload();
  await waitFor(() => expect(state.upload).toHaveBeenCalledTimes(1));
  expect(row?.["image_url"]).toBe("@desktop");
  await waitFor(() => expect(dialog.getByText("Save")).toBeEnabled());
  upload();
  await waitFor(() => expect(state.upload).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(dialog.getByText("Save")).toBeEnabled());
  fireEvent.change(dialog.getByLabelText("Title (English)"), { target: { value: "New image" } });
  fireEvent.click(dialog.getByText("Save"));
  await waitFor(() =>
    expect(row).toMatchObject({
      title_en: "New image",
      image_url: expect.stringMatching(/^home-banners\/a\//),
    }),
  );
  expect(await screen.findByRole("heading", { name: "New image" })).toBeVisible();
  expect(document.querySelector(".centre-store")).toBeNull();
  fireEvent.click(await screen.findByText("Delete"));
  const confirm = within(screen.getByRole("alertdialog"));
  expect(confirm.getByText("Default banner · Shopping Centre")).toBeVisible();
  expect(row).not.toBeNull();
  fireEvent.click(confirm.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(row).toBeNull());
  await screen.findByText("Default banner · Shopping Centre");
  expect(document.querySelector(".centre-store")).toBeInTheDocument();
  vi.restoreAllMocks();
});

it("shows the default when no promotion is scheduled and loads bounded pages without duplicating the lookahead shop", async () => {
  state.lang = "en";
  const ranges = vi.fn(),
    limits = vi.fn();
  state.from.mockImplementation((table: string) => {
    let offset = 0;
    const b = {
      select: () => b,
      eq: () => b,
      lte: () => b,
      or: () => b,
      order: () => b,
      limit: (n: number, options: unknown) => {
        limits(n, options);
        return b;
      },
      range: (start: number, end: number) => {
        ranges(start, end);
        offset = start;
        return b;
      },
      abortSignal: () =>
        table === "shops"
          ? Promise.resolve({
              data: Array.from({ length: offset ? 1 : 7 }, (_, i) => ({
                name: "Shop " + (offset + i),
                id: String(offset + i),
                slug: String(offset + i),
                products: [],
              })),
            })
          : b,
      maybeSingle: async () => ({ data: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
    };
    return b;
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  // Home itself is product-first: the default banner, then categories, and no shop cards.
  const home = mount(<MobileHome />);
  expect(await screen.findByText("Explore shops")).toBeVisible();
  expect(document.querySelector(".centre-store")).toBeInTheDocument();
  expect(await screen.findByRole("heading", { level: 1, name: "Products" })).toBeVisible();
  expect(screen.queryByText("Shop 5")).toBeNull();
  home.unmount();
  ranges.mockClear();
  limits.mockClear();
  mount(<MobileHome tab="shops" />);
  await screen.findByText("Shop 5");
  expect(screen.queryByText("Shop 6")).toBeNull();
  fireEvent.click(screen.getByText("Load more"));
  await screen.findByText("Shop 6");
  expect(screen.getAllByRole("article")).toHaveLength(7);
  expect(ranges.mock.calls).toEqual([
    [0, 6],
    [6, 12],
  ]);
  expect(limits).toHaveBeenCalledWith(6, { referencedTable: "products" });
});

it.each(["my", "en"] as const)(
  "filters Featured before pagination and keeps its empty state in %s",
  async (lang) => {
    state.lang = lang;
    const t = (key: TKey) => translate(lang, key);
    const rows = [
      { name: "Selected", status: "approved", is_active: true, is_featured: true },
      { name: "Regular", status: "approved", is_active: true, is_featured: false },
      { name: "Inactive", status: "approved", is_active: false, is_featured: true },
      { name: "Pending", status: "pending", is_active: true, is_featured: true },
    ];
    state.from.mockImplementation(() => {
      let data = rows;
      const query = {
        select: () => query,
        order: () => query,
        limit: () => query,
        eq: (key: string, value: unknown) => {
          if (key in rows[0]!) data = data.filter((row) => row[key as keyof typeof row] === value);
          return query;
        },
        range: () => {
          expect(data.length).toBeLessThanOrEqual(1);
          return query;
        },
        abortSignal: async () => ({
          data: data.map((row) => ({ ...row, slug: "shop", id: "shop", products: [] })),
        }),
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return query;
    });
    const featured = mount(<DesktopHome tab="featured" />);
    await screen.findByText("Selected");
    expect(screen.getAllByRole("article")).toHaveLength(1);
    featured.unmount();
    rows.shift();
    mount(<MobileHome tab="featured" />);
    await screen.findByText(t("feed.no_featured"));
    expect(screen.getByText(t("feed.featured"))).toBeVisible();
    expect(screen.queryByRole("article")).toBeNull();
  },
);
