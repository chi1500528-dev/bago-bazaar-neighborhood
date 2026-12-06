// Static review checks only: the pending SQL must not be executed before approval.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const draft = readFileSync(resolve("supabase/pending/admin-product-moderation.sql"), "utf8");
const sql = draft.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim();

describe("review-only product moderation draft", () => {
  it("keeps existing products approved without rewriting inventory", () => {
    expect(sql).toContain("add column if not exists is_approved boolean not null default true");
    expect(sql).not.toMatch(/(?:update|delete from|truncate) public\.products/i);
  });

  it("reserves approval updates for administrators without changing merchant visibility", () => {
    expect(sql).toContain("if public.has_role(auth.uid(), 'admin') then return new; end if;");
    expect(sql).toContain("if tg_op = 'INSERT' then new.is_approved := true; else new.is_approved := old.is_approved;");
    expect(sql).toContain("before insert or update on public.products");
    expect(sql).not.toMatch(/new\.(?:is_active|stock|shop_id)\s*:=/);
  });

  it("requires both merchant visibility and approval for public catalog reads", () => {
    expect(sql).toContain("for select to anon, authenticated using (is_active and is_approved and public.shop_is_public(shop_id))");
    expect(sql).not.toMatch(/drop policy[^;]*products (?:owner|admin)/);
  });

  it("requires approval for publicly served product images", () => {
    expect(sql).toContain("p.is_active and p.is_approved and public.shop_is_public(p.shop_id) and _path = any(p.images)");
    expect(sql).toContain("public.can_view_order(oi.order_id)");
  });

  it("rejects restricted online purchases transactionally under a product lock", () => {
    expect(sql).toContain("where p.id = new.product_id for share;");
    expect(sql).toContain("if v_approved is false then raise exception 'PRODUCT_UNAVAILABLE';");
    expect(sql).toContain("before insert on public.order_items");
    expect(sql.startsWith("begin;")).toBe(true);
    expect(sql.endsWith("commit;")).toBe(true);
  });

  it("does not replace current or Codex checkout functions or interfere with physical POS", () => {
    expect(sql).not.toMatch(/(?:create|alter|drop|grant|revoke)[^;]*(?:place_order|pos_checkout|pos_sale_items|pos_sales)/i);
    expect(sql).not.toContain("checkout_private");
    expect(sql).not.toMatch(/exception when/i);
  });
});