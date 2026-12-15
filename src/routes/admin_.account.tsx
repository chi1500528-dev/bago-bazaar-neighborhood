import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/site/account-page";
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/admin_/account")({
  head: () => ({
    meta: [
      { title: "Admin account · Bago Market" },
      { name: "description", content: "Manage your Bago Market profile, settings and language." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Admin account · Bago Market" },
      { property: "og:description", content: "Your Bago Market account settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth role="admin">
      <AccountPage workspace="admin" />
    </RequireAuth>
  ),
});
