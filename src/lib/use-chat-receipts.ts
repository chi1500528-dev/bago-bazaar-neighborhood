import { useEffect, useRef, type RefObject } from "react";
import { rpc } from "./use-chat-context";

// Inbox flags can be changed manually. A receipt requires a bubble actually on
// screen in the focused, unobstructed thread. Do not infer reads from scrolling.
export function useChatReceipts(
  scrollBox: RefObject<HTMLElement | null>,
  viewer: string,
  c: string,
  eligible: string,
) {
  // Thread is keyed by account, shop, side and conversation.
  const acknowledged = useRef(new Set<string>());
  useEffect(() => {
    const root = scrollBox.current;
    if (!root || !eligible || typeof IntersectionObserver === "undefined") return;
    const ready = new Set(eligible.split(","));
    const visible = new Set<HTMLElement>();
    let timer: number | undefined;
    let active = true;
    let sending = false;
    const focused = () =>
      !document.hidden && document.hasFocus() && !root.closest('[inert],[aria-hidden="true"]');
    function schedule(delay = 500) {
      window.clearTimeout(timer);
      if (active && !sending && visible.size && focused()) timer = window.setTimeout(flush, delay);
    }
    async function flush() {
      if (!active || !focused() || sending) return;
      const frame = root!.getBoundingClientRect();
      const ids: string[] = [];
      for (const el of visible) {
        const id = el.dataset["chatMessage"]!;
        if (!el.isConnected || acknowledged.current.has(id)) continue;
        const bounds = el.getBoundingClientRect();
        const top = Math.max(frame.top, bounds.top, 0);
        const bottom = Math.min(frame.bottom, bounds.bottom, window.innerHeight);
        if (bottom <= top || bottom - top < Math.min(bounds.height, frame.height) * 0.6) continue;
        const hit = document.elementFromPoint(bounds.left + bounds.width / 2, (top + bottom) / 2);
        if (hit && el.contains(hit)) ids.push(id);
      }
      if (!ids.length) return;
      sending = true;
      try {
        if (await rpc<boolean>("seen", { c, viewer, ids })) {
          for (const id of ids) acknowledged.current.add(id);
        }
      } catch {
        // A lost acknowledgement is idempotent. Recheck visibility before retry.
        sending = false;
        schedule(8000);
        return;
      }
      sending = false;
      schedule();
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const item of entries) {
          const el = item.target as HTMLElement;
          if (item.isIntersecting) visible.add(el);
          else visible.delete(el);
        }
        schedule();
      },
      { root, threshold: [0, 0.6, 1] },
    );
    const recheck = () => schedule();
    for (const node of root.querySelectorAll<HTMLElement>("[data-chat-message]")) {
      if (ready.has(node.dataset["chatMessage"]!)) observer.observe(node);
    }
    root.addEventListener("scroll", recheck, { passive: true });
    document.addEventListener("focusin", recheck);
    document.addEventListener("visibilitychange", recheck);
    for (const event of ["focus", "blur", "online", "resize"])
      window.addEventListener(event, recheck);
    return () => {
      active = false;
      observer.disconnect();
      window.clearTimeout(timer);
      root.removeEventListener("scroll", recheck);
      document.removeEventListener("focusin", recheck);
      document.removeEventListener("visibilitychange", recheck);
      for (const event of ["focus", "blur", "online", "resize"])
        window.removeEventListener(event, recheck);
    };
  }, [scrollBox, viewer, c, eligible]);
}
