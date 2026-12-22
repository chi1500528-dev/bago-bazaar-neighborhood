import { Choice } from "@/components/ui/choice";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Languages,
  MapPin,
  FileText,
  Info,
  LogOut,
  MessageSquare,
  SunMoon,
  Trash2,
  Lock,
  Pencil,
  Store,
} from "lucide-react";
import { deleteOwnAccount } from "@/lib/account.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { AccountLayout } from "@/components/site/account-layout";
import { HistoryBackArrow } from "@/components/site/bits";
import { CustomerUpdates } from "@/components/site/desktop-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { playChime, setSoundOn, soundOn, useUnreadCounts } from "@/lib/notify";
import { normalizeThemePreference, useTheme } from "@/lib/theme";

type Icon = ComponentType<{ className?: string }>;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      <div className="surface divide-y divide-border/70 overflow-hidden p-0">{children}</div>
    </section>
  );
}

function IconBox({ icon: I }: { icon: Icon }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
      <I className="size-[18px]" />
    </span>
  );
}

function Row({
  to,
  icon,
  label,
  badge,
}: {
  to: string;
  icon: Icon;
  label: string;
  badge?: number;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/60"
    >
      <IconBox icon={icon} />
      <span className="flex-1 text-sm font-medium">{label}</span>
      {!!badge && (
        <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1.5 text-[11px] font-bold text-gold-foreground">
          {badge}
        </span>
      )}
      <ChevronRight className="size-4 text-muted-foreground" />
    </Link>
  );
}

/**
 * The one Account screen. Marketplace shows it as is; My Shop and Admin show the same screen
 * under their own header, with Back to the tab it was opened from.
 */
export function AccountPage({ workspace }: { workspace?: "shop" | "admin" }) {
  const { t, session, roles, lang, setLang } = useApp();
  const { preference, setPreference } = useTheme();
  const counts = useUnreadCounts();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [alerts, setAlerts] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [sound, setSound] = useState(true);
  useEffect(() => setSound(soundOn()), []);
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        if (data) setFullName(data.full_name ?? "");
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [userId]);
  // The shop application is the existing shop record; its real status decides the row below.
  const shops = useQuery({
    queryKey: ["my-shop-status", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("shops").select("status").eq("owner_id", userId!);
      if (error) throw error;
      return data ?? [];
    },
  });
  const application = !shops.isSuccess
    ? null
    : shops.data.length === 0
      ? ("none" as const)
      : shops.data.some((shop) => shop.status === "approved")
        ? null
        : shops.data.some((shop) => shop.status === "pending")
          ? ("pending" as const)
          : null;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState("");
  // The profile editor changes the name only; the saved phone is never sent from here.
  const save = async () => {
    setSaving(true);
    const full_name = draft.trim();
    const { error } = await supabase
      .from("profiles")
      .update({ full_name })
      .eq("id", session!.user.id);
    setSaving(false);
    if (error) {
      toast.error(t("err.generic"));
      return;
    }
    setFullName(full_name);
    setEditing(false);
    toast.success(t("account.saved"));
  };
  const [deleting, setDeleting] = useState(false);
  const remove = async () => {
    setDeleting(true);
    try {
      const token = session?.access_token;
      if (!token) throw new Error("no session");
      await deleteOwnAccount({ data: { token } });
      await supabase.auth.signOut();
      toast.success(t("account.deleted"));
      navigate({ to: "/" });
    } catch {
      toast.error(t("err.generic"));
      setDeleting(false);
    }
  };
  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };
  const name = fullName || session?.user.email?.split("@")[0] || "";
  const initials = name.trim().slice(0, 2).toUpperCase();
  const role = roles.includes("admin")
    ? t("account.role_admin")
    : roles.includes("merchant")
      ? t("account.role_merchant")
      : t("account.role_customer");

  return (
    <AccountLayout>
      <div className="mx-auto w-full max-w-lg space-y-6">
        {workspace && (
          <div className="flex min-w-0 items-center gap-1">
            <HistoryBackArrow
              to="/account"
              fallback={() =>
                void navigate({ to: workspace === "admin" ? "/admin" : "/merchant", search: {} })
              }
            />
            <h1 className="min-w-0 text-xl font-bold text-heading">{t("nav.account")}</h1>
          </div>
        )}
        <section aria-label={t("account.personal")} className="surface space-y-4 p-5">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">
              {loaded ? initials : ""}
            </span>
            <div className="min-w-0 flex-1">
              {loaded ? (
                <p className="truncate text-lg font-semibold">{name}</p>
              ) : (
                <p className="h-6 w-32 animate-pulse rounded bg-muted" />
              )}
              <p className="truncate text-sm text-muted-foreground">{session?.user.email}</p>
              <span className="mt-1 inline-block rounded-full bg-gold/15 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                {role}
              </span>
            </div>
            {!editing && (
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={!loaded}
                onClick={() => {
                  setDraft(fullName);
                  setEditing(true);
                }}
              >
                <Pencil aria-hidden />
                {t("common.edit")}
              </Button>
            )}
          </div>
          {editing && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="account-name">{t("auth.name")}</Label>
                <Input
                  id="account-name"
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="account-email">{t("auth.email")}</Label>
                <Input
                  id="account-email"
                  type="email"
                  readOnly
                  value={session?.user.email ?? ""}
                  className="bg-muted text-muted-foreground"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={saving}>
                  {t("common.save")}
                </Button>
              </div>
            </form>
          )}
        </section>

        <Group title={t("account.g_activity")}>
          <Row to="/addresses" icon={MapPin} label={t("addr.title")} />
          <div>
            <button
              type="button"
              aria-expanded={alerts}
              aria-controls="account-alerts"
              onClick={() => setAlerts((open) => !open)}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-accent/60"
            >
              <IconBox icon={Bell} />
              <span className="flex-1 text-sm font-medium">{t("feed.alerts")}</span>
              {counts.messages > 0 && (
                <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1.5 text-[11px] font-bold text-gold-foreground">
                  {counts.messages}
                </span>
              )}
              <ChevronDown
                aria-hidden
                className={"size-4 text-muted-foreground" + (alerts ? " rotate-180" : "")}
              />
            </button>
            {alerts && (
              <div id="account-alerts" className="px-4 pb-3 text-sm">
                <CustomerUpdates messages={counts.messages} />
              </div>
            )}
          </div>
          {application === "none" && (
            <Row to="/merchant" icon={Store} label={t("account.merchant_register")} />
          )}
          {application === "pending" && (
            <div className="flex items-center gap-3 px-4 py-3.5">
              <IconBox icon={Store} />
              <span className="flex-1 text-sm font-medium text-muted-foreground">
                {t("account.merchant_pending")}
              </span>
            </div>
          )}
        </Group>
        <Group title={t("account.g_settings")}>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <IconBox icon={Languages} />
            <span id="account-language-label" className="flex-1 text-sm font-medium">
              {t("account.language")}
            </span>
            <Choice
              aria-labelledby="account-language-label"
              className="field-select w-auto max-w-40 px-2"
              value={lang}
              onValueChange={(v) => setLang(v === "en" ? "en" : "my")}
            >
              <option value="my">{t("language.my")}</option>
              <option value="en">{t("language.en")}</option>
            </Choice>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <IconBox icon={SunMoon} />
            <span id="account-appearance-label" className="flex-1 text-sm font-medium">
              {t("account.appearance")}
            </span>
            <Choice
              aria-labelledby="account-appearance-label"
              className="field-select w-auto max-w-40 px-2"
              value={preference}
              onValueChange={(v) => setPreference(normalizeThemePreference(v))}
            >
              <option value="light">{t("theme.light")}</option>
              <option value="dark">{t("theme.dark")}</option>
              <option value="system">{t("theme.system")}</option>
            </Choice>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <IconBox icon={Bell} />
            <span id="account-sound-label" className="flex-1 text-sm font-medium">
              {t("account.sound")}
            </span>
            <Switch
              aria-labelledby="account-sound-label"
              // The switch alone takes the tap; the wider hit area belongs to the switch itself.
              className="relative after:absolute after:-inset-3 after:content-['']"
              checked={sound}
              onCheckedChange={(v) => {
                setSoundOn(v);
                setSound(v);
                if (v) playChime();
              }}
            />
          </div>
        </Group>

        <div className="lg:hidden">
        <Group title={t("account.g_support")}>
          <Row to="/help" icon={Info} label={t("footer.help")} />
          <Row to="/contact" icon={MessageSquare} label={t("footer.contact")} />
          <Row to="/about" icon={Info} label={t("footer.about")} />
          <Row to="/privacy" icon={Lock} label={t("footer.privacy")} />
          <Row to="/terms" icon={FileText} label={t("footer.terms")} />
        </Group>
        </div>

        <div className="space-y-3">
          <Button variant="outline" className="w-full gap-2" onClick={signOut}>
            <LogOut className="size-4" />
            {t("nav.signout")}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                disabled={deleting}
                className="mx-auto flex items-center gap-1.5 py-2 text-sm font-medium text-destructive hover:underline"
              >
                <Trash2 className="size-4" />
                {t("account.delete")}
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("account.delete_confirm")}</AlertDialogTitle>
                <AlertDialogDescription>{t("account.delete_hint")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel_btn")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={remove}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {t("account.delete_yes")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </AccountLayout>
  );
}
