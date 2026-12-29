import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "@/lib/app-state";

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn((cb: (name: string, session: unknown) => void) => {
    cb("INITIAL_SESSION", null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/lib/roles", () => ({
  rolesQuery: () => ({ queryKey: ["roles"], enabled: false }),
}));

function restore() {
  const client = new QueryClient();
  return renderHook(useApp, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <AppProvider>{children}</AppProvider>
      </QueryClientProvider>
    ),
  });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

it("does not resolve as a guest when the SDK reports a null initial session after a refresh error", async () => {
  auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: new Error("offline") });
  const { result } = restore();
  await act(async () => {});
  expect(result.current.authFailed).toBe(true);
  expect(result.current.authReady).toBe(false);
  expect(result.current.rolesReady).toBe(false);
});

it("bounds a stalled session, ignores late events, and restores on a fresh attempt", async () => {
  vi.useFakeTimers();
  let finish!: (value: unknown) => void;
  const first = new Promise((resolve) => {
    finish = resolve;
  });
  auth.getSession.mockReturnValueOnce(first).mockResolvedValueOnce({ data: { session: null } });
  const { result } = restore();
  await act(() => vi.advanceTimersByTimeAsync(15000));
  expect(result.current.authFailed).toBe(true);
  expect(result.current.authReady).toBe(false);
  const stale = { user: { id: "old-user" } };
  await act(async () => {
    finish({ data: { session: stale } });
    auth.onAuthStateChange.mock.calls[0]![0]("SIGNED_IN", stale);
  });
  expect(result.current.session).toBeNull();
  await act(async () => result.current.retryAuth());
  expect(result.current.authReady).toBe(true);
  expect(result.current.authFailed).toBe(false);
  expect(result.current.session).toBeNull();
});
