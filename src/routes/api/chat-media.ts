import { createFileRoute } from "@tanstack/react-router";
import { mediaRequest } from "@/lib/chat-media.server";
export const Route = createFileRoute("/api/chat-media")({
  server: {
    handlers: {
      GET: ({ request }) => mediaRequest(request),
      POST: ({ request }) => mediaRequest(request),
    },
  },
});
