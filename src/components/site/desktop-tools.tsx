import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Check, Globe, Heart, Monitor, Moon, Sun } from "lucide-react";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useApp } from "@/lib/app-state";
import { useNotifyFeed, useUnreadCounts } from "@/lib/notify";
import { useTheme } from "@/lib/theme";

import { ShoppingIcon } from "./shopping-icon";
import { Sheet, SheetTrigger, SheetContent, SheetTitle, SheetClose } from "@/components/ui/sheet";

const modes = ["light", "dark", "system"] as const;
const modeIcons = { light: Sun, dark: Moon, system: Monitor };

export function MobileAppearance() {
  const { t } = useApp();
  const { preference, setPreference } = useTheme();
  return (
    <Sheet>
      <SheetTrigger
        aria-label={t("account.appearance")}
        className="grid size-11 place-items-center rounded-xl text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Sun strokeWidth={1.8} aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className="mx-auto max-h-[90dvh] max-w-md overflow-auto rounded-t-3xl bg-card px-4 pt-4 pb-[calc(1rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]"
      >
        <SheetTitle className="mb-3 px-3 pe-10">{t("account.appearance")}</SheetTitle>
        {modes.map((mode) => {
          const Icon = modeIcons[mode];
          return (
            <SheetClose
              key={mode}
              aria-pressed={mode === preference}
              onClick={() => setPreference(mode)}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start aria-pressed:bg-primary-soft aria-pressed:font-semibold aria-pressed:text-primary focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon aria-hidden className="size-5" strokeWidth={1.8} />
              {t(mode === "system" ? "feed.system" : `theme.${mode}`)}
              {mode === preference && <Check aria-hidden className="ms-auto size-5" />}
            </SheetClose>
          );
        })}
      </SheetContent>
    </Sheet>
  );
}

export function DesktopPreferences() {
  const { t, lang, setLang } = useApp();
  const { preference, setPreference } = useTheme();
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="flex items-center gap-2 text-base">
        <Globe aria-hidden strokeWidth={1.8} className="size-5" />
        {t("account.language")}
      </DropdownMenuLabel>
      {(["my", "en"] as const).map((l) => (
        <DropdownMenuItem
          key={l}
          role="menuitemradio"
          aria-checked={lang === l}
          onSelect={(event) => {
            event.preventDefault();
            setLang(l);
          }}
          className="min-h-10 cursor-pointer justify-between rounded-lg px-3 aria-checked:bg-primary-soft aria-checked:font-semibold aria-checked:text-primary focus:ring-2 focus:ring-inset focus:ring-ring"
        >
          {t(l === "my" ? "language.my" : "language.en")}
          {lang === l && <Check className="size-4" />}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="flex items-center gap-2 text-base">
        <Sun aria-hidden strokeWidth={1.8} className="size-5" />
        {t("account.appearance")}
      </DropdownMenuLabel>
      <div className="grid grid-cols-[1fr_1fr_1.3fr] rounded-xl border border-hairline">
        {modes.map((mode) => {
          const Icon = modeIcons[mode];
          return (
            <DropdownMenuItem
              role="menuitemradio"
              aria-checked={mode === preference}
              key={mode}
              onSelect={(event) => {
                event.preventDefault();
                setPreference(mode);
              }}
              className="min-h-16 cursor-pointer flex-col justify-center gap-1 rounded-xl px-1 text-center text-xs font-semibold aria-checked:bg-primary-soft aria-checked:text-primary focus:ring-2 focus:ring-inset focus:ring-ring"
            >
              <Icon aria-hidden strokeWidth={1.8} className="size-5" />
              <span>
                {t(mode === "system" ? "feed.system" : `theme.${mode}`)}
                {mode === preference && <Check className="ml-1 inline size-3.5" />}
              </span>
            </DropdownMenuItem>
          );
        })}
      </div>
    </>
  );
}

function CustomerUpdates({ messages }: { messages: number }) {
  const { t, session } = useApp();
  const feed = useNotifyFeed();
  if (!session)
    return (
      <Link to="/auth" className="block py-3 font-semibold text-primary">
        {t("nav.signin")}
      </Link>
    );
  if (feed.isPending) return <p role="status">{t("common.loading")}</p>;
  if (feed.isError || feed.data.me !== session.user.id)
    return <p role="alert">{t("err.generic")}</p>;
  const orders = feed.data.orders.filter((o) => o.customer_id === session.user.id).slice(0, 5);
  return (
    <>
      <Link
        to="/messages"
        className="block rounded-lg py-3 font-semibold text-primary hover:underline"
      >
        {messages ? t("merchant.unread") + " · " + messages : t("chat.no_unread")}
      </Link>
      {orders.length > 0 && (
        <>
          <h3 className="border-t pt-3 text-sm font-semibold">{t("feed.recent")}</h3>
          {orders.map((order) => (
            <Link
              key={order.id}
              to="/orders/$id"
              params={{ id: order.id }}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg text-sm hover:bg-accent"
            >
              <span>#{order.id.slice(0, 8)}</span>
              <strong>{t(`status.${order.status}` as "status.pending")}</strong>
            </Link>
          ))}
        </>
      )}
    </>
  );
}
function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -top-1 -right-0.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-xs font-bold text-gold-foreground">
      {n > 99 ? "99+" : n}
    </span>
  );
}
export function DesktopUtilities({ children, saved }: { children: ReactNode; saved: number }) {
  const { cart, t } = useApp();
  const count = cart.reduce((n, line) => n + line.quantity, 0);
  const { messages } = useUnreadCounts();
  return (
    <nav className="hidden shrink-0 items-center gap-2 md:flex lg:gap-4">
      <div className="flex rounded-full border border-hairline bg-card px-1 shadow-marketplace">
        <Link
          to="/orders"
          aria-label={t("nav.orders")}
          data-hint={t("nav.orders")}
          className="market-icon"
        >
          <ShoppingIcon name="orders" />
        </Link>
        <Link
          to="/wishlist"
          aria-label={t("feed.saved")}
          data-hint={t("feed.saved")}
          className="market-icon"
        >
          <Heart
            strokeWidth={1.8}
            aria-hidden
            className={saved ? "fill-current text-primary" : ""}
          />
        </Link>
        <Link
          to="/cart"
          aria-label={t("nav.cart") + (count ? " · " + count : "")}
          data-hint={t("nav.cart")}
          className="market-icon"
        >
          <ShoppingIcon name="cart" />
          <Badge n={count} />
        </Link>
      </div>
      <Popover>
        <PopoverTrigger
          aria-label={t("feed.alerts")}
          data-hint={t("feed.alerts")}
          className="market-icon border border-hairline bg-card shadow-marketplace"
        >
          <Bell strokeWidth={1.8} aria-hidden />
          <Badge n={messages} />
        </PopoverTrigger>
        <PopoverContent
          aria-label={t("feed.alerts")}
          align="end"
          sideOffset={10}
          className="w-80 rounded-2xl border-hairline bg-card text-card-foreground shadow-lift"
        >
          <h2 className="text-lg font-bold text-heading">{t("feed.alerts")}</h2>
          <CustomerUpdates messages={messages} />
        </PopoverContent>
      </Popover>
      {children}
    </nav>
  );
}
