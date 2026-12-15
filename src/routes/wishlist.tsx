import { createFileRoute } from "@tanstack/react-router";
import { AccountLayout } from "@/components/site/account-layout";
import { WishlistContent } from "@/components/site/wishlist-content";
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
      <AccountLayout>
        <WishlistContent />
      </AccountLayout>
    </RequireAuth>
  ),
});
