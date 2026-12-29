import { act, render, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, it, vi, expect } from "vitest";
import { PageShell as Shell } from "@/components/site/shell";
import { useStartupHome } from "@/hooks/use-startup-home";
import { translate, type Lang } from "@/lib/i18n/dict";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  path: "/",
  search: {} as Record<string, string>,
  rolesFailed: false,
  landing: vi.fn(),
  authReady: false,
  rolesReady: false,
  roles: [] as string[],
  session: null as null | { user: { id: string } },
  lang: "my" as Lang,
  nav: vi.fn(),
  market: vi.fn(),
  staff: {} as { waiting?: boolean; destination?: string; failed?: boolean },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  // During Back the header sees the Shops URL before the Home outlet is matched.
  getRouteApi: () => ({
    useNavigate: () => state.nav,
    useSearch: () => {
      throw new Error("No active Home match yet");
    },
  }),
  useNavigate: () => state.nav,
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: state.path, search: state.search } }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    ...state,
    cart: [],
    t: (key: Parameters<typeof translate>[1]) => translate(state.lang, key),
  }),
}));
vi.mock("@/lib/wishlist", () => ({
  useWishlistIds: () => {
    state.market();
    return {};
  },
}));
vi.mock("@/lib/staff-access", () => ({
  useStaffLanding: (account?: string) => {
    if (!account) return {};
    state.landing(account);
    return state.staff;
  },
  useStaffShops: () => ({ data: [] }),
}));
vi.mock("@/lib/notify", () => ({ useUnreadCounts: () => ({}) }));
vi.mock("@/components/site/home-search", () => ({
  HomeCatalogFilter: () => null,
  MobileHomeSearch: () => null,
}));
vi.mock("@/components/site/bits", () => ({ Logo: () => <span>Bago Market</span> }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: [] }),
}));
vi.mock("@/components/site/scoped-search", () => ({ ScopedSearch: () => null }));
vi.mock("@/components/site/focus-header", () => ({ focusKindFor: () => undefined }));

function PageShell({ children }: { children: ReactNode }) {
  const startupHome = useStartupHome();
  if (state.path.startsWith("/staff/")) return <div>Staff</div>;
  return <Shell startupHome={startupHome}>{children}</Shell>;
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.assign(state, {
    path: "/",
    search: {},
    authReady: true,
    rolesReady: true,
    rolesFailed: false,
    session: { user: { id: "person" } },
    roles: ["customer"],
    lang: "en",
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  state.staff = {};
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it.each(["my", "en"] as const)(
  "never mounts Marketplace while restoring merchant or signing in (%s)",
  (lang) => {
    Object.assign(state, {
      authReady: false,
      rolesReady: false,
      session: null,
      lang,
      roles: [],
      path: "/",
    });
    const feed = vi.fn(() => <div>Feed</div>);
    const Feed = feed;
    const frame = () => (
      <PageShell>
        <Feed />
      </PageShell>
    );
    const v = render(frame());
    expect(screen.getByRole("status")).toHaveTextContent(translate(lang, "common.loading"));
    state.session = { user: { id: "owner" } };
    state.authReady = true;
    v.rerender(frame());
    state.rolesReady = true;
    state.roles = ["merchant"];
    v.rerender(frame());
    expect(state.nav).toHaveBeenCalledWith({ to: "/merchant", search: {}, replace: true });
    expect(feed).not.toHaveBeenCalled();
    for (const path of ["/auth", "/merchant"]) {
      state.path = path;
      state.rolesReady = false;
      v.rerender(<PageShell>Signing in</PageShell>);
      state.rolesReady = true;
      v.rerender(<PageShell>Shop</PageShell>);
    }
    expect(state.market).not.toHaveBeenCalled();
    expect(document.querySelector('a[href="/merchant/account"]')).toBeTruthy();
    sessionStorage.setItem("bm-owner-landed", "owner");
    state.path = "/";
    v.rerender(frame());
    expect(screen.getByText("Feed")).toBeVisible();
    expect(state.nav).toHaveBeenCalledTimes(1);
    state.session = null;
    state.roles = [];
    v.rerender(frame());
    expect(screen.getByText("Feed")).toBeVisible();
  },
);

it("does not mount Marketplace while checking or redirecting staff", () => {
  Object.assign(state, {
    path: "/",
    authReady: true,
    rolesReady: true,
    roles: [],
    session: { user: { id: "person" } },
    staff: { waiting: true },
  });
  const Feed = vi.fn(() => <div>Market</div>);
  const frame = () => (
    <PageShell>
      <Feed />
    </PageShell>
  );
  const ui = render(frame());
  expect(state.nav).not.toHaveBeenCalled();
  state.staff = { destination: "/staff/choose" };
  ui.rerender(frame());
  expect(state.nav).toHaveBeenCalledWith({ href: "/staff/choose", replace: true });
  expect(Feed).not.toHaveBeenCalled();
  expect(state.market).not.toHaveBeenCalled();
});

it("restores Shops search before its route match without rewriting the address", () => {
  vi.useFakeTimers();
  state.search = { tab: "shops", q: "tea", cat: "00000000-0000-4000-8000-000000000001" };
  render(<PageShell>Results</PageShell>);
  expect(screen.getAllByDisplayValue("tea")).toHaveLength(2);
  act(() => vi.advanceTimersByTime(300));
  expect(state.nav).not.toHaveBeenCalled();
});

it.each(["customer", "merchant", "staff", "admin"])(
  "keeps a fresh %s tab in Marketplace through Shops, logo, Back and reload",
  (role) => {
    state.roles = [role === "staff" ? "customer" : role];
    if (role === "staff") state.staff = { destination: "/staff/workspace/demo" };
    state.search = { tab: "shops" };
    const frame = <PageShell>Marketplace content</PageShell>;
    const ui = render(frame);
    expect(sessionStorage.getItem("bm-owner-landed")).toBe("person");
    for (const tab of ["", "shops", "featured", "following", ""]) {
      state.search = tab ? { tab } : {};
      ui.rerender(<PageShell>Marketplace content</PageShell>);
      expect(screen.getByText("Marketplace content")).toBeVisible();
    }
    ui.unmount();
    render(frame);
    expect(screen.getByText("Marketplace content")).toBeVisible();
    expect(state.landing).not.toHaveBeenCalled();
    expect(state.nav).not.toHaveBeenCalled();
  },
);

it.each([
  "/?tab=shops",
  "/?tab=discover",
  "/?category=food",
  "/?q=rice",
  "/?view=legacy",
  "/?cat=00000000-0000-4000-8000-000000000001",
  "/categories",
  "/shops/demo",
  "/p/example",
  "/staff/workspace/demo",
])("does not restart landing if %s returns Home before session restoration", (url) => {
  const entry = new URL(url, "https://fixture.invalid");
  state.path = entry.pathname;
  state.search = Object.fromEntries(entry.searchParams);
  state.session = null;
  state.authReady = false;
  const ui = render(<PageShell>First</PageShell>);
  state.path = "/";
  state.search = {};
  ui.rerender(<PageShell>Home content</PageShell>);
  state.authReady = true;
  state.session = { user: { id: "person" } };
  state.staff = { waiting: true };
  ui.rerender(<PageShell>Home content</PageShell>);
  expect(screen.getByText("Home content")).toBeVisible();
  expect(state.landing).not.toHaveBeenCalled();
  expect(state.nav).not.toHaveBeenCalled();
});

it("ignores a late Staff result after entering Shops and returning Home", () => {
  state.staff = { waiting: true };
  const ui = render(<PageShell>Start</PageShell>);
  expect(state.landing).toHaveBeenCalledWith("person");
  state.search = { tab: "shops" };
  ui.rerender(<PageShell>Shops content</PageShell>);
  state.search = {};
  state.staff = { destination: "/staff/workspace/demo" };
  ui.rerender(<PageShell>Home content</PageShell>);
  expect(screen.getByText("Home content")).toBeVisible();
  expect(state.nav).not.toHaveBeenCalled();
});

it("never uses another account's marker or falls back to My Shop on failed access", () => {
  sessionStorage.setItem("bm-owner-landed", "other");
  state.roles = ["merchant"];
  state.staff = { failed: true };
  render(<PageShell>Home content</PageShell>);
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.queryByText("Home content")).toBeNull();
  expect(state.nav).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("bm-owner-landed")).toBe("other");
});

it("bounds a stalled redirect without leaving Shops in the failed state", () => {
  vi.useFakeTimers();
  state.roles = ["merchant"];
  state.nav.mockReturnValueOnce(new Promise(() => {}));
  const ui = render(<PageShell>Start</PageShell>);
  act(() => vi.advanceTimersByTime(15000));
  expect(screen.getByRole("alert")).toBeVisible();
  expect(sessionStorage.getItem("bm-owner-landed")).toBeNull();
  state.search = { tab: "shops" };
  ui.rerender(<PageShell>Shops content</PageShell>);
  expect(screen.getByText("Shops content")).toBeVisible();
  state.rolesFailed = true;
  ui.rerender(<PageShell>Shops content</PageShell>);
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.queryByText("Shops content")).toBeNull();
});
