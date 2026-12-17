import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileShortcuts } from "@/components/site/mobile-shortcuts";
import { translate, type TKey } from "@/lib/i18n/dict";

const state = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  ids: { isSuccess: false, data: undefined as Set<string> | undefined },
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({ session: state.session, t: (key: TKey) => translate("en", key) }),
}));
vi.mock("@/lib/wishlist", () => ({ useWishlistIds: () => state.ids }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: { children: ReactNode; "aria-label"?: string }) => (
    <a href="#" aria-label={rest["aria-label"]}>{children}</a>
  ),
}));

afterEach(cleanup);
const badge = () => screen.queryByTestId("saved-count");

it("shows the Saved count only for a signed-in account with loaded, non-zero saved products", () => {
  // Guest, even if a stale list is around.
  state.session = null;
  state.ids = { isSuccess: true, data: new Set(["a"]) };
  render(<MobileShortcuts selected="discover" />);
  expect(badge()).toBeNull();
  cleanup();
  // Signed in, still loading.
  state.session = { user: { id: "u" } };
  state.ids = { isSuccess: false, data: undefined };
  render(<MobileShortcuts selected="discover" />);
  expect(badge()).toBeNull();
  cleanup();
  // Loaded but empty.
  state.ids = { isSuccess: true, data: new Set() };
  render(<MobileShortcuts selected="discover" />);
  expect(badge()).toBeNull();
  cleanup();
  // Unique products are counted once.
  state.ids = { isSuccess: true, data: new Set(["a", "b", "a"]) };
  render(<MobileShortcuts selected="saved" />);
  expect(badge()).toHaveTextContent("2");
  expect(screen.getByRole("link", { name: "Saved · 2" })).toBeInTheDocument();
});
