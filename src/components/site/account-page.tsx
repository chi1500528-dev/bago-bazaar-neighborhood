import { ShopGlyph, ChatGlyph } from "@/components/site/shopping-icon";
import { Choice } from "@/components/ui/choice";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Bell,
  ChevronRight,
  CircleHelp,
  Volume2,
  Languages,
  MapPin,
  FileText,
  Info,
  LogOut,
  SunMoon,
  Trash2,
  Lock,
  Pencil,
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { playChime, setSoundOn, soundOn } from "@/lib/notify";
import { normalizeThemePreference, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string }>;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h2 className="px-1 text-sm font-bold text-heading">{title}</h2>
      <div className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-card">
        {children}
      </div>
    </section>
  );
}

const rowClass = "flex min-h-12 items-center gap-3 px-3.5 py-2";
/** A plain row icon: no backing box. */
function RowIcon({ icon: I }: { icon: Icon }) {
  return <I aria-hidden className="size-5 shrink-0 text-primary" />;
}

function Row({ to, icon, label }: { to: string; icon: Icon; label: string }) {
  return (
    <Link to={to} className={rowClass + " transition-colors hover:bg-accent/60"}>
      <RowIcon icon={icon} />
      <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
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
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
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
      <div className="mx-auto grid w-full max-w-lg gap-4 desk:max-w-5xl desk:grid-cols-[20rem_minmax(0,1fr)] desk:items-start desk:gap-x-5">
        {workspace && (
          <div className="flex min-w-0 items-center gap-1 desk:col-span-2">
            <HistoryBackArrow
              to="/account"
              fallback={() =>
                void navigate({ to: workspace === "admin" ? "/admin" : "/merchant", search: {} })
              }
            />
            <h1 className="min-w-0 text-xl font-bold text-heading">{t("nav.account")}</h1>
          </div>
        )}
        <section
          aria-label={t("account.personal")}
          className="space-y-3 rounded-2xl border border-hairline bg-card p-3.5 desk:p-5"
        >
          <div className="flex items-center gap-3 desk:flex-col desk:gap-2 desk:text-center">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
              {loaded ? initials : ""}
            </span>
            <div className="min-w-0 flex-1 desk:w-full desk:flex-none">
              {loaded ? (
                <p className="wrap-anywhere text-base font-bold leading-relaxed text-foreground">{name}</p>
              ) : (
                <p className="h-6 w-32 animate-pulse rounded bg-muted desk:mx-auto" />
              )}
              <p className="wrap-anywhere text-xs text-muted-foreground">{session?.user.email}</p>
              <span className="mt-1 inline-block rounded-full bg-gold/15 px-2 py-0.5 text-xs font-semibold text-foreground">
                {role}
              </span>
            </div>
            {!editing && (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 shrink-0 rounded-full px-3"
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
              className="space-y-3"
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
                  placeholder={t("ph.name")}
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

        <div className={cn("min-w-0 space-y-4 desk:col-start-2 desk:row-span-2", workspace ? "desk:row-start-2" : "desk:row-start-1")}>
          <Group title={t("account.g_activity")}>
            <Row to="/addresses" icon={MapPin} label={t("addr.title")} />
            <Row to="/notifications" icon={Bell} label={t("feed.alerts")} />
            {application === "none" && (
              <Row to="/merchant" icon={ShopGlyph} label={t("account.merchant_register")} />
            )}
            {application === "pending" && (
              <div className={rowClass}>
                <RowIcon icon={ShopGlyph} />
                <span className="flex-1 text-sm font-medium text-muted-foreground">
                  {t("account.merchant_pending")}
                </span>
              </div>
            )}
          </Group>
          <Group title={t("account.g_settings")}>
            <div className={rowClass}>
              <RowIcon icon={Languages} />
              <span id="account-language-label" className="min-w-0 flex-1 text-sm font-medium">
                {t("account.language")}
              </span>
              <Choice
                aria-labelledby="account-language-label"
                className="field-select min-h-11 w-auto max-w-[52%] rounded-full px-3"
                value={lang}
                onValueChange={(v) => setLang(v === "en" ? "en" : "my")}
              >
                <option value="my">{t("language.my")}</option>
                <option value="en">{t("language.en")}</option>
              </Choice>
            </div>
            <div className={rowClass}>
              <RowIcon icon={SunMoon} />
              <span id="account-appearance-label" className="min-w-0 flex-1 text-sm font-medium">
                {t("account.appearance")}
              </span>
              <Choice
                aria-labelledby="account-appearance-label"
                className="field-select min-h-11 w-auto max-w-[52%] rounded-full px-3"
                value={preference}
                onValueChange={(v) => setPreference(normalizeThemePreference(v))}
              >
                <option value="light">{t("theme.light")}</option>
                <option value="dark">{t("theme.dark")}</option>
                <option value="system">{t("theme.system")}</option>
              </Choice>
            </div>
            <div className={rowClass}>
              <RowIcon icon={Volume2} />
              <span id="account-sound-label" className="min-w-0 flex-1 text-sm font-medium">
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
          {/* Marketplace desktop has these links in its footer; My Shop and Admin have no footer. */}
          <div className={workspace ? undefined : "desk:hidden"}>
            <Group title={t("account.g_support")}>
              <Row to="/help" icon={CircleHelp} label={t("footer.help")} />
              <Row to="/contact" icon={ChatGlyph} label={t("footer.contact")} />
              <Row to="/about" icon={Info} label={t("footer.about")} />
              <Row to="/privacy" icon={Lock} label={t("footer.privacy")} />
              <Row to="/terms" icon={FileText} label={t("footer.terms")} />
            </Group>
          </div>
        </div>

        <div className="space-y-2 desk:col-start-1">
          <Button variant="outline" className="h-11 w-full gap-2 rounded-full" onClick={signOut}>
            <LogOut className="size-4" />
            {t("nav.signout")}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                disabled={deleting}
                className="mx-auto flex min-h-11 items-center gap-1.5 text-sm font-medium text-destructive hover:underline"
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
