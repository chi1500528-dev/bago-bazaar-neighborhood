import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { useMediaComposer } from "@/components/site/chat-media";

vi.mock("@/lib/app-state", () => ({ useApp: () => ({ t: (k: string) => k }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function Mic({ thread = "first" }: { thread?: string }) {
  const media = useMediaComposer(thread, "fixture", false, () => {});
  return (
    <>
      {media.mic}
      {media.preview}
    </>
  );
}

const release = vi.fn();
const stream = { getTracks: () => [{ stop: release }] };
const capture = vi.fn();
const start = vi.fn();
const request = () => fireEvent.click(screen.getByRole("button", { name: "chat.ui_record_voice" }));

beforeEach(() => {
  vi.stubGlobal(
    "navigator",
    Object.create(navigator, { mediaDevices: { value: { getUserMedia: capture } } }),
  );
  vi.stubGlobal(
    "MediaRecorder",
    class {
      stream = stream;
      state = "recording";
      start = start;
      mimeType = "audio/webm";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["synthetic"]) });
        this.onstop?.();
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("stops to a local voice preview and releases it without sending", async () => {
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = () => "blob:fixture";
      static override revokeObjectURL = revoke;
    },
  );
  const upload = vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
  capture.mockResolvedValue(stream);
  const view = render(<Mic />);
  request();
  fireEvent.click(await screen.findByRole("button", { name: "chat.ui_stop" }));
  expect(release).toHaveBeenCalled();
  const audio = view.container.querySelector("audio");
  expect(audio).toHaveAttribute("src", "blob:fixture");
  expect(audio).toHaveAttribute("controls");
  expect(audio).not.toHaveAttribute("autoplay");
  fireEvent.click(screen.getByRole("button", { name: "chat.remove_attachment" }));
  expect(revoke).toHaveBeenCalledWith("blob:fixture");
  expect(upload).not.toHaveBeenCalled();
});

it("requests audio only on tap, handles denial and permits a fresh attempt", async () => {
  capture
    .mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"))
    .mockResolvedValue(stream);
  render(<Mic />);
  expect(capture).not.toHaveBeenCalled();
  request();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("chat.ui_recording_unavailable_check_microphone"),
  );
  expect(start).not.toHaveBeenCalled();
  request();
  await screen.findByRole("status");
  expect(capture).toHaveBeenLastCalledWith({ audio: true });
  fireEvent.click(screen.getByRole("button", { name: "chat.remove_attachment" }));
  expect(release).toHaveBeenCalled();
  expect(screen.queryByRole("status")).toBeNull();
});

it.each(["unmount", "switch", "background"])(
  "drops late grants after %s, including double taps",
  async (action) => {
    let grant!: (value: typeof stream) => void;
    capture.mockReturnValue(
      new Promise((resolve) => {
        grant = resolve;
      }),
    );
    const view = render(<Mic />);
    request();
    request();
    expect(capture).toHaveBeenCalledTimes(1);
    if (action === "unmount") view.unmount();
    else if (action === "background") fireEvent(window, new Event("pagehide"));
    else view.rerender(<Mic thread="second" />);
    await act(async () => grant(stream));
    expect(release).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  },
);

it.each(["switch", "background"])(
  "releases the microphone during recording on %s",
  async (action) => {
    capture.mockResolvedValue(stream);
    const view = render(<Mic />);
    request();
    await screen.findByRole("status");
    if (action === "background") fireEvent(window, new Event("pagehide"));
    else view.rerender(<Mic thread="second" />);
    expect(release).toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  },
);

it("shows the existing fallback if the WebView has no recorder", async () => {
  vi.stubGlobal("MediaRecorder", undefined);
  render(<Mic />);
  request();
  expect(capture).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith("chat.ui_recording_unavailable_check_microphone");
});
