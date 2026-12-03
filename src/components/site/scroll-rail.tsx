import { useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";

export function ScrollRail({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useApp();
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
    <div className="min-w-0">
      <div className="mb-2 hidden justify-end gap-1 md:flex">
        <Button
          variant="outline"
          size="icon"
          aria-label={t("carousel.previous")}
          title={t("carousel.previous")}
          onClick={() => move(-1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("carousel.next")}
          title={t("carousel.next")}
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
        className="storefront-scroll flex min-w-0 max-w-full snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {children}
      </div>
    </div>
  );
}
