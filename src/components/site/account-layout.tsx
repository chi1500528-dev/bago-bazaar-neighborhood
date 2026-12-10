import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Heart,
  MapPin,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Store,
  UserRound,
  LogOut,
} from "lucide-react";
import { useApp } from "@/lib/app-state";
import { useUnreadCounts } from "@/lib/notify";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function AccountLayout({ children }: { children: ReactNode }) {
  const { t, roles } = useApp();
  const counts = useUnreadCounts();
  const { pathname } = useLocation();
  const showSidebar = !["/account", "/wishlist", "/orders"].includes(pathname) &&
    !pathname.startsWith("/orders/");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const links = [
    { to: "/account", label: t("account.title"), icon: UserRound, badge: 0 },
    { to: "/orders", label: t("orders.title"), icon: Receipt, badge: 0 },
    { to: "/wishlist", label: t("wish.title"), icon: Heart, badge: 0 },
    { to: "/addresses", label: t("addr.title"), icon: MapPin, badge: 0 },
    { to: "/messages", label: t("chat.title"), icon: MessageSquare, badge: counts.messages },
    {
      to: "/merchant",
      label: t(roles.includes("merchant") ? "nav.merchant" : "hero.open"),
      icon: Store,
      badge: counts.shopMessages + counts.newOrders,
    },
    ...(roles.includes("admin")
      ? [{ to: "/admin", label: t("nav.admin"), icon: ShieldCheck, badge: 0 }]
      : []),
  ];
  return (
    <div className={cn("grid min-w-0 gap-6 py-6", showSidebar && "lg:grid-cols-[14rem_minmax(0,1fr)]")}>
      {showSidebar && <aside className="surface hidden h-fit p-3 shadow-marketplace lg:sticky lg:top-24 lg:block">
        <nav aria-label={t("account.title")} className="space-y-1">
          {links.map(({ to, label, icon: Icon, badge }) => {
            const active = pathname === to || (to === "/orders" && pathname.startsWith("/orders/"));
            return (
              <Button
                key={to}
                asChild
                variant="ghost"
                className={cn(
                  "h-auto min-h-11 w-full justify-start whitespace-normal px-3 py-2 text-left",
                  active && "bg-primary-soft text-primary",
                )}
              >
                <Link to={to} aria-current={active ? "page" : undefined}>
                  <Icon className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1">{label}</span>
                  {badge > 0 && (
                    <span className="rounded-full bg-gold px-1.5 text-xs text-gold-foreground">
                      {badge}
                    </span>
                  )}
                </Link>
              </Button>
            );
          })}
          <Button
            variant="ghost"
            className="mt-3 w-full justify-start border-t"
            onClick={async () => {
              await qc.cancelQueries();
              qc.clear();
              await supabase.auth.signOut();
              navigate({ to: "/auth", replace: true });
            }}
          >
            <LogOut className="size-4" />
            {t("nav.signout")}
          </Button>
        </nav>
      </aside>}
      <main className="min-w-0">{children}</main>
    </div>
  );
}
