import { queryOptions } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { startupRead } from "./startup";

export type Role = "admin" | "merchant" | "customer";

export const rolesQuery = (session: Session | null) =>
  queryOptions({
    queryKey: ["roles", session?.user.id],
    enabled: !!session,
    networkMode: "always",
    retry: false,
    refetchOnMount: "always",
    queryFn: async ({ signal }): Promise<Role[]> => {
      if (!session) return [];
      const data = await startupRead(
        (attempt) =>
          supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", session.user.id)
            .setHeader("Authorization", `Bearer ${session.access_token}`)
            .retry(false)
            .abortSignal(attempt),
        signal,
      );
      return data.map(({ role }) => role);
    },
  });
