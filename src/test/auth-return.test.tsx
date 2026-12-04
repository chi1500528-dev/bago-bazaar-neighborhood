import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";
import { authReturnPath } from "@/lib/domain/auth-return";

vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    authReady: true,
    session: null,
    roles: [],
    t: (key: Parameters<typeof translate>[1]) => translate("en", key),
  }),
}));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useRouterState: ({ select }: { select: (state: { location: { href: string } }) => unknown }) =>
    select({ location: { href: "/merchant?tab=shop" } }),
  Link: ({
    to,
    search,
    children,
  }: {
    to: string;
    search?: Record<string, string>;
    children: ReactNode;
  }) => <a href={search ? to + "?" + new URLSearchParams(search).toString() : to}>{children}</a>,
}));

import { RequireAuth } from "@/components/site/shell";

it("carries the merchant destination into sign-in", () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { queryFn: async () => [] } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RequireAuth>Private shop</RequireAuth>
    </QueryClientProvider>,
  );
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: "Sign in" });
  expect(new URL(link.href).searchParams.get("returnTo")).toBe("/merchant?tab=shop");
});

it("accepts guarded account destinations with query and fragment", () => {
  expect(authReturnPath("/checkout#payment")).toBe("/checkout#payment");
  expect(authReturnPath("/merchant?tab=shop")).toBe("/merchant?tab=shop");
  expect(authReturnPath("/orders/20300000-0000-4000-8000-000000000001")).toBe(
    "/orders/20300000-0000-4000-8000-000000000001",
  );
});

it.each([
  "//another.site",
  "/\\another.site",
  "/%2f%2fanother.site",
  "/auth",
  "/api/public/sb/rest/v1/shops",
  "https://another.site",
  5,
])("rejects unsuitable destinations (%s)", (destination) =>
  expect(authReturnPath(destination)).toBeUndefined(),
);
