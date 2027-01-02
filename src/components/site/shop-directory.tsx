import { ListFilter } from "@/components/site/list-filter";
import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getRouteApi, useRouterState } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { directoryCategories, directoryCount, directoryQuery } from "@/lib/shop-directory";
import { feedSearch, type DirectoryTab } from "@/lib/domain/mobile-home";
import { ScrollRail } from "./scroll-rail";
import { ShopListCard } from "./shop-list-card";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBox } from "./bits";
import { CatalogLoading } from "./catalog-loading";
import { RequireAuth } from "./shell";
const api = getRouteApi("/");
function DirectoryFilter() {
  const { t, pick } = useApp();
  const category = useRouterState({ select: (s) => feedSearch(s.location.search).cat });
  const navigate = api.useNavigate();
  const cats = useQuery(categoriesQuery),
    used = useQuery(directoryCategories);
  return (
    <ListFilter
      label={t("feed.filters")}
      value={category ?? ""}
      options={(cats.data ?? [])
        .filter((c) => used.data?.includes(c.id))
        .map((c) => [c.id, pick(c.name_my, c.name_en)])}
      apply={(cat) =>
        void navigate({
          to: ".",
          replace: true,
          search: ({ cat: _, ...prev }) => (cat ? { ...prev, cat } : prev),
        })
      }
    />
  );
}
export function ShopSearch({ className = "" }: { className?: string }) {
  const { t } = useApp();
  // The shared header switches on location before the Home match is committed
  // on Back. Both search and filter must read that same location, not the outlet.
  const q = useRouterState({ select: (s) => feedSearch(s.location.search).q ?? "" });
  const navigate = api.useNavigate();
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(
      () =>
        void navigate({
          to: ".",
          search: (prev) => {
            const { q: _old, ...rest } = prev;
            return { ...rest, ...(text.trim() ? { q: text.trim() } : {}) };
          },
          replace: true,
          resetScroll: false,
        }),
      200,
    );
    return () => clearTimeout(timer);
  }, [text, q, navigate]);
  return (
    <form
      role="search"
      onSubmit={(e) => e.preventDefault()}
      className={`relative flex h-11 min-w-0 items-center rounded-full border border-hairline bg-card ${className}`}
    >
      <Search aria-hidden className="ml-3 size-5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        aria-label={t("feed.search_shops")}
        placeholder={t("feed.search_shops")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-full min-w-0 flex-1 rounded-full bg-transparent px-2 text-base outline-none placeholder:text-sm focus:ring-2 focus:ring-ring"
      />
      <DirectoryFilter />
    </form>
  );
}
export function ShopDirectory() {
  const { session, t, pick, authReady } = useApp();
  const s = api.useSearch();
  const navigate = api.useNavigate();
  const tab = (s.tab ?? "shops") as DirectoryTab;
  const user = session?.user.id;
  const cats = useQuery(categoriesQuery);
  const used = useQuery(directoryCategories);
  const enabled = authReady && (tab !== "following" || !!user);
  const list = useInfiniteQuery({ ...directoryQuery(tab, user, s.q ?? "", s.cat ?? ""), enabled });
  const count = useQuery({ ...directoryCount(tab, user, s.q ?? "", s.cat ?? ""), enabled });
  const options = (cats.data ?? []).filter((c) => used.data?.includes(c.id));
  const change = (nextTab: DirectoryTab, cat?: string) =>
    void navigate({
      to: ".",
      search: (prev) => {
        const { cat: _old, ...rest } = prev;
        return { ...rest, tab: nextTab, ...(cat ? { cat } : {}) };
      },
      replace: true,
      resetScroll: false,
    });
  const rows = list.data?.pages.flat() ?? [];
  const content = list.isPending ? (
    <CatalogLoading kind="shops" />
  ) : list.isError && !rows.length ? (
    <ErrorBox onRetry={() => list.refetch()} />
  ) : !rows.length ? (
    <EmptyState
      text={t(tab === "featured" && !s.q && !s.cat ? "feed.no_featured" : "feed.no_match")}
    />
  ) : (
    <>
      <div className="grid min-w-0 auto-rows-fr gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((shop) => (
          <ShopListCard key={shop.id} shop={shop} />
        ))}
      </div>
      {list.hasNextPage && (
        <Button
          variant="outline"
          disabled={list.isFetchingNextPage}
          onClick={() => list.fetchNextPage()}
        >
          {t("common.more")}
        </Button>
      )}
      {list.isError && <ErrorBox onRetry={() => list.refetch()} />}
    </>
  );
  return (
    <div className="min-w-0 space-y-3">
      <nav aria-label={t("feed.filters")} className="sticky-controls min-w-0 bg-page-canvas">
        <ScrollRail
          restorationId="shop-directory-filters"
          selectedKey={s.cat ? options.find((c) => c.id === s.cat)?.id : tab}
          className="snap-none gap-1.5 scroll-px-7 px-0.5 py-1"
        >
          {(["shops", "featured", "following"] as const).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={tab === key && !s.cat}
              onClick={() => change(key)}
              className={`min-h-11 max-w-full shrink-0 rounded-full border px-3 text-xs font-semibold wrap-anywhere ${tab === key && !s.cat ? "border-primary bg-primary text-primary-foreground" : "border-hairline bg-card text-heading"}`}
            >
              {t(key === "shops" ? "filter.all" : `feed.${key}`)}
            </button>
          ))}
          {options.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={s.cat === c.id}
              onClick={() => change("shops", c.id)}
              className={`min-h-11 max-w-full shrink-0 rounded-full border px-3 text-xs font-semibold wrap-anywhere ${s.cat === c.id ? "border-primary bg-primary text-primary-foreground" : "border-hairline bg-card text-heading"}`}
            >
              {pick(c.name_my, c.name_en)}
            </button>
          ))}
        </ScrollRail>
      </nav>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-base font-bold text-heading desk:text-xl">{t("feed.directory")}</h1>
        {count.isSuccess && (
          <span className="text-xs text-primary">{t("feed.count", { n: count.data })}</span>
        )}
      </div>
      {tab === "following" ? <RequireAuth>{content}</RequireAuth> : content}
    </div>
  );
}
