import { Link } from "@tanstack/react-router";
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { clearOwnWishlist } from "@/lib/customer-shopping";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import { PRODUCT_FIELDS, type Product } from "@/lib/queries";
import { EmptyState } from "@/components/site/bits";
import { ProductCard, useAddToCart } from "@/components/site/cards";
export function WishlistContent({
  onOpen,
  words = "",
  inStockOnly = false,
  onInStockOnly,
}: {
  /** The Saved page's own filter: hides saved products that are out of stock. */
  inStockOnly?: boolean;
  onInStockOnly?: (on: boolean) => void;
  onOpen?: (p: Product) => void;
  /** The Saved page's own search: narrows this account's saved products by product or shop name. */
  words?: string;
}) {
  const { t, session } = useApp();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const clear = useMutation({
    mutationFn: async () => {
      if (!session) throw new Error("Authentication required");
      await clearOwnWishlist(session.user.id);
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["wishlist"] }),
        qc.invalidateQueries({ queryKey: ["wishlist-ids"] }),
      ]);
      setConfirm(false);
    },
    onError: () => toast.error(t("err.generic")),
  });
  const { add } = useAddToCart();
  const removing = useMutationState({
    filters: { mutationKey: ["save-product", session?.user.id], status: "pending" },
    select: (m) => m.state.variables as { id: string; add: boolean },
  })
    .filter((change) => !change.add)
    .map((change) => change.id);
  const q = useQuery({
    queryKey: ["wishlist", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      if (!session) return [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.from as any)("wishlist_items")
        .select(`created_at, products(${PRODUCT_FIELDS})`)
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as { products: Product | null }[])
        .map((r) => r.products)
        .filter(Boolean) as Product[];
    },
  });
  // A heart tapped off leaves the grid at once and returns if the removal fails.
  const saved = (q.data ?? []).filter((p) => !removing.includes(p.id));
  const needle = words.trim().toLowerCase();
  const shown = saved.filter(
    (p) =>
      (!inStockOnly || p.stock > 0) &&
      (!needle ||
        p.name.toLowerCase().includes(needle) ||
        p.shops.name.toLowerCase().includes(needle)),
  );
  return (
    <div className="space-y-3">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h1 className="min-w-0 text-base font-bold leading-relaxed text-heading desk:text-xl">
          {t("wish.heading")}
          {q.data && (
            <span className="ml-1.5 text-sm font-medium tabular-nums text-muted-foreground">
              ({saved.length})
            </span>
          )}
        </h1>
        {saved.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="relative h-8 min-h-0 shrink-0 rounded-full px-3 py-0 text-xs after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
            disabled={clear.isPending}
            onClick={() => setConfirm(true)}
          >
            {t("wish.clear")}
          </Button>
        )}
      </div>
      {onInStockOnly && saved.length > 0 && (
        <button
          type="button"
          aria-pressed={inStockOnly}
          onClick={() => onInStockOnly(!inStockOnly)}
          className={
            "relative inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring " +
            (inStockOnly
              ? "border-primary bg-primary text-primary-foreground"
              : "border-hairline bg-card text-foreground")
          }
        >
          {t("filter.in_stock")}
        </button>
      )}
      <AlertDialog
        open={confirm}
        onOpenChange={(open) => {
          if (!clear.isPending) setConfirm(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("wish.confirm")}</AlertDialogTitle>
            <AlertDialogDescription>{t("wish.confirm_hint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clear.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <Button
              disabled={clear.isPending}
              onClick={() => {
                if (!clear.isPending) clear.mutate();
              }}
            >
              {clear.isPending ? t("common.loading") : t("wish.clear")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {q.isLoading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : q.isError ? (
        <div role="alert">
          <p>{t("err.generic")}</p>
          <Button variant="outline" onClick={() => q.refetch()}>
            {t("shopping.retry")}
          </Button>
        </div>
      ) : !saved.length ? (
        <EmptyState
          text={t("wish.empty")}
          action={
            <Button asChild>
              <Link to="/search">{t("shopping.continue")}</Link>
            </Button>
          }
        />
      ) : !shown.length ? (
        <EmptyState text={t("wish.no_match")} />
      ) : (
        <div className="product-grid items-stretch">
          {shown.map((p) => (
            <ProductCard key={p.id} p={p} onAdd={add} {...(onOpen ? { onOpen } : {})} />
          ))}
        </div>
      )}
    </div>
  );
}
