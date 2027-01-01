import { useEffect, useRef } from "react";
import { StartupRetry } from "@/components/site/startup-retry";
import { RequireAuth, WorkspaceHeader } from "./shell";
import { useApp } from "@/lib/app-state";
import { StaffTools } from "./staff-tools";
import { useStaffShops } from "@/lib/staff-access";

export function StaffPage({ slug }: { slug: string }) {
  const { session, t } = useApp();
  const home = useRef<(() => void) | null>(null);
  const shops = useStaffShops(session?.user.id, true);
  const selected = shops.data?.find((s) => s.slug === slug);
  useEffect(() => {
    if (session && selected && !shops.isFetching && !shops.isError) {
      try {
        localStorage.setItem("bm.lastStaff." + session.user.id, selected.membership);
      } catch {
        /* storage optional */
      }
    }
  }, [session, selected, shops.isFetching, shops.isError]);
  return (
    <RequireAuth>
      <WorkspaceHeader workspace="staff" staffSlug={slug} onStaffHome={() => home.current?.()} />
      <main className="min-h-screen bg-page-canvas">
        <div className="container-page">
          {shops.isPending || (shops.isFetching && !shops.isFetchedAfterMount) ? (
            <p role="status" className="py-6 text-center text-muted-foreground">{t("common.loading")}</p>
          ) : shops.isError ? (
            <StartupRetry onRetry={() => void shops.refetch()} />
          ) : selected ? (
            <StaffTools
              key={JSON.stringify([session?.user.id, selected.membership, slug])}
              homeRef={home}
              shop={selected}
              account={session?.user.id ?? ""}
            />
          ) : (
            <p role="status" className="surface mx-auto my-4 max-w-md p-4 text-center">{t("staff.noAccess")}</p>
          )}
        </div>
      </main>
    </RequireAuth>
  );
}
