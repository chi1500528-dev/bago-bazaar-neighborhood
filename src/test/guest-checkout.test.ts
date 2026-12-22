import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import {
  GUEST_OPEN_ORDER_LIMIT,
  guestContactErrors,
  guestOrderAllowed,
  guestPhoneKey,
  guestStatusView,
} from "@/lib/domain/guest-checkout";
import { authReturnPath, shopChatReturn } from "@/lib/domain/auth-return";

const open = (key: string, phone = "09 123 456 789") => ({
  phone,
  status: "pending" as const,
  idempotencyKey: key,
});

it("allows at most two open guest orders per phone, ignoring finished ones", () => {
  expect(GUEST_OPEN_ORDER_LIMIT).toBe(2);
  const request = { phone: "09123456789", idempotencyKey: "new-request" };
  expect(guestOrderAllowed([open("a")], request)).toBe("ok");
  expect(guestOrderAllowed([open("a"), open("b")], request)).toBe("limit");
  expect(
    guestOrderAllowed(
      [open("a"), { ...open("b"), status: "completed" }, { ...open("c"), status: "cancelled" }],
      request,
    ),
  ).toBe("ok");
  expect(guestOrderAllowed([open("a"), open("b", "09 999 999 999")], request)).toBe("ok");
});

it("treats a retry of the same request as the same order, not a new slot", () => {
  expect(
    guestOrderAllowed([open("a"), open("b")], { phone: "09123456789", idempotencyKey: "b" }),
  ).toBe("replay");
});

it("asks for an address only for delivery", () => {
  const base = { name: "Ma Hla", phone: "09 123 456 789", address: "" };
  expect(guestContactErrors({ ...base, method: "pickup" })).toEqual([]);
  expect(guestContactErrors({ ...base, method: "delivery" })).toEqual(["address"]);
  expect(guestContactErrors({ name: " ", phone: "12", method: "pickup", address: "" })).toEqual([
    "name",
    "phone",
  ]);
});

it("shows Call shop only when the shop has a phone, and never customer details", () => {
  const order = {
    order_no: 12,
    status: "pending" as const,
    delivery_method: "pickup" as const,
    total: 6500,
    items: [{ name: "Phone case", quantity: 1, line_total: 6500 }],
    recipient_name: "Ma Hla",
    phone: "09123456789",
    address: "Secret street",
  };
  const withPhone = guestStatusView({ ...order, shop: { name: "Shop", phone: "09 555" } });
  const without = guestStatusView({ ...order, shop: { name: "Shop", phone: " " } });
  expect(withPhone.callShop).toBe("09 555");
  expect("callShop" in without).toBe(false);
  expect(JSON.stringify(withPhone)).not.toMatch(/Ma Hla|09123456789|Secret street/);
});

it("keeps the staged SQL server-only, off by default and at the same limit", () => {
  const sql = readFileSync(resolve("supabase/pending/guest-checkout.sql"), "utf8")
    .replace(/--[^\n]*/g, "")
    .replace(/\s+/g, " ");
  expect(sql).not.toMatch(/v_shop\.slug|p_shop_id\s*(?:=|<>|!=)\s*'/);
  expect(sql).toContain(
    "v_shop.status is distinct from 'approved' or v_shop.is_active is not true",
  );
  expect(sql).toContain("v_shop.offers_delivery is not true");
  expect(sql).toContain("v_shop.offers_pickup is not true");
  expect(sql).toContain(")>=" + GUEST_OPEN_ORDER_LIMIT + " then raise exception 'GUEST_LIMIT'");
  expect(sql).toContain("status not in ('completed','cancelled')");
  const revokes = sql.match(/revoke all on function [^;]+ from public,anon,authenticated;/)?.[0];
  for (const rpc of ["guest_budget", "place_guest_order", "guest_order_status"])
    expect(revokes).toContain("public." + rpc + "(");
  expect(sql).not.toMatch(/grant [^;]* to (anon|authenticated)/);
  expect(sql.match(/create policy [^;]+;/g)).toEqual([
    "create policy guest_order_owner_only on public.orders as restrictive for select to public using (customer_id is not null or public.is_shop_owner(shop_id));",
  ]);
  expect(sql).not.toMatch(/disable row level security/);
  const status = sql.slice(sql.indexOf("function public.guest_order_status"));
  expect(status.slice(0, status.indexOf("$;"))).not.toMatch(
    /recipient_name|o\.phone|o\.address|o\.note/,
  );
});

it("returns to a shop or product only to reopen its chat", () => {
  expect(authReturnPath("/shops/fixture-market?chat=1")).toBe("/shops/fixture-market?chat=1");
  expect(shopChatReturn("/shops/fixture-market")).toBe("/shops/fixture-market?chat=1");
  expect(shopChatReturn("/p/123e4567-e89b-12d3-a456-426614174000")).toBe(
    "/p/123e4567-e89b-12d3-a456-426614174000?chat=1",
  );
  expect(authReturnPath("/shops/some-shop")).toBeUndefined();
  expect(authReturnPath("/shops/some-shop?chat=1&next=//evil.example")).toBeUndefined();
  expect(authReturnPath("/shops/a/b?chat=1")).toBeUndefined();
  expect(authReturnPath("//evil.example/shops/x?chat=1")).toBeUndefined();
  expect(shopChatReturn("/search")).toBeUndefined();
  expect(authReturnPath("/checkout")).toBe("/checkout");
  expect(authReturnPath("/orders")).toBe("/orders");
  expect(authReturnPath("/wishlist")).toBe("/wishlist");
});

it("groups equivalent Myanmar mobile numbers across checkout formats", () => {
  for (const n of ["+95 9123456789", "00959123456789", "09 123456789"])
    expect(guestPhoneKey(n)).toBe("09123456789");
});
