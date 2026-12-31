import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useChatReceipts } from "@/lib/use-chat-receipts";
import { rpc } from "@/lib/use-chat-context";

vi.mock("@/lib/use-chat-context", () => ({ rpc: vi.fn() }));
let intersect: (visible: boolean) => void;
let focused = true,
  covered = false;
function Fixture() {
  const ref = useRef<HTMLDivElement>(null);
  useChatReceipts(ref, "account", "thread", "one");
  return (
    <div ref={ref}>
      <div data-chat-message="one">Incoming</div>
      <div data-chat-message="two">Own</div>
    </div>
  );
}
const tick = (ms = 550) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
beforeEach(() => {
  focused = true;
  covered = false;
  vi.useFakeTimers();
  vi.mocked(rpc).mockResolvedValue(true);
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 250,
    height: 64,
    bottom: 64,
  } as DOMRect);
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: () => (covered ? document.body : document.querySelector('[data-chat-message="one"]')),
  });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private callback: (items: unknown[]) => void) {}
      observe(target: Element) {
        expect(target.getAttribute("data-chat-message")).toBe("one");
        intersect = (isIntersecting) => this.callback([{ target, isIntersecting }]);
      }
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  Reflect.deleteProperty(document, "elementFromPoint");
});
it("doesn't acknowledge background, covered, briefly visible or offscreen messages", async () => {
  render(<Fixture />);
  focused = false;
  intersect(true);
  await tick();
  focused = true;
  covered = true;
  window.dispatchEvent(new Event("focus"));
  await tick();
  covered = false;
  intersect(true);
  await tick(240);
  intersect(false);
  await tick();
  expect(rpc).not.toHaveBeenCalled();
  intersect(true);
  await tick();
  expect(rpc).toHaveBeenCalledExactlyOnceWith("seen", {
    viewer: "account",
    c: "thread",
    ids: ["one"],
  });
  intersect(false);
  intersect(true);
  await tick();
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("only retries a failed receipt while visible and stops when the thread closes", async () => {
  vi.mocked(rpc).mockRejectedValueOnce(Error("offline"));
  const view = render(<Fixture />);
  intersect(true);
  await tick();
  intersect(false);
  await tick(8500);
  expect(rpc).toHaveBeenCalledTimes(1);
  intersect(true);
  await tick();
  expect(rpc).toHaveBeenCalledTimes(2);
  view.unmount();
  await tick(1000);
  expect(rpc).toHaveBeenCalledTimes(2);
});
it("cancels the visibility timer on thread exit", async () => {
  const view = render(<Fixture />);
  intersect(true);
  view.unmount();
  await tick();
  expect(rpc).not.toHaveBeenCalled();
});
