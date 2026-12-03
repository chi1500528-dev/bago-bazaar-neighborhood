import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { clearOwnWishlist } from "@/lib/customer-shopping";
import { AccountLayout } from "@/components/site/account-layout";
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
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/wishlist")({
  head: () => ({
    meta: [
      { title: "My wish list · Bago Market" },
      { name: "description", content: "Products you saved for later on Bago Market." },
      { property: "og:title", content: "My wish list · Bago Market" },
      { property: "og:description", content: "Products you saved for later." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <Wishlist />
    </RequireAuth>
  ),
});

function Wishlist() {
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
  const { add, dialog } = useAddToCart();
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
  return (
    <AccountLayout>
      <div className="space-y-4">
        {dialog}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <Heart className="size-6 text-primary" />
              {t("wish.title")}
            </h1>
            {q.data && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t("wish.count", { n: q.data.length })}
              </p>
            )}
          </div>
          {!!q.data?.length && (
            <Button variant="outline" disabled={clear.isPending} onClick={() => setConfirm(true)}>
              {t("wish.clear")}
            </Button>
          )}
        </div>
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
        ) : !(q.data ?? []).length ? (
          <EmptyState
            text={t("wish.empty")}
            action={
              <Button asChild>
                <Link to="/search">{t("shopping.continue")}</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {(q.data ?? []).map((p) => (
              <ProductCard key={p.id} p={p} onAdd={add} />
            ))}
          </div>
        )}
      </div>
    </AccountLayout>
  );
}
