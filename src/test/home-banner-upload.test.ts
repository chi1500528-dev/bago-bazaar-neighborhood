import { afterEach, expect, it, vi } from "vitest";
import { uploadMedia } from "@/lib/media";

const upload = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ upload }) } },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("accepts a 5 MiB banner and rejects oversized or empty images before upload", async () => {
  const limit = 5242880;
  const file = (size: number) => new File([new Uint8Array(size)], "ad.png", { type: "image/png" });
  const decode = vi
    .fn()
    .mockResolvedValueOnce({ close: vi.fn() })
    .mockRejectedValue(new Error("compression unavailable"));
  vi.stubGlobal("createImageBitmap", decode);
  for (const size of [0, limit + 1]) {
    await expect(uploadMedia("admin", file(size), true)).rejects.toThrow("invalid-banner");
  }
  expect(decode).not.toHaveBeenCalled();
  const image = file(limit);
  await expect(uploadMedia("admin", image, true)).resolves.toMatch(
    /^home-banners\/admin\/.+\.png$/,
  );
  expect(upload).toHaveBeenCalledTimes(1);
  expect(upload.mock.calls[0]?.[1]).toBe(image);
});

it("reports a storage failure as an upload failure without the server's wording", async () => {
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ close: vi.fn() }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  upload.mockResolvedValueOnce({ error: { message: "new row violates row-level security policy" } });
  const image = new File([new Uint8Array(2500)], "ad.webp", { type: "image/webp" });
  await expect(uploadMedia("admin", image, true)).rejects.toThrow(/^upload-failed$/);
});
