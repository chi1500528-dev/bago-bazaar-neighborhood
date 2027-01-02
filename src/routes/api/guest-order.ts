import { evidenceRequest } from "@/lib/payment-evidence.server";
import { createFileRoute } from "@tanstack/react-router";
import { handleGuestOrder } from "@/lib/guest-order.server";
export const Route = createFileRoute("/api/guest-order")({
  server: {
    handlers: {
      GET: ({ request }) =>
        request.headers.get("x-payment-evidence") === "1"
          ? evidenceRequest(request)
          : handleGuestOrder(request),
      POST: ({ request }) =>
        request.headers.get("x-payment-evidence") === "1"
          ? evidenceRequest(request)
          : handleGuestOrder(request),
    },
  },
});
