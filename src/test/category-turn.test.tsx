import { cleanup, render, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CategoryTurn } from "@/components/site/category-turn";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(motion: boolean) {
  const frames: HTMLImageElement[] = [];
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        const frame = document.createElement("img");
        frames.push(frame);
        return frame;
      }
    },
  );
  const { getByRole, container } = render(
    <a href="/c/beauty">
      <CategoryTurn slug="beauty" motion={motion} fallback={<span>Original artwork</span>} />
      Beauty
    </a>,
  );
  const link = getByRole("link");
  const enter = (pointerType: string) =>
    fireEvent(link, Object.assign(new Event("pointerenter"), { pointerType }));
  return { link, frames, enter, container };
}

it("leaves the still on keyboard focus, touch and reduced motion", () => {
  const { frames, enter, link, container } = setup(true);
  link.focus();
  enter("touch");
  expect(frames.map((f) => f.src).filter(Boolean)).toEqual([]);
  expect(link.dataset["playing"]).toBeUndefined();
  expect(container.querySelector("img")?.getAttribute("src")).toBe(
    "/bago-assets/category-pilot/beauty.webp",
  );
  cleanup();
  const reduced = setup(false);
  reduced.enter("mouse");
  expect(reduced.frames.map((f) => f.src).filter(Boolean)).toEqual([]);
  expect(reduced.link.dataset["playing"]).toBeUndefined();
});

it("requests the strip only on mouse entry and keeps the still and link on failure", () => {
  const { frames, enter, link, container } = setup(true);
  expect(frames.map((f) => f.src).filter(Boolean)).toEqual([]);
  enter("mouse");
  expect(frames.map((f) => f.getAttribute("src")).filter(Boolean)).toEqual([
    "/bago-assets/category-pilot/beauty-turn.webp",
  ]);
  const strip = frames.find((f) => f.src)!;
  fireEvent.error(strip);
  expect(link.dataset["playing"]).toBeUndefined();
  expect(container.querySelector(".turn-loaded")).toBeNull();
  expect(container.querySelector("img")?.getAttribute("src")).toBe(
    "/bago-assets/category-pilot/beauty.webp",
  );
  expect(link.getAttribute("href")).toBe("/c/beauty");
});

it("reuses the same desktop hover animation on a Categories selection button", () => {
  const frames: HTMLImageElement[] = [];
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        const frame = document.createElement("img");
        frames.push(frame);
        return frame;
      }
    },
  );
  const { getByRole } = render(
    <button type="button">
      <CategoryTurn slug="food" motion fallback={<span>Original artwork</span>} />
      Food &amp; Restaurants
    </button>,
  );
  const button = getByRole("button", { name: "Food & Restaurants" });
  fireEvent(button, Object.assign(new Event("pointerenter"), { pointerType: "mouse" }));
  expect(button.dataset["playing"]).toBe("true");
  expect(frames.map((frame) => frame.getAttribute("src")).filter(Boolean)).toEqual([
    "/bago-assets/category-pilot/food-turn.webp",
  ]);
  fireEvent(button, Object.assign(new Event("pointerleave"), { pointerType: "mouse" }));
  expect(button.dataset["playing"]).toBeUndefined();
});
