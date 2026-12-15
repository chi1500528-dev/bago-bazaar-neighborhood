import { MobileShortcuts } from "./mobile-shortcuts";
import { isDirectoryTab } from "@/lib/domain/mobile-home";
import { AccountPreferences, DesktopUtilities, CustomerUpdates } from "./desktop-tools";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Languages,
  MapPin,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  User,
  X,
} from "lucide-react";
import { ShoppingIcon } from "./shopping-icon";
import { ErrorBox, Logo } from "./bits";
import { HomeCatalogFilter, MobileHomeSearch } from "./home-search";
import { useApp } from "@/lib/app-state";
import { rolesQuery } from "@/lib/roles";
import { townshipsQuery } from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { authReturnPath } from "@/lib/domain/auth-return";
import {
  availableWorkspaces,
  isAdminPath,
  isShopPath,
  workspaceForPath,
  type Workspace,
} from "@/lib/domain/workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { playChime, setSoundOn, soundOn, useUnreadCounts } from "@/lib/notify";
import { useWishlistIds } from "@/lib/wishlist";

function Dot({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
      {n}
    </span>
  );
}

function SoundToggle() {
  const { t } = useApp();
  const [on, setOn] = useState(true);
  return (
    <DropdownMenuItem
      onSelect={(e) => {
        e.preventDefault();
        const v = !soundOn();
        setSoundOn(v);
        setOn(v);
        if (v) playChime();
      }}
      onFocus={() => setOn(soundOn())}
    >
      {on ? "🔔 " + t("notify.sound_on") : "🔕 " + t("notify.sound_off")}
    </DropdownMenuItem>
  );
}
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";

export function LangSwitch({
  className,
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  const { lang, setLang, t } = useApp();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={t("account.language")}
          className={cn(
            "h-11 shrink-0 gap-1 rounded-xl px-2 text-xs",
            onDark && "text-primary-foreground",
            className,
          )}
        >
          <Languages aria-hidden className="size-4" />
          <span>{t(lang === "my" ? "language.my" : "language.en")}</span>
          <ChevronDown aria-hidden className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(["my", "en"] as const).map((l) => (
          <DropdownMenuItem
            key={l}
            onSelect={() => setLang(l)}
            className={cn("min-h-11", lang === l && "bg-primary-soft font-semibold text-primary")}
          >
            {t(l === "my" ? "language.my" : "language.en")}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TownshipSelect({ className }: { className?: string }) {
  const { township, setTownship, pick, t } = useApp();
  const { data } = useQuery(townshipsQuery);
  return (
    <label className={cn("flex items-center gap-1.5 text-sm text-muted-foreground", className)}>
      <MapPin className="size-4 text-primary" />
      <span className="sr-only">{t("nav.township")}</span>
      <select
        value={township ?? ""}
        onChange={(e) => setTownship(e.target.value || null)}
        className="max-w-[9rem] cursor-pointer bg-transparent text-foreground outline-none"
      >
        <option value="">{t("nav.all_townships")}</option>
        {data?.map((tw) => (
          <option key={tw.id} value={tw.id}>
            {pick(tw.name_my, tw.name_en)}
          </option>
        ))}
      </select>
    </label>
  );
}

function SearchBox({
  className,
  autoFocus = false,
  homeFilters = false,
}: {
  className?: string;
  autoFocus?: boolean;
  homeFilters?: boolean;
}) {
  const { t } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  return (
    <form
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) navigate({ to: "/search", search: { q: q.trim() } });
      }}
      role="search"
    >
      <Search
        aria-hidden
        strokeWidth={1.8}
        className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("nav.search_placeholder")}
        aria-label={t("common.search")}
        className={cn(
          "h-11 min-w-0 w-full rounded-xl border border-hairline bg-surface pl-11 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15",
          homeFilters ? "pr-12 text-ellipsis" : "pr-3",
        )}
      />
      {homeFilters && (
        <HomeCatalogFilter
          query={q}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("filter.title")}
              data-hint={t("filter.title")}
              className="market-filter [&_svg]:size-5 absolute inset-y-1 end-1 h-auto w-10 rounded-s-none rounded-e-lg border-s border-hairline text-primary"
            >
              <SlidersHorizontal strokeWidth={1.8} className="size-5" aria-hidden />
            </Button>
          }
        />
      )}
    </form>
  );
}

function AccountMenu({
  workspace = false,
  customer = false,
}: {
  workspace?: boolean;
  customer?: boolean;
}) {
  const { session, roles, t } = useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const counts = useUnreadCounts();
  const isMerchant = roles.includes("merchant");
  // Shop alerts belong to the workspace switcher once the account has a shop.
  const total = workspace
    ? 0
    : counts.messages + (isMerchant ? 0 : counts.shopMessages + counts.newOrders);
  if (!session && !customer)
    return (
      <Link
        to="/auth"
        className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium hover:bg-accent"
      >
        <User className="size-4" /> <span className="hidden sm:inline">{t("nav.signin")}</span>
      </Link>
    );
  return (
    <DropdownMenu>
      {customer ? (
        <DropdownMenuTrigger
          aria-label={t("nav.account")}
          data-hint={t("nav.account")}
          className="market-icon grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring md:border md:border-hairline md:bg-card md:shadow-marketplace"
        >
          <ShoppingIcon name="account" />
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium hover:bg-accent">
          <User className="size-4" /> <span className="hidden sm:inline">{t("nav.account")}</span>
          {total > 0 && (
            <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
              {total}
            </span>
          )}
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent
        align="end"
        sideOffset={customer ? 10 : 4}
        className={
          customer
            ? "max-h-[min(80dvh,var(--radix-dropdown-menu-content-available-height))] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border-hairline bg-card p-4 shadow-lift"
            : "w-52"
        }
      >
        {customer && (
          <DropdownMenuLabel className="text-xl font-bold text-heading">
            {t("nav.account")}
          </DropdownMenuLabel>
        )}
        {!session ? (
          <DropdownMenuItem asChild className="min-h-11 justify-between text-base">
            <Link to="/auth">
              {t("nav.signin")}
              <ChevronDown className="size-4 -rotate-90" />
            </Link>
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem asChild>
              <Link to="/account">{t("account.title")}</Link>
            </DropdownMenuItem>
            {!workspace && (
              <>
                <DropdownMenuItem asChild>
                  <Link to="/orders">{t("orders.title")}</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/messages">
                    {t("chat.title")}
                    <Dot n={counts.messages} />
                  </Link>
                </DropdownMenuItem>
                {!isMerchant && (
                  <DropdownMenuItem asChild>
                    <Link to="/merchant" search={{}}>
                      {t("nav.merchant")}
                      <Dot n={counts.shopMessages + counts.newOrders} />
                    </Link>
                  </DropdownMenuItem>
                )}
              </>
            )}
            {customer && isMerchant && (
              <DropdownMenuItem asChild>
                <Link to="/merchant" search={{}}>
                  {t("nav.my_shop")}
                  <Dot n={counts.shopMessages + counts.newOrders} />
                </Link>
              </DropdownMenuItem>
            )}
            {customer && roles.includes("admin") && (
              <DropdownMenuItem asChild>
                <Link to="/admin">{t("nav.admin")}</Link>
              </DropdownMenuItem>
            )}
            {customer && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{t("feed.alerts")}</DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent className="w-72 max-w-[90vw] p-3">
                    <CustomerUpdates messages={counts.messages} />
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
            )}
            <SoundToggle />
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                await qc.cancelQueries();
                qc.clear();
                await supabase.auth.signOut();
                navigate({ to: "/auth", replace: true });
              }}
            >
              {t("nav.signout")}
            </DropdownMenuItem>
          </>
        )}
        {customer && <AccountPreferences />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CartLink() {
  const { cart, t } = useApp();
  const n = cart.reduce((s, l) => s + l.quantity, 0);
  return (
    <Link
      to="/cart"
      className="relative inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium hover:bg-accent"
      aria-label={t("nav.cart")}
    >
      <ShoppingCart className="size-4" />
      <span className="hidden sm:inline">{t("nav.cart")}</span>
      {n > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
          {n}
        </span>
      )}
    </Link>
  );
}

/**
 * One switcher for Marketplace, My Shop and Admin. It only lists the workspaces this account
 * may open; the pages themselves and the database still check access on their own.
 */
function WorkspaceSwitcher({ active }: { active: Workspace }) {
  const { roles, t } = useApp();
  const c = useUnreadCounts();
  const offered = availableWorkspaces(roles);
  const merchant = offered.includes("shop");
  const admin = offered.includes("admin");
  if (offered.length < 2) return null;
  const shopAlerts = merchant ? c.shopMessages + c.newOrders : 0;
  const label = { market: t("workspace.market"), shop: t("nav.my_shop"), admin: t("nav.admin") };
  const Icon = { market: ShoppingBag, shop: Store, admin: ShieldCheck }[active];
  const row = (id: Workspace, n = 0) => {
    const RowIcon = { market: ShoppingBag, shop: Store, admin: ShieldCheck }[id];
    return (
      <>
        <RowIcon aria-hidden className="size-4" />
        <span className="min-w-0 flex-1">{label[id]}</span>
        <Dot n={n} />
        {id === active && <Check aria-hidden className="size-4 text-primary" />}
      </>
    );
  };
  const item = (id: Workspace) =>
    cn("min-h-11 gap-2", id === active && "bg-primary-soft font-semibold text-primary");
  const current = (id: Workspace) => (id === active ? ("page" as const) : undefined);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("workspace.switch")}: ${label[active]}`}
        className="relative inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-2.5 text-sm font-semibold text-primary hover:bg-accent"
      >
        <Icon aria-hidden className="size-4" />
        <span className="hidden sm:inline">{label[active]}</span>
        <ChevronDown aria-hidden className="size-3.5" />
        {active !== "shop" && shopAlerts > 0 && (
          <span
            aria-hidden
            className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-background bg-gold"
          />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          {t("workspace.title")}
        </DropdownMenuLabel>
        <DropdownMenuItem asChild className={item("market")}>
          <Link
            to="/"
            aria-current={current("market")}
            // Choosing Marketplace must stay there: skip the once-per-session move to My Shop.
            onClick={() => sessionStorage.setItem("bm-owner-landed", "1")}
          >
            {row("market")}
          </Link>
        </DropdownMenuItem>
        {merchant && (
          <DropdownMenuItem asChild className={item("shop")}>
            <Link to="/merchant" search={{}} aria-current={current("shop")}>
              {row("shop", shopAlerts)}
            </Link>
          </DropdownMenuItem>
        )}
        {admin && (
          <DropdownMenuItem asChild className={item("admin")}>
            <Link to="/admin" aria-current={current("admin")}>
              {row("admin")}
            </Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** My Shop and Admin show their own tools only: no search, wishlist or cart. */
function WorkspaceHeader({ workspace }: { workspace: "shop" | "admin" | "pending" }) {
  return (
    <header
      className="site-header sticky top-0 z-40 border-b border-border/70 bg-surface print:hidden"
      style={{ paddingTop: "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))" }}
    >
      <div className="container-page flex h-16 min-w-0 items-center gap-2 sm:gap-3">
        <div className="min-w-0 flex-1 sm:flex-none sm:shrink-0">
          <Logo
            home={workspace === "admin" ? "/admin" : workspace === "shop" ? "/merchant" : "/"}
          />
        </div>
        <nav className="ml-auto flex shrink-0 items-center gap-1">
          {workspace !== "pending" && <WorkspaceSwitcher active={workspace} />}
          <LangSwitch />
          {workspace !== "pending" && <AccountMenu workspace />}
        </nav>
      </div>
    </header>
  );
}

export function Header({
  mobileHome = false,
  workspace = "market",
}: { mobileHome?: boolean; workspace?: Workspace | "pending" } = {}) {
  if (workspace !== "market") return <WorkspaceHeader workspace={workspace} />;
  return <MarketHeader mobileHome={mobileHome} />;
}

function MarketHeader({ mobileHome }: { mobileHome: boolean }) {
  const { t, session } = useApp();
  const directory = useRouterState({
    select: (state) =>
      state.location.pathname === "/" &&
      isDirectoryTab((state.location.search as { tab?: string }).tab),
  });
  const header = useRef<HTMLElement>(null);
  // Measure the whole Home header, including the mobile search row and device inset.
  useEffect(() => {
    const bar = header.current;
    const shell = bar?.parentElement;
    if (!mobileHome || !bar || !shell) return;
    const update = () =>
      shell.style.setProperty("--home-header-height", bar.getBoundingClientRect().height + "px");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar, { box: "border-box" });
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--home-header-height");
    };
  }, [mobileHome]);
  const wishlist = useWishlistIds();
  const savedCount = session ? (wishlist.data?.size ?? 0) : 0;
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <header
      ref={header}
      className="site-header sticky top-0 z-40 border-b border-border/70 bg-surface"
      style={{ paddingTop: "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))" }}
    >
      <div className="customer-topbar home-logo-row container-page flex h-16 min-w-0 items-center gap-2 sm:gap-3 md:gap-5">
        <div
          className={cn("min-w-0 flex-1 sm:flex-none sm:shrink-0", searchOpen && "hidden md:block")}
        >
          <Logo />
        </div>
        <Link
          to="/"
          search={{ tab: "shops" }}
          aria-current={directory ? "page" : undefined}
          className={cn(
            "hidden min-h-10 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-bold md:inline-flex",
            directory
              ? "bg-primary text-primary-foreground"
              : "bg-primary-soft text-primary",
          )}
        >
          <ShoppingIcon name="shop" />
          {t("feed.shops")}
        </Link>
        <SearchBox className="hidden min-w-0 flex-1 md:block [&_input]:rounded-full" homeFilters />
        {searchOpen && (
          <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
            <SearchBox className="min-w-0 flex-1" autoFocus />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSearchOpen(false)}
              aria-label={t("common.cancel")}
            >
              <X />
            </Button>
          </div>
        )}
        <nav
          className={cn(
            "ml-auto flex shrink-0 items-center gap-1 md:hidden",
            searchOpen && "hidden",
          )}
        >
          {!mobileHome && (
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              title={t("common.search")}
              aria-label={t("common.search")}
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(true)}
            >
              <Search />
            </Button>
          )}
          {!mobileHome && (
            <Link
              to="/wishlist"
              aria-label={
                savedCount > 0
                  ? `${t("wish.title")}: ${t("wish.count", { n: savedCount })}`
                  : t("wish.title")
              }
              className="relative inline-flex size-11 items-center justify-center rounded-xl hover:bg-accent"
            >
              <span className={savedCount ? "text-primary" : undefined}>
                <ShoppingIcon name="saved" />
              </span>
              <span className="hidden lg:inline">{t("wish.title")}</span>
              {savedCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground"
                >
                  {savedCount > 99 ? "99+" : savedCount}
                </span>
              )}
            </Link>
          )}
          <AccountMenu customer />
        </nav>
        <DesktopUtilities saved={savedCount}>
          <AccountMenu customer />
        </DesktopUtilities>
      </div>
      {mobileHome && (
        <div className="container-page pb-2.5 md:hidden">
          <MobileHomeSearch />
        </div>
      )}
    </header>
  );
}

export function BottomNav() {
  const { t, cart } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const n = cart.reduce((s, l) => s + l.quantity, 0);
  const c = useUnreadCounts();

  const items = [
    { to: "/", label: t("nav.home"), icon: "home", active: path === "/" },
    {
      to: "/messages",
      label: t("chat.short"),
      icon: "chat",
      active: path === "/messages",
      badge: c.messages,
    },
    {
      to: "/cart",
      label: t("nav.cart"),
      icon: "cart",
      active: path === "/cart" || path === "/checkout",
      badge: n,
    },
    { to: "/orders", label: t("nav.orders"), icon: "orders", active: path.startsWith("/orders") },
  ] as const;
  return (
    <nav className="marketplace-bottom-nav floating-bottom-nav fixed inset-x-0 bottom-0 z-40 md:hidden">
      <ul className="grid grid-cols-4 rounded-[2rem] border border-hairline/80 bg-card shadow-marketplace">
        {items.map((it) => (
          <li key={it.to}>
            <Link
              to={it.to}
              aria-label={it.label + ("badge" in it && it.badge ? " · " + it.badge : "")}
              aria-current={it.active ? "page" : undefined}
              className={cn(
                "floating-nav-tab relative grid place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring",
                it.active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <ShoppingIcon name={it.icon} />
              {"badge" in it && (it.badge ?? 0) > 0 && (
                <span className="absolute left-[55%] top-0 grid min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold tabular-nums text-gold-foreground">
                  {it.badge > 99 ? "99+" : it.badge}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Footer() {
  const { t } = useApp();
  return (
    <footer className="relative z-10 mt-5 hidden bg-forest text-forest-foreground md:block [&_a:hover]:text-gold">
      <div className="container-page grid gap-6 py-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo onDark />
          <p className="max-w-sm text-sm text-forest-foreground/85">{t("footer.tagline")}</p>
        </div>
        <ul className="space-y-2 text-sm">
          <li>
            <Link to="/account" className="hover:text-primary">
              {t("footer.account")}
            </Link>
          </li>
          <li>
            <Link to="/about" className="hover:text-primary">
              {t("footer.about")}
            </Link>
          </li>
          <li>
            <Link to="/contact" className="hover:text-primary">
              {t("footer.contact")}
            </Link>
          </li>
          <li>
            <Link to="/help" className="hover:text-primary">
              {t("footer.help")}
            </Link>
          </li>
        </ul>
        <ul className="space-y-2 text-sm">
          <li>
            <Link to="/terms" className="hover:text-primary">
              {t("footer.terms")}
            </Link>
          </li>
          <li>
            <Link to="/privacy" className="hover:text-primary">
              {t("footer.privacy")}
            </Link>
          </li>
          <li>
            <Link to="/merchant" className="hover:text-primary">
              {t("footer.merchant")}
            </Link>
          </li>
        </ul>
      </div>
      <div className="border-t border-forest-foreground/15 py-4 text-center text-xs text-forest-foreground/75">
        © {new Date().getFullYear()} Bago Market · ပဲခူးဈေး
      </div>
    </footer>
  );
}

export function PageShell({ children }: { children: ReactNode }) {
  const { roles, session, authReady, rolesReady } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const mobileHome = path === "/";
  // Until the account's roles are known, My Shop and Admin show a neutral frame rather than
  // shopping navigation that would be swapped out a moment later.
  const unresolved =
    (isShopPath(path) || isAdminPath(path)) && (!authReady || (!!session && rolesReady === false));
  // Each workspace has its own navigation; shopping navigation stays on shopping pages.
  const workspace: Workspace | "pending" = unresolved ? "pending" : workspaceForPath(path, roles);
  const market = workspace === "market";
  return (
    <div
      className={cn(
        "relative isolate flex min-h-screen min-w-0 flex-col bg-page-canvas print:bg-transparent",
        mobileHome && "mobile-home-shell",
        !market && "merchant-shell",
      )}
    >
      <Header
        key={market ? (mobileHome ? "home" : "shared") : workspace}
        mobileHome={mobileHome || path === "/categories"}
        workspace={workspace}
      />
      <main className="page-main container-page min-w-0 flex-1 pb-8">
        {path === "/categories" && <MobileShortcuts selected="categories" />}
        {children}
      </main>
      <Footer />
      {market && <BottomNav />}
    </div>
  );
}

/** Client-side gate for signed-in pages. Data is still protected by database rules. */
export function RequireAuth({ role, children }: { role?: "admin"; children: ReactNode }) {
  const { session, authReady, t } = useApp();
  const returnTo = useRouterState({ select: (state) => authReturnPath(state.location.href) });
  const roles = useQuery({ ...rolesQuery(session), enabled: false });
  if (!authReady)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (!session)
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="mb-4 text-muted-foreground">{t("auth.required")}</p>
        <Link
          to="/auth"
          search={returnTo ? { returnTo } : {}}
          className="inline-flex h-10 items-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground"
        >
          {t("nav.signin")}
        </Link>
      </div>
    );
  if (role && roles.isError) return <ErrorBox onRetry={() => void roles.refetch()} />;
  if (role && !roles.data?.includes(role))
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        {roles.data === undefined ? t("common.loading") : t("auth.forbidden")}
      </p>
    );
  return <>{children}</>;
}
