import { ShopGlyph } from "@/components/site/shopping-icon";
import { ShopSearch } from "./shop-directory";
import { FocusHeader, focusKindFor } from "./focus-header";
import { cartCounts } from "@/lib/domain/rules";
import { Choice } from "@/components/ui/choice";
import { useStaffLanding, useStaffShops } from "@/lib/staff-access";
import { Users } from "lucide-react";
import { isDirectoryTab } from "@/lib/domain/mobile-home";
import { AccountPreferences, DesktopUtilities } from "./desktop-tools";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Languages,
  MapPin,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  User,
} from "lucide-react";
import { ShoppingIcon } from "./shopping-icon";
import { StartupRetry } from "./startup-retry";
import { ErrorBox, Logo } from "./bits";
import { HomeCatalogFilter, MobileHomeSearch } from "./home-search";
import { ScopedSearch, type SearchScope } from "./scoped-search";
import { categoriesQuery } from "@/lib/queries";
import { selectCategory } from "@/lib/domain/category-select";
import { useApp } from "@/lib/app-state";
import { rolesQuery } from "@/lib/roles";
import { townshipsQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { authReturnPath } from "@/lib/domain/auth-return";
import {
  availableWorkspaces,
  isAdminPath,
  isShopPath,
  workspaceForPath,
  accountPath,
  type Workspace,
} from "@/lib/domain/workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUnreadCounts } from "@/lib/notify";
import { useWishlistIds } from "@/lib/wishlist";

function Dot({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold tabular-nums text-gold-foreground">
      {n}
    </span>
  );
}

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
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
      <Choice aria-label={t("nav.township")}
        value={township ?? ""}
        onValueChange={(v) => setTownship(v || null)}
        className="max-w-[9rem] cursor-pointer bg-transparent text-foreground outline-none"
      >
        <option value="">{t("nav.all_townships")}</option>
        {data?.map((tw) => (
          <option key={tw.id} value={tw.id}>
            {pick(tw.name_my, tw.name_en)}
          </option>
        ))}
      </Choice>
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

/**
 * Signed-in accounts go straight to the Account page. Guests keep the sign-in link, with the
 * language and appearance choices on the shopping header.
 */
function AccountMenu({
  customer = false,
  workspace = "market",
}: {
  customer?: boolean;
  workspace?: Workspace;
}) {
  const { session, t } = useApp();
  const iconClass =
    "market-icon grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring max-[359px]:w-9 desk:border desk:border-hairline desk:bg-card desk:shadow-marketplace";
  const plainClass =
    "inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium hover:bg-accent";
  if (session)
    return customer ? (
      <Link
        to="/account"
        aria-label={t("nav.account")}
        data-hint={t("nav.account")}
        className={iconClass}
      >
        <ShoppingIcon name="account" />
      </Link>
    ) : (
      // Phones: the same filled figure and 44px tap area as Marketplace, with no backing shape.
      <Link
        to={accountPath(workspace)}
        aria-label={t("nav.account")}
        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring max-sm:w-11 sm:px-3 sm:hover:bg-accent"
      >
        <ShoppingIcon name="account" />
        <span className="hidden sm:inline">{t("nav.account")}</span>
      </Link>
    );
  if (!customer)
    return (
      <Link to="/auth" className={plainClass}>
        <User className="size-4" /> <span className="hidden sm:inline">{t("nav.signin")}</span>
      </Link>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("nav.account")}
        data-hint={t("nav.account")}
        className={iconClass}
      >
        <ShoppingIcon name="account" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className="max-h-[min(80dvh,var(--radix-dropdown-menu-content-available-height))] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border-hairline bg-card p-4 shadow-lift"
      >
        <DropdownMenuLabel className="text-xl font-bold text-heading">
          {t("nav.account")}
        </DropdownMenuLabel>
        <DropdownMenuItem asChild className="min-h-11 justify-between text-base">
          <Link to="/auth">
            {t("nav.signin")}
            <ChevronDown className="size-4 -rotate-90" />
          </Link>
        </DropdownMenuItem>
        <AccountPreferences />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CartLink() {
  const { cart, t } = useApp();
  // Cart badges count distinct product lines; units are shown in the Cart summary.
  const n = cartCounts(cart).lines;
  return (
    <Link
      to="/cart"
      className="relative inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium hover:bg-accent"
      aria-label={t("nav.cart")}
    >
      <ShoppingIcon name="cart" className="size-5" />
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
export function WorkspaceSwitcher({
  staffSlug,
  active,
  customer = false,
}: {
  active: Workspace | "staff";
  staffSlug?: string;
  customer?: boolean;
}) {
  const { roles, session, t } = useApp();
  const c = useUnreadCounts();
  const offered = availableWorkspaces(roles);
  const staff = useStaffShops(session?.user.id);
  const assignments = staff.isError ? undefined : staff.data;
  const merchant = offered.includes("shop");
  const admin = offered.includes("admin");
  if (offered.length < 2 && !assignments?.length && active !== "staff") return null;
  const shopAlerts = merchant ? c.shopMessages + c.newOrders : 0;
  const label = {
    staff: t("staff.workspace"),
    market: t("workspace.market"),
    shop: t("nav.my_shop"),
    admin: t("nav.admin"),
  };
  const row = (id: Workspace, n = 0) => {
    const RowIcon = { market: ShoppingBag, shop: ShopGlyph, admin: ShieldCheck }[id];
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
    <DropdownMenu
      onOpenChange={(open) => {
        if (open && session) void staff.refetch();
      }}
    >
      <DropdownMenuTrigger
        aria-label={`${t("workspace.switch")}: ${label[active]}`}
        data-hint={t("workspace.title")}
        className={
          customer
            ? "market-icon relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring max-[359px]:w-9 desk:border desk:border-hairline desk:bg-card desk:shadow-marketplace"
            : "relative grid size-11 shrink-0 place-items-center rounded-xl text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        }
      >
        <ShoppingIcon name="workspace" />
        {active !== "shop" && shopAlerts > 0 && (
          <span
            aria-hidden
            className="absolute right-0.5 top-0.5 size-3 rounded-full border-2 border-background bg-gold"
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
            onClick={() => session && sessionStorage.setItem("bm-owner-landed", session.user.id)}
          >
            {row("market")}
          </Link>
        </DropdownMenuItem>
        {assignments?.map(({ shop, slug }) => {
          const current = active === "staff" && staffSlug === slug;
          return (
            <DropdownMenuItem
              key={slug}
              asChild
              className={cn(
                "min-h-11 gap-2",
                current && "bg-primary-soft font-semibold text-primary",
              )}
            >
              <Link
                to="/staff/workspace/$slug"
                params={{ slug }}
                aria-current={current ? "page" : undefined}
              >
                <Users aria-hidden className="size-4 shrink-0" />
                <span className="flex-1 min-w-0 wrap-anywhere">
                  {label.staff}
                  <span className="block text-xs text-muted-foreground">{shop}</span>
                </span>
                {current && <Check aria-hidden className="size-4 text-primary" />}
              </Link>
            </DropdownMenuItem>
          );
        })}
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
export function WorkspaceHeader({ workspace, staffSlug, onStaffHome }: {
  workspace: "shop" | "admin" | "pending" | "staff";
  staffSlug?: string;
  onStaffHome?: () => void;
}) {
  const home = workspace === "staff"
    ? staffSlug ? { slug: staffSlug, onHome: onStaffHome } : "/staff/choose"
    : workspace === "admin" ? "/admin" : workspace === "shop" ? "/merchant" : "/";
  return (
    <header
      className="site-header sticky top-0 z-40 border-b border-border/70 bg-surface print:hidden"
      style={{ paddingTop: "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))" }}
    >
      <div className="container-page flex h-16 min-w-0 items-center gap-2 sm:gap-3">
        <div className="min-w-0 flex-1 sm:flex-none sm:shrink-0">
          <Logo home={home} />
        </div>
        <nav className="ml-auto flex shrink-0 items-center gap-1">
          {workspace === "staff" && staffSlug ? <WorkspaceSwitcher active="staff" staffSlug={staffSlug}/> : workspace !== "pending" && workspace !== "staff" && <WorkspaceSwitcher active={workspace} />}
          {workspace !== "pending" && workspace!=="staff" && <AccountMenu workspace={workspace} />}
        </nav>
      </div>
    </header>
  );
}

export function Header({
  mobileHome = false,
  workspace = "market",
}: {
  mobileHome?: boolean;
  workspace?: Workspace | "pending";
} = {}) {
  const focus = useRouterState({
    select: (s) => focusKindFor(s.location.pathname, s.location.search as Record<string, unknown>),
  });
  if (workspace !== "market") return <WorkspaceHeader workspace={workspace} />;
  if ((focus === "product" || focus === "shop" || focus === "order"))
    return (
      <>
        <FocusHeader kind={focus} />
        <MarketHeader mobileHome={false} deskOnly />
      </>
    );
  if (focus) return <FocusHeader kind={focus} />;
  return <MarketHeader mobileHome={mobileHome} />;
}

/** The open category's name in the phone and tablet title bar. */
function CategoryTitle({ slug }: { slug: string }) {
  const { pick } = useApp();
  const { data } = useQuery(categoriesQuery);
  const category = selectCategory(data ?? [], slug).main;
  return (
    <p className="min-w-0 truncate text-base font-bold leading-relaxed text-heading">
      {category ? pick(category.name_my, category.name_en) : ""}
    </p>
  );
}

const appIcon =
  "market-icon relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring max-[359px]:w-9";

function MarketHeader({ mobileHome, deskOnly = false }: { mobileHome: boolean; deskOnly?: boolean }) {
  const { t, session } = useApp();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const tab = useRouterState({
    select: (state) => (state.location.search as { tab?: string }).tab,
  });
  const chosen = useRouterState({
    select: (state) =>
      state.location.pathname === "/categories"
        ? (state.location.search as { category?: string }).category
        : undefined,
  });
  const searchPage = path === "/search";
  const directory = path === "/" && isDirectoryTab(tab);
  // Pages with their own search: the field narrows that page and never opens Marketplace Search.
  const scope: SearchScope | undefined =
    path === "/wishlist" ? "saved" : path === "/categories" ? (chosen ? "category" : "categories") : undefined;
  const header = useRef<HTMLElement>(null);
  // Measure the whole header, including the search row and device inset.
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
  const savedCount = session && wishlist.isSuccess ? wishlist.data.size : 0;
  const pillLink = (on: boolean) =>
    cn(
      "hidden min-h-10 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm font-bold desk:inline-flex xl:text-base",
      on ? "bg-primary text-primary-foreground" : "bg-primary-soft text-primary",
    );
  return (
    <header
      ref={header}
      className={cn(
        "site-header sticky top-0 z-40 border-b border-border/70 bg-surface",
        deskOnly && "hidden desk:block",
      )}
      style={{ paddingTop: "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))" }}
    >
      <div className="customer-topbar home-logo-row container-page flex h-16 min-w-0 items-center gap-1 sm:gap-2 desk:gap-3 xl:gap-5">
        <div
          className={cn(
            "min-w-0 flex-1 desk:flex-none desk:shrink-0",
            scope === "category" && "hidden desk:block",
          )}
        >
          <Logo />
        </div>
        {scope === "category" && (
          // Phones and tablets: this category's own title bar; Back returns to the directory.
          <div className="flex min-w-0 flex-1 items-center gap-0.5 desk:hidden">
            <Link
              to="/categories"
              aria-label={t("common.back")}
              className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ArrowLeft aria-hidden className="size-5" />
            </Link>
            <CategoryTitle slug={chosen ?? ""} />
          </div>
        )}
        <div className="hidden shrink-0 items-center gap-2 desk:flex">
          <Link
            to="/"
            search={{ tab: "shops" }}
            aria-current={directory ? "page" : undefined}
            className={pillLink(directory)}
          >
            <ShoppingIcon name="shop" />
            {t("feed.shops")}
          </Link>
          <Link
            to="/categories"
            aria-current={path === "/categories" ? "page" : undefined}
            className={pillLink(path === "/categories")}
          >
            <span className="[&_svg]:size-[17px]">
              <ShoppingIcon name="categories" />
            </span>
            {t("nav.categories")}
          </Link>
        </div>
        {searchPage ? (
          <div id="results-header-search" className="hidden min-w-0 flex-1 desk:block" />
        ) : directory ? (
          <ShopSearch className="hidden min-w-0 flex-1 desk:flex" />
        ) : scope ? (
          <ScopedSearch
            key={scope + (chosen ?? "")}
            scope={scope}
            className="hidden flex-1 desk:flex"
          />
        ) : (
          <SearchBox
            className="hidden min-w-0 flex-1 desk:block [&_input]:rounded-full"
            homeFilters
          />
        )}
        <nav className="ml-auto flex shrink-0 items-center desk:hidden">
          <Link
            to="/wishlist"
            aria-label={t("feed.saved") + (savedCount ? " · " + savedCount : "")}
            data-hint={t("feed.saved")}
            className={appIcon}
          >
            <span className={savedCount ? "text-primary" : undefined}>
              <ShoppingIcon name="saved" />
            </span>
            {savedCount > 0 && (
              <span
                data-testid="saved-count"
                className="absolute right-0 top-0.5 grid min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold leading-4 tabular-nums text-gold-foreground"
              >
                {savedCount > 99 ? "99+" : savedCount}
              </span>
            )}
          </Link>
          <Link
            to="/orders"
            aria-label={t("nav.orders")}
            data-hint={t("nav.orders")}
            className={appIcon}
          >
            <ShoppingIcon name="orders" />
          </Link>
          <WorkspaceSwitcher active="market" customer />
          <AccountMenu customer />
        </nav>
        <DesktopUtilities saved={savedCount}>
          <WorkspaceSwitcher active="market" customer />
          <AccountMenu customer />
        </DesktopUtilities>
      </div>
      {path === "/" ? (
        <div className="container-page pb-2.5 desk:hidden">
          {directory ? <ShopSearch /> : <MobileHomeSearch />}
        </div>
      ) : (
        scope && (
          <div className="container-page pb-2.5 desk:hidden">
            <ScopedSearch key={scope + (chosen ?? "")} scope={scope} />
          </div>
        )
      )}
    </header>
  );
}

export function BottomNav() {
  const { t, cart } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const shops = useRouterState({
    select: (s) => isDirectoryTab((s.location.search as { tab?: string }).tab),
  });
  // Cart badges count distinct product lines; units are shown in the Cart summary.
  const n = cartCounts(cart).lines;
  const c = useUnreadCounts();
  const tabClass =
    "relative flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[12px] min-[390px]:text-xs font-medium leading-tight text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:text-primary";
  const tab = (icon: "home" | "shop" | "cart" | "chat" | "categories", label: string, badge = 0) => (
    <>
      <span className="relative grid h-6 place-items-center [&_svg]:size-[21px]">
        <ShoppingIcon name={icon} />
        {badge > 0 && (
          <span className="absolute -right-3 -top-1 grid min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold leading-4 tabular-nums text-gold-foreground">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      <span className="whitespace-nowrap leading-7">
        {icon === "categories" ? (
          <>
            <span className="min-[360px]:hidden">{t("nav.categories_compact")}</span>
            <span className="hidden min-[360px]:inline">{label}</span>
          </>
        ) : label}
      </span>
    </>
  );
  const current = (on: boolean) => (on ? ("page" as const) : undefined);
  const named = (label: string, badge: number) => label + (badge ? " · " + badge : "");
  return (
    <nav
      aria-label={t("workspace.market")}
      className="marketplace-bottom-nav fixed inset-x-0 bottom-0 z-40 bg-card desk:hidden print:hidden"
    >
      <ul className="mx-auto grid max-w-3xl grid-cols-5">
        <li className="min-w-0">
          <Link to="/" search={{ tab: "discover" }} activeOptions={{ exact: true, includeSearch: true }} aria-current={current(path === "/" && !shops)} className={tabClass}>
            {tab("home", t("nav.home"))}
          </Link>
        </li>
        <li className="min-w-0">
          <Link
            to="/"
            search={{ tab: "shops" }}
            activeOptions={{ exact: true, includeSearch: true }}
            aria-current={current((path === "/" && shops) || path.startsWith("/shops/"))}
            className={tabClass}
          >
            {tab("shop", t("feed.shops"))}
          </Link>
        </li>
        <li className="min-w-0">
          <Link
            to="/cart"
            aria-label={named(t("nav.cart"), n)}
            aria-current={current(path === "/cart" || path === "/checkout")}
            className={tabClass}
          >
            {tab("cart", t("nav.cart"), n)}
          </Link>
        </li>
        <li className="min-w-0">
          <Link
            to="/messages"
            aria-label={named(t("chat.short"), c.messages)}
            aria-current={current(path === "/messages")}
            className={tabClass}
          >
            {tab("chat", t("nav.chat_tab"), c.messages)}
          </Link>
        </li>
        <li className="min-w-0">
          <Link
            to="/categories"
            aria-label={t("nav.categories")}
            aria-current={current(path === "/categories")}
            className={tabClass}
          >
            {tab("categories", t("nav.categories_tab"))}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

export function Footer() {
  const { t } = useApp();
  const link = "hover:text-gold";
  return (
    <footer className="relative z-10 mt-5 hidden bg-forest text-forest-foreground desk:block">
      <div className="container-page grid grid-cols-3 items-center gap-6 py-4">
        <div className="space-y-1.5">
          <Logo onDark />
          <p className="max-w-md text-sm leading-relaxed text-forest-foreground/85">
            {t("footer.short")}
          </p>
        </div>
        <ul className="space-y-1 text-center text-sm leading-relaxed">
          <li>
            <Link to="/about" className={link}>
              {t("footer.about")}
            </Link>
          </li>
          <li>
            <Link to="/contact" className={link}>
              {t("footer.contact")}
            </Link>
          </li>
          <li>
            <Link to="/help" className={link}>
              {t("footer.help")}
            </Link>
          </li>
        </ul>
        <ul className="space-y-1 text-center text-sm leading-relaxed">
          <li>
            <Link to="/terms" className={link}>
              {t("footer.terms")}
            </Link>
          </li>
          <li>
            <Link to="/privacy" className={link}>
              {t("footer.privacy")}
            </Link>
          </li>
          <li>
            <Link to="/merchant" className={link}>
              {t("footer.merchant")}
            </Link>
          </li>
        </ul>
      </div>
      <div className="container-page">
        <p className="border-t border-forest-foreground/15 py-2.5 text-center text-xs text-forest-foreground/75">
          © {new Date().getFullYear()} Bago Market · ပဲခူးဈေး
        </p>
      </div>
    </footer>
  );
}

export function PageShell({
  children,
  startupHome,
}: {
  children: ReactNode;
  startupHome: boolean;
}) {
  const { roles, session, authReady, authFailed, retryAuth, rolesReady, rolesFailed, t } = useApp();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const mobileHome = path === "/";
  // Resolve the landing above both navigation and the route outlet. A redirect in
  // Home's effect is too late: the shopping shell has already painted by then.
  const owner = session?.user.id;
  const signIn = path === "/auth" && (!authReady || !!owner);
  const landing = mobileHome || isShopPath(path) || isAdminPath(path);

  const initial =
    startupHome && authReady && owner && sessionStorage.getItem("bm-owner-landed") !== owner;
  const staff = useStaffLanding(initial ? owner : undefined);
  const [redirectFailed, setRedirectFailed] = useState(false);
  const failed =
    authFailed ||
    (landing && !!owner && (rolesFailed || staff.failed || (initial && redirectFailed)));
  const redirect =
    initial &&
    rolesReady &&
    !failed &&
    !staff.waiting &&
    (staff.destination || roles.includes("merchant"));
  useEffect(() => {
    if (!redirect) return;
    let active = true;
    const fail = () => {
      if (active) setRedirectFailed(true);
    };
    const deadline = setTimeout(fail, 15000);
    const navigation = staff.destination
      ? navigate({ href: staff.destination, replace: true })
      : navigate({ to: "/merchant", search: {}, replace: true });
    void Promise.resolve(navigation).catch(fail);
    return () => {
      active = false;
      clearTimeout(deadline);
    };
  }, [redirect, navigate, staff.destination]);
  const waiting =
    landing && (!authReady || (!!owner && !rolesReady) || staff.waiting || redirect || failed);
  const unresolved = authFailed || signIn || waiting;
  // Each workspace has its own navigation; shopping navigation stays on shopping pages.
  const workspace: Workspace | "pending" = unresolved ? "pending" : workspaceForPath(path, roles);
  const market = workspace === "market";
  // Remember a resolved Marketplace visit across a reload in this tab. The marker
  // only suppresses automatic routing. It never authorizes a workspace.
  useEffect(() => {
    if (market && mobileHome && owner) {
      sessionStorage.setItem("bm-owner-landed", owner);
    }
  }, [market, mobileHome, owner]);
  const focus = useRouterState({
    select: (s) => focusKindFor(s.location.pathname, s.location.search as Record<string, unknown>),
  });
  // One-job screens (product, checkout, address form) have their own bottom action, no tabs.
  const noTabs = market && !!focus && focus !== "cart" && focus !== "shop";
  // These pages carry a search row under the logo row on phones and tablets.
  const searchRow = mobileHome || path === "/categories" || path === "/wishlist";
  // The Android app keeps the app-style layout at any width; the head script marks it before
  // paint and this repeats the check in case the app bridge arrives late.
  useEffect(() => {
    const bridge = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (bridge?.isNativePlatform?.()) document.documentElement.setAttribute("data-native-app", "");
  }, []);
  return (
    <div
      className={cn(
        "relative isolate flex min-h-screen min-w-0 flex-col bg-page-canvas print:bg-transparent",
        searchRow && "mobile-home-shell",
        market && "market-shell",
        noTabs && "focus-shell",
        !market && "merchant-shell",
        (market || isShopPath(path)) && "shell-contain-y",
      )}
    >
      <Header
        key={market ? (searchRow ? "home" : "shared") : workspace}
        mobileHome={searchRow}
        workspace={workspace}
      />
      <main className="page-main container-page min-w-0 flex-1 pb-8">
        {failed ? (
          <StartupRetry onRetry={authFailed ? retryAuth : undefined} />
        ) : waiting ? (
          <p role="status" className="py-16 text-center text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : (
          children
        )}
      </main>
      {/* My Shop and Admin end with their own content: no Marketplace footer or shopping tabs. */}
      {market && <Footer />}
      {market && !noTabs && <BottomNav />}
    </div>
  );
}

/** Client-side gate for signed-in pages. Data is still protected by database rules. */
export function RequireAuth({ role, children }: { role?: "admin"; children: ReactNode }) {
  const { session, authReady, authFailed, retryAuth, rolesReady, t } = useApp();
  const returnTo = useRouterState({ select: (state) => authReturnPath(state.location.href) });
  const roles = useQuery({ ...rolesQuery(session), enabled: false });
  if (authFailed) return <StartupRetry onRetry={retryAuth} />;
  if (!authReady || (role && session && rolesReady === false && !roles.isError))
    return <p role="status" className="py-8 text-center text-muted-foreground">{t("common.loading")}</p>;
  if (!session)
    return (
      <div className="surface mx-auto my-6 max-w-md px-4 py-6 text-center">
        <p className="mb-4 text-muted-foreground">{t("auth.required")}</p>
        <Link
          to="/auth"
          search={returnTo ? { returnTo } : {}}
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground"
        >
          {t("nav.signin")}
        </Link>
      </div>
    );
  if (role && roles.isError) return <ErrorBox onRetry={() => void roles.refetch()} />;
  if (role && !roles.data?.includes(role))
    return (
      <p role="status" className="surface mx-auto my-6 max-w-md p-5 text-center text-muted-foreground">
        {roles.data === undefined ? t("common.loading") : t("auth.forbidden")}
      </p>
    );
  return <>{children}</>;
}
