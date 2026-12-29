import { ShopGlyph } from "@/components/site/shopping-icon";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { RequireAuth, WorkspaceSwitcher } from "@/components/site/shell";
import { StartupRetry } from "@/components/site/startup-retry";
import { useApp } from "@/lib/app-state";
import { useStaffShops } from "@/lib/staff-access";
export const Route = createFileRoute("/staff/choose")({ component: Choose });
function Choose() {
  const { session, t } = useApp();
  const shops = useStaffShops(session?.user.id, true);
  return (
    <main className="min-h-screen bg-page-canvas px-4 pt-[calc(1.5rem+env(safe-area-inset-top))]">
      <RequireAuth>
        <div className="mx-auto grid max-w-xl gap-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-primary font-semibold">{t("staff.workspace")}</p>
              <h1 className="text-xl font-bold">{t("staff.choose")}</h1>
            </div>
            <WorkspaceSwitcher active="staff" />
          </header>
          {shops.isFetching ? (
            <p role="status" className="py-6 text-center text-muted-foreground">{t("common.loading")}</p>
          ) : shops.isError ? (
            <StartupRetry onRetry={() => void shops.refetch()} />
          ) : shops.data?.length ? (
            shops.data.map((s) => (
              <Link
                key={s.membership}
                className="surface flex min-h-11 items-center gap-3 p-3 focus-visible:outline-2 focus-visible:outline-ring"
                to="/staff/workspace/$slug"
                params={{ slug: s.slug }}
                replace
              >
                <ShopGlyph aria-hidden className="text-primary" />
                <span className="min-w-0 flex-1 wrap-anywhere font-semibold">{s.shop}</span>
                <ChevronRight aria-hidden />
              </Link>
            ))
          ) : (
            <p role="status" className="surface mx-auto my-4 max-w-md p-4 text-center">{t("staff.noAccess")}</p>
          )}
        </div>
      </RequireAuth>
    </main>
  );
}
