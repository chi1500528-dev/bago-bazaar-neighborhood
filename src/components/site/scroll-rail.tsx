import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ScrollRail({
  children,
  className,
  restorationId,
  selectedKey,
}: {
  selectedKey?: string | undefined;
  restorationId?: string;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const { t } = useApp();
  useEffect(() => {
    const track = ref.current;
    if (!track) return;
    const update = () =>
      setEdges({
        previous: track.scrollLeft > 1,
        next: track.scrollLeft + track.clientWidth < track.scrollWidth - 1,
      });
    const observer = typeof ResizeObserver==="undefined" ? null : new ResizeObserver(update);
    observer?.observe(track);
    for (const child of track.children) observer?.observe(child);
    update();
    track.addEventListener("scroll", update, { passive: true });
    return () => {
      observer?.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, [children]);
  // Only move the rail, never the document. Keep the user's own swipes until
  // the selection or available space changes.
  useEffect(() => {
    const track = ref.current;
    if (!track || !selectedKey) return;
    const selected = track.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!selected) return;
    const reveal = () => {
      const rail = track.getBoundingClientRect();
      const pill = selected.getBoundingClientRect();
      const inset = Math.min(28, Math.max(0, (rail.width - pill.width) / 2));
      if (pill.left < rail.left + inset) track.scrollLeft += pill.left - rail.left - inset;
      else if (pill.right > rail.right - inset) track.scrollLeft += pill.right - rail.right + inset;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(track);
    for (const child of track.children) observer.observe(child);
    return () => observer.disconnect();
  }, [selectedKey]);

  const move = (direction: number) => {
    const track = ref.current;
    if (!track) return;
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  return (
    <div className="group/rail relative min-w-0">
      <div
        className={`pointer-events-none absolute inset-x-0 top-1/2 z-10 hidden -translate-y-1/2 justify-between ${edges.previous || edges.next ? "md:flex" : ""}`}
      >
        <Button
          variant="outline"
          size="icon"
          className={cn(
            "pointer-events-auto border-hairline bg-surface shadow-lift",
            restorationId &&
              "size-10 rounded-full bg-primary-soft text-primary shadow-soft first:-translate-x-4 last:translate-x-4",
          )}
          aria-label={t("carousel.previous")}
          title={t("carousel.previous")}
          style={{ visibility: edges.previous ? "visible" : "hidden" }}
          onClick={() => move(-1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className={cn(
            "pointer-events-auto border-hairline bg-surface shadow-lift",
            restorationId &&
              "size-10 rounded-full bg-primary-soft text-primary shadow-soft first:-translate-x-4 last:translate-x-4",
          )}
          aria-label={t("carousel.next")}
          title={t("carousel.next")}
          style={{ visibility: edges.next ? "visible" : "hidden" }}
          onClick={() => move(1)}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <div
        ref={ref}
        data-scroll-restoration-id={restorationId}
        tabIndex={0}
        role="region"
        aria-label={t("carousel.next")}
        className={cn(
          "storefront-scroll flex min-w-0 max-w-full snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 focus-visible:outline-2 focus-visible:outline-ring",
          selectedKey && edges.previous && "mask-l-from-[calc(100%-1rem)]",
          selectedKey && edges.next && "mask-r-from-[calc(100%-1rem)]",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
