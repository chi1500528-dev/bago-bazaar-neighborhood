import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ScrollRail({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const { t } = useApp();
  useEffect(() => {
    const track = ref.current;
    if (!track) return;
    const update = () => setEdges({
      previous: track.scrollLeft > 1,
      next: track.scrollLeft + track.clientWidth < track.scrollWidth - 1,
    });
    const observer = new ResizeObserver(update);
    observer.observe(track);
    for (const child of track.children) observer.observe(child);
    update();
    track.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, [children]);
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
          className="pointer-events-auto border-hairline bg-surface shadow-lift"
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
          className="pointer-events-auto border-hairline bg-surface shadow-lift"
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
        tabIndex={0}
        role="region"
        aria-label={t("carousel.next")}
        className={cn(
          "storefront-scroll flex min-w-0 max-w-full snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 focus-visible:outline-2 focus-visible:outline-ring",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
