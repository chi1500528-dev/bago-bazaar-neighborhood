import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { RequireAuth, WorkspaceHeader } from "./shell";
import { useApp } from "@/lib/app-state";
import { StaffTools } from "./staff-tools";
import { useStaffShops } from "@/lib/staff-access";

export function StaffPage({ slug }: { slug: string }) {
  const { session, t } = useApp();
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
      <WorkspaceHeader workspace="staff" staffSlug={slug} />
      <main className="min-h-screen bg-page-canvas">
        <div className="container-page">
          {shops.isPending || (shops.isFetching && !shops.isFetchedAfterMount) ? (
            <p>{t("common.loading")}</p>
          ) : shops.isError ? (
            <Button onClick={() => void shops.refetch()}>{t("common.retry")}</Button>
          ) : selected ? (
            <StaffTools
              key={JSON.stringify([session?.user.id, selected.membership, slug])}
              shop={selected}
              account={session?.user.id ?? ""}
            />
          ) : (
            <p>{t("staff.noAccess")}</p>
          )}
        </div>
      </main>
    </RequireAuth>
  );
}
