import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const camera = vi.hoisted(() => ({ inView: null as string | null }));

vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    lang: "en",
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
  }),
}));
vi.mock("@/lib/barcode-decode", async (original) => ({
  ...(await original<typeof import("@/lib/barcode-decode")>()),
  createFrameReader: async () => async () => camera.inView,
}));

import { BarcodeScanner } from "@/components/site/barcode-scanner";

const en = (key: Parameters<typeof translate>[1]) => translate("en", key);
const stopTrack = vi.fn();
const getUserMedia = vi.fn();

function failure(name: string) {
  const error = new Error(name);
  error.name = name;
  return error;
}

beforeEach(() => {
  camera.inView = null;
  getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  stopTrack.mockReset();
  getUserMedia.mockReset();
});

describe("camera barcode scanner", () => {
  it("does not touch the camera until it is opened", () => {
    render(<BarcodeScanner open={false} onClose={() => {}} onRead={() => {}} />);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("prefers the rear camera and never asks for sound", async () => {
    render(<BarcodeScanner open onClose={() => {}} onRead={() => {}} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    const request = getUserMedia.mock.calls[0]![0];
    expect(request.audio).toBe(false);
    expect(request.video.facingMode).toEqual({ ideal: "environment" });
  });

  it.each([
    ["NotAllowedError", "scan.denied"],
    ["NotFoundError", "scan.no_camera"],
    ["NotReadableError", "scan.error"],
  ] as const)("explains %s and keeps manual entry", async (name, key) => {
    getUserMedia.mockRejectedValue(failure(name));
    const onRead = vi.fn();
    render(<BarcodeScanner open onClose={() => {}} onRead={onRead} />);
    expect(await screen.findByText(en(key))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(en("scan.manual")), { target: { value: "00123" } });
    fireEvent.click(screen.getByRole("button", { name: en("scan.use_code") }));
    await waitFor(() => expect(onRead).toHaveBeenCalledWith("00123"));
  });

  it("says so when the device has no camera support at all", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
    render(<BarcodeScanner open onClose={() => {}} onRead={() => {}} />);
    expect(await screen.findByText(en("scan.unsupported"))).toBeInTheDocument();
  });

  it("reads a label held in view once, and again only after Scan next", async () => {
    camera.inView = "00123";
    const onRead = vi.fn(async (code: string) => ({ ok: true, message: `Added ${code}` }));
    render(<BarcodeScanner open onClose={() => {}} onRead={onRead} />);
    expect(await screen.findByText("Added 00123")).toBeInTheDocument();
    // Several more camera frames pass with the label still in view.
    await act(async () => new Promise((r) => setTimeout(r, 600)));
    expect(onRead).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: en("scan.next") }));
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(2));
    await act(async () => new Promise((r) => setTimeout(r, 400)));
    expect(onRead).toHaveBeenCalledTimes(2);
  });

  it("releases the camera when closed", async () => {
    const view = render(<BarcodeScanner open onClose={() => {}} onRead={() => {}} />);
    expect(await screen.findByText(en("scan.hint"))).toBeInTheDocument();
    view.rerender(<BarcodeScanner open={false} onClose={() => {}} onRead={() => {}} />);
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  it("releases the camera when the screen goes away", async () => {
    const view = render(<BarcodeScanner open onClose={() => {}} onRead={() => {}} />);
    expect(await screen.findByText(en("scan.hint"))).toBeInTheDocument();
    view.unmount();
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  it("stops a running scan on background and never restarts it silently", async () => {
    const close = vi.fn();
    render(<BarcodeScanner open onClose={close} onRead={vi.fn()} />);
    await screen.findByText(en("scan.hint"));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    expect(close).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it.each(["close", "pagehide"])("drops a late grant after %s", async (reason) => {
    let grant!: (s: MediaStream) => void;
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((resolve) => (grant = resolve)));
    const read = vi.fn();
    const view = render(<BarcodeScanner open onClose={vi.fn()} onRead={read} />);
    if (reason === "close") view.unmount();
    else fireEvent(window, new Event("pagehide"));
    await act(async () =>
      grant({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream),
    );
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
});
