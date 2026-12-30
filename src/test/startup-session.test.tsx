import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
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
const readRoles = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth,
    from: (table: string) => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      setHeader() {
        return this;
      },
      retry() {
        return this;
      },
      maybeSingle: async () => ({ data: null }),
      abortSignal: (signal: AbortSignal) => readRoles(table, signal),
    }),
  },
}));

function restore(client = new QueryClient()) {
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

it.each([200, 403])(
  "rechecks warm roles after a Back remount and fails closed (%s)",
  async (status) => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
    client.setQueryData(["roles", "person"], ["admin", "merchant"]);
    auth.getSession.mockResolvedValueOnce({ data: { session: { user: { id: "person" } } } });
    let finish!: () => void;
    readRoles.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () =>
          resolve(
            status === 200
              ? { status, data: [{ role: "customer" }], error: null }
              : { status, data: null, error: { message: "denied" } },
          );
      }),
    );
    const { result } = restore(client);
    await waitFor(() =>
      expect(readRoles).toHaveBeenCalledWith("user_roles", expect.any(AbortSignal)),
    );
    expect(result.current.authReady).toBe(true);
    expect(result.current.rolesReady).toBe(false);
    expect(result.current.roles).toEqual([]);
    await act(async () => finish());
    await waitFor(() => expect(result.current.rolesReady).toBe(true));
    expect(result.current.rolesFailed).toBe(status === 403);
    expect(result.current.roles).toEqual(status === 200 ? ["customer"] : []);
    expect(readRoles).toHaveBeenCalledTimes(1);
  },
);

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
