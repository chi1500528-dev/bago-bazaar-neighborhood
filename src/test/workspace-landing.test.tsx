import { render, cleanup, screen } from "@testing-library/react";
import { afterEach, it, vi, expect } from "vitest";
import { PageShell } from "@/components/site/shell";
import { translate, type Lang } from "@/lib/i18n/dict";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  path: "/",
  authReady: false,
  rolesReady: false,
  roles: [] as string[],
  session: null as null | { user: { id: string } },
  lang: "my" as Lang,
  nav: vi.fn(),
  market: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useNavigate: () => state.nav,
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: state.path, search: {} } }),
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
vi.mock("@/lib/notify", () => ({ useUnreadCounts: () => ({}) }));
vi.mock("@/components/site/home-search", () => ({
  HomeCatalogFilter: () => null,
  MobileHomeSearch: () => null,
}));
vi.mock("@/components/site/bits", () => ({ Logo: () => <span>Bago Market</span> }));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it.each(["my", "en"] as const)(
  "never mounts Marketplace while restoring merchant or signing in (%s)",
  (lang) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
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
