import { StartupRetry } from "@/components/site/startup-retry";
import { startupRead } from "@/lib/startup";
import { Logo } from "@/components/site/bits";
import { useStaffLanding } from "@/lib/staff-access";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Check, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { passwordOk } from "@/lib/domain/rules";
import { authReturnPath } from "@/lib/domain/auth-return";
import { authFeedback } from "@/lib/domain/auth-feedback";
import { inNativeApp, startGoogleSignIn, takeGoogleCallback } from "@/lib/google-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { brandingAssets } from "@/lib/branding-assets";
import { Checkbox } from "@/components/ui/checkbox";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { returnTo?: string } => {
    const returnTo = authReturnPath(search["returnTo"]);
    return returnTo ? { returnTo } : {};
  },
  head: () => ({
    meta: [
      { title: "Sign in · Bago Market" },
      { name: "description", content: "Sign in or create a Bago Market account." },
      { property: "og:title", content: "Sign in · Bago Market" },
      { property: "og:description", content: "Access your Bago Market account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "in" | "up" | "forgot";

function AuthPage() {
  const { t, session, roles, rolesReady, rolesFailed } = useApp();
  const navigate = useNavigate();
  const { returnTo } = Route.useSearch();
  const [mode, setMode] = useState<Mode>("in");
  const { waiting, failed, destination } = useStaffLanding(
    !returnTo && mode !== "forgot" ? session?.user.id : undefined,
  );
  const [google, setGoogle] = useState<"idle" | "starting" | "finishing">("idle");
  const [ownerError, setOwnerError] = useState(false);
  const say = useRef(t);
  say.current = t;
  const googleHandled = useRef(false);
  useEffect(() => {
    // Coming back from Google: accept the answer once, then finish with the account service.
    if (googleHandled.current) return;
    googleHandled.current = true;
    const answer = takeGoogleCallback();
    if (answer.kind === "none") return;
    void (async () => {
      // Take the token out of the address bar and restore the page to return to.
      await navigate({
        to: "/auth",
        search: answer.kind !== "error" && answer.returnTo ? { returnTo: answer.returnTo } : {},
        replace: true,
      });
      if (answer.kind === "cancelled") {
        toast.info(say.current("auth.google_cancelled"));
        return;
      }
      if (answer.kind === "error") {
        toast.error(say.current("auth.google_failed"));
        return;
      }
      setGoogle("finishing");
      const { error } = await supabase.auth
        .signInWithIdToken({ provider: "google", token: answer.idToken, nonce: answer.nonce })
        .catch(() => ({ error: {} }));
      setGoogle("idle");
      if (error) {
        const message = authFeedback(error);
        toast.error(say.current(message === "auth.service_error" ? "auth.google_failed" : message));
        return;
      }
      sessionStorage.removeItem("bm-owner-landed"); // owners land on My Shop right after signing in
      localStorage.removeItem("bm.no-remember");
    })();
  }, [navigate]);
  useEffect(() => {
    // Returning with the browser Back button must not leave the button stuck.
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setGoogle("idle");
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const continueWithGoogle = async () => {
    if (google !== "idle") return;
    if (inNativeApp()) {
      toast.info(t("auth.google_app"));
      return;
    }
    setGoogle("starting");
    try {
      await startGoogleSignIn(returnTo);
    } catch {
      setGoogle("idle");
      toast.error(t("auth.google_failed"));
    }
  };
  useEffect(() => {
    // Verifying a recovery code starts a session before the password write.
    if (!session || mode === "forgot") return;
    if (rolesReady === false || rolesFailed) return;
    if (returnTo) {
      sessionStorage.setItem("bm-owner-landed", session.user.id);
      void navigate({ href: returnTo, replace: true });
      return;
    }
    // Wait until the account's roles are known, so the first page shown is the right one.
    if (!rolesReady || waiting || failed) return;
    if (destination) {
      void navigate({ href: destination, replace: true });
      return;
    }
    if (roles.includes("merchant")) {
      void navigate({ to: "/merchant", search: {}, replace: true });
      return;
    }
    // The owner's approval check is also on the sign-in critical path.
    const controller = new AbortController();
    void startupRead(
      (signal) =>
        supabase
          .from("shops")
          .select("id")
          .eq("owner_id", session.user.id)
          .limit(1)
          .retry(false)
          .abortSignal(signal),
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.length) {
          void navigate({ to: "/merchant", search: {}, replace: true });
        } else {
          sessionStorage.setItem("bm-owner-landed", session.user.id);
          void navigate({ to: "/", replace: true });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setOwnerError(true);
      });
    return () => controller.abort();
  }, [
    session,
    navigate,
    returnTo,
    mode,
    roles,
    rolesReady,
    rolesFailed,
    waiting,
    failed,
    destination,
  ]);
  const title =
    mode === "in"
      ? t("auth.title")
      : mode === "up"
        ? t("auth.signup_title")
        : t("auth.forgot_title");
  // Signed in: a neutral wait while the account is checked, then straight to the right page.
  if (session && (rolesFailed || ownerError || failed) && mode !== "forgot")
    return <StartupRetry />;
  if (session && mode !== "forgot")
    return (
      <div className="surface mx-auto my-5 max-w-md px-4 py-8 text-center" role="status" aria-live="polite">
        <span
          aria-hidden
          className="mx-auto mb-4 block size-8 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none"
        />
        <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
      </div>
    );
  return (
    <div className="auth-card mx-auto w-full max-w-[460px] py-5 desk:py-8">
      <div className="mb-4 text-center">
        <div className="mb-3 flex justify-center [&_img]:max-w-[240px]"><Logo /></div>
        <h1 className="text-lg font-bold text-heading desk:text-xl">{title}</h1>
      </div>
      {mode !== "forgot" && (
        <div
          role="tablist"
          className="mb-4 grid grid-cols-2 rounded-full border bg-muted/50 p-1 text-sm font-bold"
        >
          {(["in", "up"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`min-h-11 rounded-full px-2 py-1 transition ${mode === m ? "bg-primary-soft text-primary shadow-soft" : "text-muted-foreground"}`}
            >
              {m === "in" ? t("auth.signin") : t("auth.signup")}
            </button>
          ))}
        </div>
      )}
      <div className="rounded-2xl border border-hairline bg-card p-4 desk:p-5">
        {mode !== "forgot" && (
          <>
            <button
              type="button"
              onClick={continueWithGoogle}
              disabled={google !== "idle"}
              aria-busy={google !== "idle"}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[#747775] bg-white px-3 text-sm leading-5 font-medium text-[#1F1F1F] transition-colors hover:bg-[#F7F8F8] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-70 dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:hover:bg-[#1E1F20]"
            >
              <svg
                aria-hidden="true"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                className="size-[18px] shrink-0"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              {google === "starting"
                ? t("auth.google_loading")
                : google === "finishing"
                  ? t("auth.google_finishing")
                  : t("auth.google")}
            </button>
            <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {t("auth.or")}
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}
        {mode === "in" && <SignIn onForgot={() => setMode("forgot")} />}
        {mode === "up" && <SignUp />}
        {mode === "forgot" && <Forgot onBack={() => setMode("in")} />}
      </div>
      {mode !== "forgot" && (
        <button
          type="button"
          onClick={() => setMode(mode === "in" ? "up" : "in")}
          className="mt-4 block w-full text-center text-sm text-primary hover:underline"
        >
          {mode === "in" ? t("auth.to_signup") : t("auth.to_signin")}
        </button>
      )}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  invalid?: boolean;
}) {
  const { t } = useApp();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        placeholder={t(id === "uc" || id === "fc" ? "ph.confirm" : autoComplete === "current-password" ? "ph.password" : "ph.new_password")}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 pr-11"
        required
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? t("auth.hide") : t("auth.show")}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function SignIn({ onForgot }: { onForgot: () => void }) {
  const { t } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const rid = useId();
  useEffect(() => {
    const saved = localStorage.getItem("bm.remember-email");
    if (saved) setEmail(saved);
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.auth
      .signInWithPassword({ email: email.trim(), password })
      .catch(() => ({ error: {} }));
    setBusy(false);
    if (error) {
      toast.error(t(authFeedback(error)));
      return;
    }
    sessionStorage.removeItem("bm-owner-landed"); // owners land on My Shop right after signing in
    if (remember) {
      localStorage.setItem("bm.remember-email", email.trim());
      localStorage.removeItem("bm.no-remember");
    } else {
      localStorage.removeItem("bm.remember-email");
      localStorage.setItem("bm.no-remember", "1");
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="e">{t("auth.email")}</Label>
        <Input
          id="e"
          type="email"
          placeholder={t("ph.email")}
          autoComplete="email"
          className="h-11"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p">{t("auth.password")}</Label>
        <PasswordInput
          id="p"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <label htmlFor={rid} className="flex items-center gap-2">
          <Checkbox id={rid} checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
          {t("auth.remember")}
        </label>
        <button type="button" onClick={onForgot} className="text-primary hover:underline">
          {t("auth.forgot")}
        </button>
      </div>
      <Button type="submit" className="h-11 w-full rounded-full" disabled={busy}>
        {busy ? t("common.loading") : t("auth.signin")}
      </Button>
    </form>
  );
}

function SignUp() {
  const { t } = useApp();
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "", code: "" });
  const [terms, setTerms] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const tid = useId();
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const pwBad = f.password.length > 0 && !passwordOk(f.password);
  const mismatch = f.confirm.length > 0 && f.confirm !== f.password;

  const sendCode = async () => {
    if (busy || wait > 0) return;
    const email = f.email.trim();
    if (!email || !f.name.trim()) {
      toast.error(t("checkout.required"));
      return;
    }
    if (!passwordOk(f.password)) {
      toast.error(t("auth.pw_weak"));
      return;
    }
    if (f.confirm !== f.password) {
      toast.error(t("auth.pw_mismatch"));
      return;
    }
    if (!terms) {
      toast.error(t("auth.terms_required"));
      return;
    }
    setBusy("send");
    const res = await (
      sentTo === email
        ? supabase.auth.resend({
            type: "signup",
            email,
            options: { emailRedirectTo: window.location.origin },
          })
        : supabase.auth.signUp({
            email,
            password: f.password,
            options: {
              emailRedirectTo: window.location.origin,
              data: { full_name: f.name.trim() },
            },
          })
    ).catch(() => ({ error: {} }));
    setBusy(null);
    if (res.error) {
      const message = authFeedback(res.error);
      if (message === "auth.rate_limited") setWait(60);
      toast.error(t(message));
      return;
    }
    setSentTo(email);
    setF((current) => ({ ...current, code: "" }));
    setWait(60);
    toast.success(t("auth.otp_sent"));
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!terms) {
      toast.error(t("auth.terms_required"));
      return;
    }
    if (!sentTo || sentTo !== f.email.trim() || f.code.length < 6) {
      toast.error(t("auth.code_needed"));
      return;
    }
    setBusy("verify");
    const { error } = await supabase.auth
      .verifyOtp({
        email: sentTo,
        token: f.code,
        type: "signup",
      })
      .catch(() => ({ error: {} }));
    setBusy(null);
    if (error) toast.error(t(authFeedback(error)));
  };
  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="n">{t("auth.name")}</Label>
        <Input
          id="n"
          placeholder={t("ph.name")}
          className="h-11"
          autoComplete="name"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ue">{t("auth.email")}</Label>
        <Input
          id="ue"
          type="email"
          placeholder={t("ph.email")}
          className="h-11"
          autoComplete="email"
          value={f.email}
          onChange={(e) => {
            setF({ ...f, email: e.target.value });
          }}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="up">{t("auth.password")}</Label>
        <PasswordInput
          id="up"
          value={f.password}
          onChange={(v) => setF({ ...f, password: v })}
          autoComplete="new-password"
          invalid={pwBad}
        />
        <p
          className={`flex items-center gap-1 text-xs ${passwordOk(f.password) ? "text-primary" : pwBad ? "text-destructive" : "text-muted-foreground"}`}
        >
          {passwordOk(f.password) && <Check className="size-3.5" />}
          {t("auth.pw_rule")}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="uc">{t("auth.confirm")}</Label>
        <PasswordInput
          id="uc"
          value={f.confirm}
          onChange={(v) => setF({ ...f, confirm: v })}
          autoComplete="new-password"
          invalid={mismatch}
        />
        {mismatch && <p className="text-xs text-destructive">{t("auth.pw_mismatch")}</p>}
      </div>
      <label htmlFor={tid} className="flex items-start gap-2 text-sm leading-relaxed">
        <Checkbox
          id={tid}
          checked={terms}
          onCheckedChange={(v) => setTerms(v === true)}
          className="mt-0.5"
        />
        <span>
          {t("auth.terms_a")}{" "}
          <Link to="/terms" target="_blank" className="text-primary underline">
            {t("auth.terms_link")}
          </Link>{" "}
          {t("auth.terms_and")}{" "}
          <Link to="/privacy" target="_blank" className="text-primary underline">
            {t("auth.privacy_link")}
          </Link>{" "}
          {t("auth.terms_b")}
        </span>
      </label>
      <div className="space-y-1.5 rounded-xl border border-dashed p-3">
        <Label htmlFor="otp" className="flex items-center gap-1.5">
          <Mail className="size-4" />
          {t("auth.otp_code")}
        </Label>
        <div className="grid gap-2 min-[420px]:flex">
          <Input
            id="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            placeholder={t("ph.code")}
            disabled={!sentTo}
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 8) })}
            className="h-11 min-w-0 flex-1 text-center text-base tracking-[0.12em] sm:text-lg sm:tracking-[0.4em]"
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0"
            onClick={sendCode}
            disabled={busy !== null || wait > 0}
            aria-label={wait > 0 ? t("auth.resend_wait", { seconds: wait }) : undefined}
          >
            {busy === "send"
              ? t("common.loading")
              : wait > 0
                ? t("auth.resend_wait_short", { seconds: wait })
                : sentTo
                  ? t("auth.otp_resend")
                  : t("auth.send_code")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {sentTo ? (
            <>
              {t("auth.otp_hint")} <span className="font-medium text-foreground">{sentTo}</span>
            </>
          ) : (
            t("auth.code_hint")
          )}
        </p>
      </div>
      <Button
        type="submit"
        className="h-11 w-full rounded-full"
        disabled={busy !== null || sentTo !== f.email.trim() || f.code.length < 6 || !terms}
      >
        {busy === "verify" ? t("common.loading") : t("auth.signup")}
      </Button>
    </form>
  );
}

function Forgot({ onBack }: { onBack: () => void }) {
  const { t, session } = useApp();
  const [f, setF] = useState({ email: "", code: "", password: "", confirm: "" });
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState<"send" | "save" | null>(null);
  const [verifiedUserId, setVerifiedUserId] = useState<string | null>(null);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const pwBad = f.password.length > 0 && !passwordOk(f.password);
  const mismatch = f.confirm.length > 0 && f.confirm !== f.password;
  const sendCode = async () => {
    if (busy || wait > 0 || verifiedUserId) return;
    const email = f.email.trim();
    if (!email) {
      toast.error(t("checkout.required"));
      return;
    }
    setBusy("send");
    // No redirect link is used: the email shows a code ({{ .Token }}) typed in here.
    const { error } = await supabase.auth.resetPasswordForEmail(email).catch(() => ({ error: {} }));
    setBusy(null);
    if (error) {
      const message = authFeedback(error);
      if (message === "auth.rate_limited") setWait(60);
      toast.error(t(message));
      return;
    }
    setSentTo(email);
    setF((current) => ({ ...current, code: "" }));
    setWait(60);
    toast.success(t("auth.otp_sent"));
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!verifiedUserId && (!sentTo || sentTo !== f.email.trim() || f.code.length < 6)) {
      toast.error(t("auth.code_needed"));
      return;
    }
    if (!passwordOk(f.password)) {
      toast.error(t("auth.pw_weak"));
      return;
    }
    if (f.confirm !== f.password) {
      toast.error(t("auth.pw_mismatch"));
      return;
    }
    setBusy("save");
    try {
      if (verifiedUserId) {
        if (session?.user.id !== verifiedUserId) {
          setVerifiedUserId(null);
          toast.error(t("auth.reset_invalid"));
          return;
        }
      } else if (sentTo) {
        const { data, error } = await supabase.auth.verifyOtp({
          email: sentTo,
          token: f.code,
          type: "recovery",
        });
        if (error || !data.session) {
          toast.error(t(authFeedback(error ?? {})));
          return;
        }
        setVerifiedUserId(data.session.user.id);
        setF((current) => ({ ...current, code: "" }));
      }
      const { error } = await supabase.auth.updateUser({ password: f.password });
      if (error) {
        toast.error(t(authFeedback(error)));
        return;
      }
      sessionStorage.removeItem("bm-owner-landed");
      toast.success(t("auth.reset_done"));
      onBack();
    } catch {
      toast.error(t("auth.service_error"));
    } finally {
      setBusy(null);
    }
  };
  const leaveRecovery = async () => {
    if (busy) return;
    if (verifiedUserId && session?.user.id === verifiedUserId) {
      setBusy("save");
      const { error } = await supabase.auth
        .signOut({ scope: "local" })
        .catch(() => ({ error: {} }));
      setBusy(null);
      if (error) {
        toast.error(t(authFeedback(error)));
        return;
      }
    }
    onBack();
  };
  return (
    <form onSubmit={save} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">{t("auth.forgot_hint")}</p>
      <div className="space-y-1.5">
        <Label htmlFor="fe">{t("auth.email")}</Label>
        <Input
          id="fe"
          type="email"
          placeholder={t("ph.email")}
          autoComplete="email"
          className="h-11"
          value={f.email}
          disabled={!!verifiedUserId || busy !== null}
          onChange={(e) => setF({ ...f, email: e.target.value })}
          required
        />
      </div>
      <div className="space-y-1.5 rounded-xl border border-dashed p-3">
        <Label htmlFor="fotp" className="flex items-center gap-1.5">
          <Mail className="size-4" />
          {t("auth.otp_code")}
        </Label>
        <div className="grid gap-2 min-[420px]:flex">
          <Input
            id="fotp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            placeholder={t("ph.code")}
            disabled={!sentTo || !!verifiedUserId}
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 8) })}
            className="h-11 min-w-0 flex-1 text-center text-base tracking-[0.12em] sm:text-lg sm:tracking-[0.4em]"
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0"
            onClick={sendCode}
            disabled={busy !== null || wait > 0 || !!verifiedUserId}
            aria-label={wait > 0 ? t("auth.resend_wait", { seconds: wait }) : undefined}
          >
            {busy === "send"
              ? t("common.loading")
              : wait > 0
                ? t("auth.resend_wait_short", { seconds: wait })
                : sentTo
                  ? t("auth.otp_resend")
                  : t("auth.forgot_send")}
          </Button>
        </div>
        {sentTo && (
          <p className="text-xs text-muted-foreground">
            {t("auth.otp_hint")} <span className="font-medium text-foreground">{sentTo}</span>
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fp">{t("auth.reset_title")}</Label>
        <PasswordInput
          id="fp"
          value={f.password}
          onChange={(v) => setF({ ...f, password: v })}
          autoComplete="new-password"
          invalid={pwBad}
        />
        <p
          className={`flex items-center gap-1 text-xs ${passwordOk(f.password) ? "text-primary" : pwBad ? "text-destructive" : "text-muted-foreground"}`}
        >
          {passwordOk(f.password) && <Check className="size-3.5" />}
          {t("auth.pw_rule")}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fc">{t("auth.confirm")}</Label>
        <PasswordInput
          id="fc"
          value={f.confirm}
          onChange={(v) => setF({ ...f, confirm: v })}
          autoComplete="new-password"
          invalid={mismatch}
        />
        {mismatch && <p className="text-xs text-destructive">{t("auth.pw_mismatch")}</p>}
      </div>
      <Button
        type="submit"
        className="h-11 w-full rounded-full"
        disabled={
          busy !== null || (!verifiedUserId && (sentTo !== f.email.trim() || f.code.length < 6))
        }
      >
        {busy === "save" ? t("common.loading") : t("auth.reset_save")}
      </Button>
      <button
        type="button"
        onClick={leaveRecovery}
        disabled={busy !== null}
        className="block w-full text-center text-sm text-muted-foreground hover:underline"
      >
        {t("auth.back_signin")}
      </button>
    </form>
  );
}
