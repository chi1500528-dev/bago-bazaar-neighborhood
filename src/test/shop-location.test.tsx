import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mapEmbed, mapLink } from "@/lib/domain/shop-location";
import { ShopLocation } from "@/components/site/shop-location";
import { authReturnPath } from "@/lib/domain/auth-return";
vi.mock("@/lib/app-state", () => ({ useApp: () => ({ t: (key: string) => key }) }));
afterEach(cleanup);
const src = "https://www.google.com/maps/embed?pb=!1m2!2m1!1sBago%20Market";
const link = "https://www.google.com/maps/place/Bago";
it("stores only the embed URL and accepts a Maps place share URL", () => {
  expect(mapEmbed('<iframe src="' + src + '" width="600" loading="lazy"></iframe>')).toBe(src);
  expect(mapLink(link)).toBe(link);
  expect(mapLink("https://maps.app.goo.gl/Example")).toBeTruthy();
});
it.each([
  "javascript:alert(1)",
  "https://www.google.com.evil.net/maps/embed?pb=!1",
  "https://www.google.com@evil.example/maps/embed?pb=!1",
  "https://www.google.com/url?q=https://evil.example",
  "https://www.google.com/maps/place/../../url?x=y",
  "//www.google.com/maps/embed?pb=!1",
  "<iframe src='https://other.example'></iframe>",
  "<img src=x onerror=alert(1)>",
])("rejects %s", (raw) => {
  expect(mapEmbed(raw)).toBeNull();
  expect(mapLink(raw)).toBeNull();
});
it("loads an iframe only while expanded and omits disabled or unsafe locations", () => {
  const page = render(<ShopLocation shop={{ maps_open_url: link }} />);
  expect(screen.queryByRole("button")).toBeNull();
  page.rerender(<ShopLocation shop={{ maps_embed_url: src, maps_open_url: link }} />);
  const button = screen.getByRole("button");
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(document.querySelector("iframe")).toBeNull();
  fireEvent.click(button);
  expect(screen.getByTitle("shop.location")).toHaveAttribute("src", src);
  expect(screen.getByRole("link")).toHaveAttribute("href", link);
  fireEvent.click(button);
  expect(document.querySelector("iframe")).toBeNull();
});
it("keeps exact Follow destinations without allowing redirects", () => {
  for (const path of ["/categories", "/categories?category=food", "/shops/a?follow=1"]) {
    expect(authReturnPath(path)).toBe(path);
    expect(authReturnPath(path + "&next=//other.example")).toBeUndefined();
  }
});
