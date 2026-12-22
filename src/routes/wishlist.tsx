import { createFileRoute } from "@tanstack/react-router";
import { AccountLayout } from "@/components/site/account-layout";
import { WishlistContent } from "@/components/site/wishlist-content";
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/wishlist")({
  // `q` is this page's own search over the account's saved products.
  // `q` and `stock` are this page's own search and filter over the account's saved products.
  validateSearch: (search: Record<string, unknown>): { q?: string; stock?: 1 } => {
    const q = search["q"];
    return {
      ...(typeof q === "string" && q.trim() ? { q: q.trim().slice(0, 100) } : {}),
      ...(search["stock"] === 1 || search["stock"] === "1" ? { stock: 1 as const } : {}),
    };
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
  const { q = "", stock } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RequireAuth>
      <AccountLayout>
        <WishlistContent
          words={q}
          inStockOnly={stock === 1}
          onInStockOnly={(on) =>
            void navigate({
              to: ".",
              search: (previous) => {
                const { stock: _old, ...rest } = previous;
                void _old;
                return on ? { ...rest, stock: 1 as const } : rest;
              },
              replace: true,
              resetScroll: false,
            })
          }
        />
      </AccountLayout>
    </RequireAuth>
  );
}
