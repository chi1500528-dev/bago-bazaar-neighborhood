import { queryOptions } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type Role = "admin" | "merchant" | "customer";

export const rolesQuery = (session: Session | null) =>
  queryOptions({
    queryKey: ["roles", session?.user.id],
    enabled: !!session,
    retry: false,
    queryFn: async (): Promise<Role[]> => {
      if (!session) return [];
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .setHeader("Authorization", `Bearer ${session.access_token}`);
      if (error) throw error;
      return data.map(({ role }) => role);
    },
  });
