import { createFileRoute, Link } from "@tanstack/react-router";
import { Store, ChevronRight } from "lucide-react";
import { RequireAuth, WorkspaceSwitcher } from "@/components/site/shell";
import { Button } from "@/components/ui/button";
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
          <header className="flex items-center justify-between">
            <div>
              <p className="text-primary font-semibold">{t("staff.workspace")}</p>
              <h1 className="text-xl font-bold">{t("staff.choose")}</h1>
            </div>
            <WorkspaceSwitcher active="staff" />
          </header>
          {shops.isFetching ? (
            <p>{t("common.loading")}</p>
          ) : shops.isError ? (
            <Button onClick={() => void shops.refetch()}>{t("common.retry")}</Button>
          ) : shops.data?.length ? (
            shops.data.map((s) => (
              <Link
                key={s.membership}
                className="surface flex items-center gap-4 p-4"
                to="/staff/workspace/$slug"
                params={{ slug: s.slug }}
                replace
              >
                <Store aria-hidden className="text-primary" />
                <span className="min-w-0 flex-1 wrap-anywhere font-semibold">{s.shop}</span>
                <ChevronRight aria-hidden />
              </Link>
            ))
          ) : (
            <p>{t("staff.noAccess")}</p>
          )}
        </div>
      </RequireAuth>
    </main>
  );
}
