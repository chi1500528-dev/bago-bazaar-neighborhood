import { useState, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Search, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { catalogFilterSearchParam, emptyCatalogFilters } from "@/lib/catalog";
import { categoriesQuery } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { CatalogFilterSheet } from "./catalog-filters";

export function MobileHomeSearch() {
  const { t } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  return (
    <form
      role="search"
      className="flex h-12 min-w-0 items-center rounded-full border border-border/70 bg-card shadow-soft focus-within:border-primary"
      onSubmit={(event) => {
        event.preventDefault();
        if (query.trim()) void navigate({ to: "/search", search: { q: query.trim() } });
      }}
    >
      <Button
        type="submit"
        variant="ghost"
        size="icon"
        className="rounded-full text-primary [&_svg]:size-5"
        aria-label={t("hero.search_go")}
      >
        <Search strokeWidth={1.8} aria-hidden />
      </Button>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("nav.search_placeholder")}
        aria-label={t("nav.search_placeholder")}
        className="min-w-0 flex-1 bg-transparent py-2 pr-1 text-base outline-none placeholder:text-sm placeholder:text-muted-foreground"
      />
      <span aria-hidden className="h-6 w-px shrink-0 bg-border" />
      <HomeCatalogFilter
        query={query}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full text-primary [&_svg]:size-5"
            aria-label={t("filter.title")}
          >
            <SlidersHorizontal strokeWidth={1.8} aria-hidden />
          </Button>
        }
      />
    </form>
  );
}

export function HomeCatalogFilter({ query, trigger }: { query: string; trigger: ReactElement }) {
  const { pick } = useApp();
  const navigate = useNavigate();
  const { data } = useQuery(categoriesQuery);
  return (
    <CatalogFilterSheet
      filters={emptyCatalogFilters}
      categories={(data ?? []).map((category) => ({
        id: category.id,
        name: pick(category.name_my, category.name_en),
      }))}
      onApply={(filters) =>
        void navigate({
          to: "/search",
          search: {
            q: query.trim() || undefined,
            filters: catalogFilterSearchParam(filters),
          },
        })
      }
      trigger={trigger}
    />
  );
}
