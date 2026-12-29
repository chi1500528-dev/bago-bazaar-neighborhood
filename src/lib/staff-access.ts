import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { startupRead } from "./startup";
// Local extension until the optional migration is approved and types regenerated.
type StaffDB = {
  public: Omit<Database["public"], "Functions"> & {
    Functions: {
      staff_access_v1: {
        Args: { action: string; args: Record<string, unknown> };
        Returns: unknown;
      };
    };
  };
};
export async function staffAccess<T>(action: string, args: Record<string, unknown>) {
  const { data, error } = await (supabase as unknown as SupabaseClient<StaffDB>).rpc(
    "staff_access_v1",
    { action, args },
  );
  if (error) throw new Error("Unavailable");
  return data as T | null;
}

export const staffTools = [
  "orders",
  "manage",
  "pos",
  "adjust",
  "products",
  "stock",
  "reports",
  "chat",
] as const;
export type Tool = (typeof staffTools)[number];
export type Assignment = {
  slug: string;
  shop: string;
  name: string;
  membership: string;
  orders: boolean;
  tools: Tool[];
};
export const toolLabels = {
  orders: "merchant.orders",
  manage: "staff.manage",
  pos: "pos.tab",
  adjust: "staff.adjust",
  products: "merchant.products",
  stock: "staff.editStock",
  reports: "rep.tab",
  chat: "chat.title",
} as const;
export const primaryTools = ["pos", "orders", "products", "reports", "chat"] as const;
export type StaffTab = (typeof primaryTools)[number];
export function permittedTabs(shop: Assignment) {
  return primaryTools.filter((k) =>
    k === "orders"
      ? shop.orders || shop.tools.includes("manage")
      : shop.tools.includes(k) || (k === "products" && shop.tools.includes("stock")),
  );
}
export const permissionGroups: Tool[][] = [
  ["pos", "adjust"],
  ["orders", "manage"],
  ["products", "stock"],
  ["reports"],
  ["chat"],
];
// Null indicates an unverified/unavailable identity. Only [] means no assignments.
async function readAssignments({ signal }: { signal: AbortSignal }) {
  const data = await startupRead(
    (attempt) =>
      (supabase as unknown as SupabaseClient<StaffDB>)
        .rpc("staff_access_v1", { action: "workspaces", args: {} })
        .abortSignal(attempt),
    signal,
  );
  if (!Array.isArray(data)) throw new Error("Invalid workspace response");
  return data as Assignment[];
}

export function useStaffShops(account?: string, refresh = false) {
  return useQuery({
    queryKey: ["staff-workspaces", account],
    enabled: !!account,
    networkMode: "always",
    queryFn: readAssignments,
    staleTime: 15000,
    refetchInterval: refresh ? 30000 : false,
    refetchOnMount: refresh ? "always" : true,
    refetchOnWindowFocus: "always",
    retry: false,
  });
}

// Resolve sign-in from a new server read, never from the switcher's cached membership.
export function useStaffLanding(account?: string) {
  const check = useQuery({
    queryKey: ["staff-landing", account],
    enabled: !!account,
    gcTime: 0,
    retry: false,
    refetchOnMount: "always",
    networkMode: "always",
    queryFn: readAssignments,
  });
  const all = check.data ?? [];
  const waiting = !!account && (check.isPending || check.isFetching);
  const failed = !!account && check.isError;
  let destination: string | undefined;
  if (account && !waiting && !failed && all.length) {
    let last: string | null = null;
    try {
      last = localStorage.getItem("bm.lastStaff." + account);
    } catch {
      /* picker */
    }
    const choice = all.length === 1 ? all[0] : all.find((m) => m.membership === last);
    destination = choice ? "/staff/workspace/" + encodeURIComponent(choice.slug) : "/staff/choose";
  }
  return { waiting, failed, destination };
}
