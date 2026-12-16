import { useEffect, useRef, useState, type ReactNode } from "react";
import "./category-turn.css";

// The still is frame 18. Only decode the 37-view strip on first mouse entry.
export function CategoryTurn({
  slug,
  motion,
  fallback,
}: {
  slug: string;
  motion: boolean;
  fallback: ReactNode;
}) {
  const [missing, setMissing] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const src = "/bago-assets/category-pilot/" + encodeURIComponent(slug);
  useEffect(() => {
    const surface = ref.current;
    const link = surface?.closest<HTMLElement>("a, button");
    if (!motion || !surface || !link) return;
    let hovered = false,
      ready = false,
      requested = false;
    let frame = 0,
      angle = 0,
      start = 0,
      from = 0;
    const cycle = slug === "food" || slug === "baby" ? 2600 : 2400;
    let strip: HTMLImageElement | undefined;
    const target = link;
    function tick(now: number) {
      const elapsed = Math.max(0, now - start);
      if (hovered) {
        // Hold the current view while the backdrop retracts, even on quick re-entry.
        const phase = Math.asin(from / 18);
        angle = 18 * Math.sin(phase + (Math.max(0, elapsed - 190) * 2 * Math.PI) / cycle);
      } else {
        angle = from * Math.pow(Math.max(0, 1 - elapsed / 225), 2);
      }
      if (ready && surface) {
        surface.style.backgroundPositionX = ((18 + Math.round(angle)) * 100) / 36 + "%";
      }
      if (hovered || angle !== 0) frame = requestAnimationFrame(tick);
    }
    function restart() {
      cancelAnimationFrame(frame);
      start = performance.now();
      from = angle;
      frame = requestAnimationFrame(tick);
    }
    function enter(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      hovered = true;
      target.dataset["playing"] = "true";
      window.addEventListener("blur", leave);
      if (ready) restart();
      else if (!requested) {
        requested = true;
        const image = new Image();
        strip = image;
        image.onload = () => {
          ready = true;
          surface!.style.backgroundImage = 'url("' + image.src + '")';
          surface!.classList.add("turn-loaded");
          if (hovered) restart();
        };
        image.onerror = () => {
          requested = false;
          leave();
        };
        image.src = src + "-turn.webp";
      }
    }
    function leave() {
      hovered = false;
      delete target.dataset["playing"];
      window.removeEventListener("blur", leave);
      if (ready) restart();
    }
    link.addEventListener("pointerenter", enter);
    link.addEventListener("pointerleave", leave);
    link.addEventListener("pointercancel", leave);
    return () => {
      delete target.dataset["playing"];
      if (strip) {
        strip.onload = null;
        strip.onerror = null;
      }
      cancelAnimationFrame(frame);
      surface.style.backgroundImage = "";
      surface.style.backgroundPositionX = "";
      surface.classList.remove("turn-loaded");
      link.removeEventListener("pointerenter", enter);
      link.removeEventListener("pointerleave", leave);
      link.removeEventListener("pointercancel", leave);
      window.removeEventListener("blur", leave);
    };
  }, [src, motion, slug, missing]);
  if (missing)
    return (
      <span className="grid size-full place-items-center overflow-hidden rounded-full bg-card text-primary">
        {fallback}
      </span>
    );
  return (
    <span className="category-turn" data-object={slug} aria-hidden="true">
      <span className="turn-product" ref={ref}>
        <img
          loading="lazy"
          onError={() => setMissing(true)}
          src={src + ".webp"}
          width="108"
          height="108"
          alt=""
        />
      </span>
    </span>
  );
}
