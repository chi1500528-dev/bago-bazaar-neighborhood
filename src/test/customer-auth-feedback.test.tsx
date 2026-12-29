import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/auth";
import { Route as ResetRoute } from "@/routes/reset-password";
import type { ReactNode } from "react";
import { translate } from "@/lib/i18n/dict";

const mock = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  ready: true,
  roles: [] as string[],
  owned: false,
  signIn: vi.fn(),
  signup: vi.fn(),
  resend: vi.fn(),
  send: vi.fn(),
  verify: vi.fn(),
  update: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useNavigate: () => mock.navigate,
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: () => ({
            retry: () => ({
              abortSignal: async () => ({
                data: mock.owned ? [{ id: "shop" }] : [],
                status: 200,
                error: null,
              }),
            }),
          }),
        }),
      }),
    }),
    auth: {
      signInWithPassword: mock.signIn,
      signUp: mock.signup,
      resend: mock.resend,
      resetPasswordForEmail: mock.send,
      verifyOtp: mock.verify,
      updateUser: mock.update,
    },
  },
}));
vi.mock("@/lib/staff-access", () => ({ useStaffLanding: () => ({}) }));
vi.mock("sonner", () => ({ toast: { error: mock.error, success: mock.success } }));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    authReady: true,
    rolesReady: mock.ready,
    roles: mock.roles,
    session: mock.session,
    t: (key: Parameters<typeof translate>[1], args?: Parameters<typeof translate>[2]) =>
      translate("en", key, args),
  }),
}));

function show(returnTo = "/checkout") {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(Route, "useSearch").mockReturnValue({ returnTo });
  const Page = Route.options.component!;
  return render(<Page />);
}

it.each(["/messages", "/orders"])("returns the customer to %s after sign-in", (returnTo) => {
  const view = show(returnTo);
  expect(mock.navigate).not.toHaveBeenCalled();
  mock.session = { user: { id: "customer" } };
  const Page = Route.options.component!;
  view.rerender(<Page />);
  expect(mock.navigate).toHaveBeenCalledWith({ href: returnTo, replace: true });
  sessionStorage.removeItem("bm-owner-landed");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mock.session = null;
  mock.roles = [];
  mock.ready = true;
  mock.owned = false;
});

it("shows a return link when the recovery link opens without a session", () => {
  vi.useFakeTimers();
  const Page = ResetRoute.options.component!;
  render(<Page />);
  expect(screen.getByText(translate("en", "common.loading"))).toBeVisible();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByText(translate("en", "auth.reset_invalid"))).toBeVisible();
  expect(screen.getByRole("link", { name: translate("en", "auth.back_signin") })).toHaveAttribute(
    "href",
    "/auth",
  );
  expect(mock.update).not.toHaveBeenCalled();
});

it.each([
  ["invalid_credentials", "auth.bad_credentials"],
  ["email_not_confirmed", "auth.email_unverified"],
  ["unexpected_failure", "auth.service_error"],
] as const)(
  "shows localized sign-in feedback for %s and preserves the email",
  async (code, key) => {
    mock.signIn.mockResolvedValueOnce({ error: { code, message: "raw provider error" } });
    show();
    const email = screen.getByLabelText("Email");
    fireEvent.change(email, { target: { value: "customer@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "testpass123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mock.error).toHaveBeenCalledWith(translate("en", key)));
    expect(email).toHaveValue("customer@example.test");
  },
);

it("keeps recovery on screen after an expired code and retries the password write after verification", async () => {
  mock.send.mockResolvedValue({ error: null });
  mock.verify
    .mockResolvedValueOnce({ error: { code: "otp_expired" } })
    .mockResolvedValueOnce({ data: { session: { user: { id: "recovered" } } }, error: null });
  let finishWrite: (result: unknown) => void = () => {};
  mock.update
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishWrite = resolve;
        }),
    )
    .mockResolvedValueOnce({ error: null });
  const view = show();
  const Page = Route.options.component!;
  fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "customer@example.test" } });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  expect(
    await screen.findByRole("button", { name: /You can resend in \d+ seconds/ }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
  fireEvent.change(screen.getByLabelText("Set a new password"), {
    target: { value: "newpass123" },
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "newpass123" } });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  await waitFor(() => expect(mock.error).toHaveBeenCalledWith(translate("en", "auth.otp_invalid")));
  expect(screen.getByLabelText("Email")).toHaveValue("customer@example.test");
  fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "456789" } });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  await waitFor(() => expect(mock.update).toHaveBeenCalledTimes(1));
  mock.session = { user: { id: "recovered" } };
  view.rerender(<Page />);
  expect(mock.navigate).not.toHaveBeenCalled();
  await act(() => finishWrite({ error: { code: "unexpected_failure" } }));
  expect(mock.navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  await waitFor(() =>
    expect(mock.navigate).toHaveBeenCalledWith({ href: "/checkout", replace: true }),
  );
  expect(mock.verify).toHaveBeenCalledTimes(2);
  expect(mock.update).toHaveBeenCalledTimes(2);
  expect(mock.success).toHaveBeenCalledWith(translate("en", "auth.reset_done"));
});

it("sends a signup code and offers resend for the same email after the cooldown", async () => {
  vi.useFakeTimers();
  mock.signup.mockResolvedValue({ error: null });
  mock.resend.mockResolvedValue({ error: null });
  show();
  fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Customer" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "customer@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "testpass123" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "testpass123" } });
  fireEvent.click(screen.getByRole("checkbox"));
  await act(() => fireEvent.click(screen.getByRole("button", { name: "Send code" })));
  expect(mock.signup).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: /You can resend in \d+ seconds/ })).toBeDisabled();
  expect(mock.resend).not.toHaveBeenCalled();
  for (let second = 0; second < 60; second++) act(() => vi.advanceTimersByTime(1000));
  await act(() => fireEvent.click(screen.getByRole("button", { name: "Resend code" })));
  expect(mock.resend).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ type: "signup", email: "customer@example.test" }),
  );
});

it.each([
  ["merchant", false, "/merchant"],
  ["customer", false, "/"],
  ["admin", false, "/"],
  ["customer", true, "/merchant"],
] as const)("waits for %s eligibility, shop owned %s", async (role, owned, to) => {
  mock.ready = false;
  mock.owned = owned;
  mock.session = { user: { id: "example" } };
  const view = show("");
  expect(mock.navigate).not.toHaveBeenCalled();
  mock.roles = [role];
  mock.ready = true;
  const Page = Route.options.component!;
  view.rerender(<Page />);
  await waitFor(() =>
    expect(mock.navigate).toHaveBeenCalledWith(expect.objectContaining({ to, replace: true })),
  );
  expect(mock.navigate).toHaveBeenCalledTimes(1);
});
