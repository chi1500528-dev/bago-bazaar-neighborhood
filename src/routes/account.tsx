import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/site/account-page";
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "My account · Bago Market" },
      { name: "description", content: "Manage your Bago Market profile, settings and language." },
      { property: "og:title", content: "My account · Bago Market" },
      { property: "og:description", content: "Your Bago Market account settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <AccountPage />
    </RequireAuth>
  ),
});
