import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AccountPage } from "@/components/site/account-page";
import { RequireAuth } from "@/components/site/shell";
import { useApp } from "@/lib/app-state";

export const Route = createFileRoute("/merchant_/account")({
  head: () => ({
    meta: [
      { title: "My Shop account · Bago Market" },
      { name: "description", content: "Manage your Bago Market profile, settings and language." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "My Shop account · Bago Market" },
      { property: "og:description", content: "Your Bago Market account settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <ShopAccount />
    </RequireAuth>
  ),
});

/** Account inside My Shop. An account without a shop role gets the ordinary Account page. */
function ShopAccount() {
  const { roles, rolesReady, t } = useApp();
  if (!rolesReady)
    return (
      <p role="status" className="py-16 text-center text-sm text-muted-foreground">
        {t("common.loading")}
      </p>
    );
  if (!roles.includes("merchant")) return <Navigate to="/account" replace />;
  return <AccountPage workspace="shop" />;
}
