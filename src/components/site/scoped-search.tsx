import { ListFilter } from "@/components/site/list-filter";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Search, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/lib/app-state";
import {
  catalogFilterSearchParam,
  catalogFiltersFromSearch,
  emptyCatalogFilters,
} from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { categoriesQuery } from "@/lib/queries";
import { selectCategory } from "@/lib/domain/category-select";
import { Button } from "@/components/ui/button";
import { CatalogFilterSheet } from "./catalog-filters";

export type SearchScope = "categories" | "category" | "saved";

/** Drops or sets the page's own `q` without touching the rest of its address. */
function withQuery<T extends { q?: string }>(previous: T, q: string) {
  const { q: _old, ...rest } = previous;
  void _old;
  return q ? { ...rest, q } : rest;
}

/**
 * The search field of Categories, one Category and Saved. It only narrows that page: the words
 * live in the page's own address and never open Marketplace Search, on any device.
 */
export function ScopedSearch({ scope, className }: { scope: SearchScope; className?: string }) {
  const { t, pick } = useApp();
  const slug = useRouterState({
    select: (s) => (s.location.search as { category?: string }).category,
  });
  const categories = useQuery({ ...categoriesQuery, enabled: scope !== "saved" });
  const open = selectCategory(categories.data ?? [], slug).main;
  const name = open ? pick(open.name_my, open.name_en) : "";
  const toCategories = useNavigate({ from: "/categories" });
  const toSaved = useNavigate({ from: "/wishlist" });
  const q = useRouterState({
    select: (s) => {
      const value = (s.location.search as Record<string, unknown>)["q"];
      return typeof value === "string" ? value : "";
    },
  });
  const rawFilters = useRouterState({
    select: (s) =>
      JSON.stringify((s.location.search as Record<string, unknown>)["filters"] ?? null),
  });
  const filters = catalogFiltersFromSearch(JSON.parse(rawFilters)) ?? emptyCatalogFilters;
  const [input, setInput] = useState(q);
  // Only an address change made elsewhere (Back, a link) replaces what is being typed.
  const sent = useRef(q);
  useEffect(() => {
    if (q === sent.current) return;
    sent.current = q;
    setInput(q);
  }, [q]);
  useEffect(() => {
    const next = input.trim();
    if (next === sent.current) return;
    const id = setTimeout(
      () => {
        sent.current = next;
        if (scope === "saved")
          void toSaved({
            to: ".",
            search: (previous) => withQuery(previous, next),
            replace: true,
            resetScroll: false,
          });
        else
          void toCategories({
            to: ".",
            search: (previous) => withQuery(previous, next),
            replace: true,
            resetScroll: false,
          });
      },
      scope === "category" ? 350 : 120,
    );
    return () => clearTimeout(id);
  }, [input, scope, toCategories, toSaved]);
  const label =
    scope === "saved"
      ? t("wish.search")
      : scope === "category"
        ? t("categories.search_in", { name })
        : t("categories.search");
  const directory = useRouterState({
    select: (s) => String((s.location.search as Record<string, unknown>)["group"] ?? ""),
  });
  const stock = useRouterState({
    select: (s) => !!(s.location.search as Record<string, unknown>)["stock"],
  });
  const filtered = !!catalogFilterSearchParam(filters);
  return (
    <form
      role="search"
      onSubmit={(event) => event.preventDefault()}
      className={cn(
        "relative flex h-11 min-w-0 items-center rounded-full border border-hairline bg-card focus-within:border-primary",
        className,
      )}
    >
      <Search
        aria-hidden
        strokeWidth={1.8}
        className="pointer-events-none ml-3.5 size-5 shrink-0 text-muted-foreground"
      />
      <input
        type="search"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={label}
        aria-label={label}
        className="h-full min-w-0 flex-1 text-ellipsis bg-transparent px-2.5 text-base outline-none placeholder:text-sm placeholder:text-muted-foreground"
      />
      {scope === "saved" && (
        <ListFilter
          value={stock ? "stock" : ""}
          options={[["stock", t("filter.in_stock")]]}
          apply={(v) =>
            void toSaved({
              to: ".",
              replace: true,
              search: ({ stock: _, ...prev }) => (v ? { ...prev, stock: 1 as const } : prev),
            })
          }
        />
      )}
      {scope === "categories" && (
        <ListFilter
          label={t("nav.categories")}
          value={directory}
          options={(categories.data ?? [])
            .filter((c) => !c.parent_id)
            .map((c) => [c.slug, pick(c.name_my, c.name_en)])}
          apply={(v) =>
            void toCategories({
              to: ".",
              replace: true,
              search: ({ group: _, ...prev }) => (v ? { ...prev, group: v } : prev),
            })
          }
        />
      )}
      {scope === "category" && (
        <CatalogFilterSheet
          filters={filters}
          onApply={(next) => {
            const applied = catalogFilterSearchParam({ ...next, category: "" });
            void toCategories({
              to: ".",
              search: (previous) => {
                const { filters: _old, ...rest } = previous;
                void _old;
                return applied ? { ...rest, filters: applied } : rest;
              },
              replace: true,
              resetScroll: false,
            });
          }}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("filter.title")}
              className="relative mr-0.5 shrink-0 rounded-full text-primary [&_svg]:size-5"
            >
              <SlidersHorizontal strokeWidth={1.8} aria-hidden />
              {filtered && (
                <span
                  aria-hidden
                  className="absolute right-1.5 top-1.5 size-2.5 rounded-full border border-background bg-gold"
                />
              )}
            </Button>
          }
        />
      )}
    </form>
  );
}
