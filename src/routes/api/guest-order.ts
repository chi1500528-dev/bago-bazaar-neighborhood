import { createFileRoute } from "@tanstack/react-router";
import { handleGuestOrder } from "@/lib/guest-order.server";
export const Route = createFileRoute("/api/guest-order")({
  server: {
    handlers: {
      GET: ({ request }) => handleGuestOrder(request),
      POST: ({ request }) => handleGuestOrder(request),
    },
  },
});
