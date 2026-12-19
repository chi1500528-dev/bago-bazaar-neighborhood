import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { cn } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const wl = () => (supabase.from as any)("wishlist_items");

export function useWishlistIds() {
  const { session } = useApp();
  const pending = useMutationState({
    filters: { mutationKey: ["save-product", session?.user.id], status: "pending" },
    select: (m) => m.state.variables as { id: string; add: boolean },
  });
  const query = useQuery({
    queryKey: ["wishlist-ids", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const userId = session?.user.id;
      if (!userId) return new Set<string>();
      const { data, error } = await wl().select("product_id").eq("user_id", userId);
      if (error) throw error;
      return new Set<string>((data ?? []).map((r: { product_id: string }) => r.product_id));
    },
  });
  if (!pending.length || !query.data) return query;
  const data = new Set(query.data);
  for (const item of pending)
    if (item.add) data.add(item.id);
    else data.delete(item.id);
  return { ...query, data };
}

export function HeartButton({ productId, className }: { productId: string; className?: string }) {
  const { t, session } = useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const ids = useWishlistIds();
  const saved = !!ids.data?.has(productId);
  const m = useMutation({
    mutationKey: ["save-product", session?.user.id, productId],
    mutationFn: async ({ add, user }: { id: string; add: boolean; user: string }) => {
      const { error } = !add
        ? await wl().delete().eq("user_id", user).eq("product_id", productId)
        : await wl().insert({ user_id: user, product_id: productId });
      if (error) throw error;
    },
    onSuccess: async (_, { user, add, id }) => {
      const queryKey = ["wishlist-ids", user];
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<Set<string>>(queryKey, (prev) => {
        if (!prev) return prev;
        const next = new Set(prev);
        if (add) next.add(id);
        else next.delete(id);
        return next;
      });
      toast.success(add ? t("wish.added") : t("wish.removed"));
      void qc.invalidateQueries({ queryKey: ["wishlist", user] });
    },
    onError: () => toast.error(t("err.generic")),
  });
  return (
    <button
      type="button"
      aria-label={saved ? t("wish.remove") : t("wish.add")}
      aria-pressed={saved}
      disabled={m.isPending || (!!session && ids.isPending)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!session) {
          navigate({ to: "/auth" });
          return;
        }
        if (!qc.isMutating({ mutationKey: ["save-product", session.user.id, productId] }))
          m.mutate({ id: productId, add: !saved, user: session.user.id });
      }}
      className={cn(
        "grid size-9 place-items-center rounded-full bg-card/90 text-primary shadow-soft transition-colors hover:bg-card",
        className,
      )}
    >
      <Heart className={cn("size-[18px]", saved && "fill-current")} />
    </button>
  );
}
