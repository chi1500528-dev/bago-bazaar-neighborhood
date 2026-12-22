import { createFileRoute } from "@tanstack/react-router";
import { AccountLayout } from "@/components/site/account-layout";
import { WishlistContent } from "@/components/site/wishlist-content";
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/wishlist")({
  // `q` is this page's own search over the account's saved products.
  validateSearch: (search: Record<string, unknown>): { q?: string } => {
    const q = search["q"];
    return typeof q === "string" && q.trim() ? { q: q.trim().slice(0, 100) } : {};
  },
  head: () => ({
    meta: [
      { title: "Saved · Bago Market" },
      { name: "description", content: "Products you saved for later on Bago Market." },
      { property: "og:title", content: "Saved · Bago Market" },
      { property: "og:description", content: "Products you saved for later." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Saved,
});

function Saved() {
  const { q = "" } = Route.useSearch();
  return (
    <RequireAuth>
      <AccountLayout>
        <WishlistContent words={q} />
      </AccountLayout>
    </RequireAuth>
  );
}
