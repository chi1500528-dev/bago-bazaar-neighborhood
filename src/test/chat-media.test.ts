import { it, expect, vi } from "vitest";
import { validInput, mediaRequest } from "@/lib/chat-media.server";
const auth = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { auth: { getUser: auth }, rpc },
}));
const id = "11111111-1111-4111-8111-111111111111";
const req = (data = "data") =>
  new Request("http://localhost/api/chat-media", {
    method: "POST",
    body: data,
    headers: {
      authorization: "Bearer fake",
      "x-thread": id,
      "x-message": id,
      "content-type": "image/jpeg",
    },
  });
it("rejects spoofing, scripts, arbitrary data and mixed containers", () => {
  expect(validInput("audio/webm", Uint8Array.from([26, 69, 223, 163]))).toBe(true);
  expect(validInput("image/jpeg", new TextEncoder().encode("<svg/>"))).toBe(false);
  expect(validInput("image/svg+xml", new TextEncoder().encode("<svg/>"))).toBe(false);
  expect(validInput("video/mp4", new TextEncoder().encode("OggS"))).toBe(false);
});
it("never commits bytes for missing authentication, rejected membership or invalid media", async () => {
  expect((await mediaRequest(new Request("http://localhost/api/chat-media"))).status).toBe(401);
  auth.mockResolvedValue({ data: { user: { id } } });
  rpc.mockResolvedValueOnce({ data: null, error: {} }).mockResolvedValue({ data: true });
  expect((await mediaRequest(req())).status).toBe(400);
  vi.stubEnv("CHAT_FFMPEG", "not-executed");
  try {
    expect((await mediaRequest(req())).status).toBe(400);
  } finally {
    vi.unstubAllEnvs();
  }
  expect(rpc.mock.calls.map((call) => call[1].op)).toEqual(["check", "check"]);
});
