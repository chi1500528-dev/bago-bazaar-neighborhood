import type { TKey } from "@/lib/i18n/dict";

export function authFeedback(error: {
  code?: string | undefined;
  status?: number | undefined;
}): TKey {
  if (error.status === 429) return "auth.rate_limited";
  switch (error.code) {
    case "invalid_credentials":
      return "auth.bad_credentials";
    case "email_not_confirmed":
      return "auth.email_unverified";
    case "otp_expired":
      return "auth.otp_invalid";
    case "session_not_found":
    case "session_expired":
      return "auth.reset_invalid";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "auth.rate_limited";
    case "weak_password":
      return "auth.pw_weak";
    case "same_password":
      return "auth.same_password";
    default:
      return "auth.service_error";
  }
}
