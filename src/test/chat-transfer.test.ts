import { afterEach, expect, it, vi } from "vitest";
import { transfer, issue, readPart } from "@/lib/chat-transfer";
const address = { token: "fixture-only", c: "thread", id: "one-send", reply: "quote" };
const blob = new Blob(["test"], { type: "image/jpeg" });
const ok = () => new Response(null, { status: 204 });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each(["paused", "daily", "capacity", "access", "busy"])(
  "fails before uploading on %s",
  async (reason) => {
    const x = vi.spyOn(XMLHttpRequest.prototype, "send");
    vi.stubGlobal(
      "fetch",
      async () => new Response(null, { status: 507, headers: { "X-Media-Error": reason } }),
    );
    expect(await transfer(address, blob, new AbortController().signal, vi.fn()).catch(issue)).toBe(
      "chat.media." + reason,
    );
    expect(x).not.toHaveBeenCalled();
  },
);
it("uses the original ID to check a lost ack before retrying", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(ok())
    .mockResolvedValueOnce(new Response(null, { headers: { "X-Media-Committed": "1" } }));
  vi.stubGlobal("fetch", fetch);
  const sent = vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function (
    this: XMLHttpRequest,
  ) {
    this.dispatchEvent(new ProgressEvent("loadend"));
  });
  const send = () => transfer(address, blob, new AbortController().signal, vi.fn());
  await expect(send()).rejects.toThrow("network");
  await send();
  expect(sent).toHaveBeenCalledTimes(1);
  for (const [, init] of fetch.mock.calls)
    expect(init.headers).toMatchObject({ "X-Message": "one-send", "X-Reply": "quote" });
});
it.each(["cancel", "timeout"])("handles a stalled upload with %s", async (scenario) => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => ok());
  const abort = vi.spyOn(XMLHttpRequest.prototype, "abort").mockImplementation(function (
    this: XMLHttpRequest,
  ) {
    this.dispatchEvent(new ProgressEvent("loadend"));
  });
  vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
  const controller = new AbortController();
  const result = transfer(address, blob, controller.signal, vi.fn()).catch(issue);
  await vi.advanceTimersByTimeAsync(1000);
  if (scenario === "cancel") controller.abort();
  else await vi.advanceTimersByTimeAsync(30000);
  expect(await result).toBe(scenario === "cancel" ? "chat.media.cancelled" : "chat.media.timeout");
  expect(abort).toHaveBeenCalledTimes(1);
});
it("reports real progress, waiting for 201 after bytes finish uploading", async () => {
  vi.stubGlobal("fetch", async () => ok());
  const sent: XMLHttpRequest[] = [];
  vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function (this: XMLHttpRequest) {
    sent.push(this);
    this.upload.dispatchEvent(
      new ProgressEvent("progress", { lengthComputable: true, loaded: 2, total: 4 }),
    );
    this.upload.dispatchEvent(new ProgressEvent("load"));
  });
  const ack = vi.fn(),
    progress = vi.fn();
  const result = transfer(address, blob, new AbortController().signal, progress).then(ack);
  await vi.waitFor(() => expect(progress).toHaveBeenCalledWith(100));
  expect(progress).toHaveBeenCalledWith(50);
  expect(ack).not.toHaveBeenCalled();
  const xhr = sent[0];
  Object.defineProperty(xhr, "status", { value: 201 });
  xhr!.dispatchEvent(new ProgressEvent("loadend"));
  await result;
  expect(ack).toHaveBeenCalledOnce();
});
it("keeps a bilingual caption in the bounded body, never the request headers", async () => {
  vi.stubGlobal("fetch", async () => ok());
  const headers = vi.spyOn(XMLHttpRequest.prototype, "setRequestHeader");
  const send = vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function (
    this: XMLHttpRequest,
  ) {
    Object.defineProperty(this, "status", { value: 201 });
    this.dispatchEvent(new ProgressEvent("loadend"));
  });
  const caption = "ဓာတ်ပုံ photo";
  await transfer(address, blob, new AbortController().signal, vi.fn(), caption);
  const length = new TextEncoder().encode(caption).length;
  expect(headers).toHaveBeenCalledWith("X-Caption-Bytes", String(length));
  expect(JSON.stringify(headers.mock.calls)).not.toContain(caption);
  expect(send.mock.calls[0]?.[0]).toHaveProperty("size", length + blob.size);
  await expect(
    transfer(
      address,
      new Blob([new Uint8Array(8388608)]),
      new AbortController().signal,
      vi.fn(),
      caption,
    ),
  ).rejects.toThrow("size");
  expect(send).toHaveBeenCalledOnce();
});

it("does not append the wrong range to a private video", async () => {
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response("abc", {
        status: 206,
        headers: { "content-type": "video/mp4", "content-range": "bytes 0-2/9" },
      }),
  );
  await expect(readPart(address, "video/mp4", new AbortController().signal, 3)).rejects.toThrow(
    "storage",
  );
});
