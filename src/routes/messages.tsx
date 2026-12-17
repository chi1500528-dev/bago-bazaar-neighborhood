import { createFileRoute } from "@tanstack/react-router";
import { useApp } from "@/lib/app-state";
import { RequireAuth } from "@/components/site/shell";
import { ChatInbox } from "@/components/site/chat";

export const Route = createFileRoute("/messages")({
  head: () => ({
    meta: [
      { title: "Messages · Bago Market" },
      { name: "description", content: "Your chats with local shops on Bago Market." },
      { property: "og:title", content: "Messages · Bago Market" },
      { property: "og:description", content: "Ask shops about products directly." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <Messages />
    </RequireAuth>
  ),
});

function Messages() {
  const { t } = useApp();
  return (
    <div className="py-3 md:space-y-4 md:py-6">
      {/* Phones: the inbox itself fills the screen, so the title stays for screen readers only. */}
      <h1 className="text-xl font-bold max-md:sr-only">{t("chat.title")}</h1>
      <ChatInbox side="customer" />
    </div>
  );
}
