import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app-state";
import { useWishlistIds } from "@/lib/wishlist";

export function MobileShortcuts({
  selected,
}: {
  selected: "discover" | "shops" | "categories" | "saved";
}) {
  const { t, session } = useApp();
  const ids = useWishlistIds();
  // Unique saved products of this account; nothing for guests, while loading or at zero.
  const saved = session && ids.isSuccess ? ids.data.size : 0;
  return (
    <nav className="home-sticky-row home-feed-tabs flex items-center justify-between gap-0.5 md:hidden">
      {(["discover", "shops", "categories", "saved"] as const).map((key) => (
        <Link
          key={key}
          {...(key === "categories"
            ? { to: "/categories" as const }
            : { to: "/" as const, search: key === "discover" ? {} : { tab: key } })}
          activeOptions={{ exact: true }}
          aria-current={key === selected ? "page" : undefined}
          aria-label={key === "saved" && saved > 0 ? t("feed.saved") + " · " + saved : undefined}
          className="flex min-h-10 flex-auto items-center justify-center gap-1 rounded-full px-1 text-center text-sm font-semibold aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
        >
          {key === "categories" ? t("nav.categories") : t(`feed.${key}`)}
          {key === "saved" && saved > 0 && (
            <span
              data-testid="saved-count"
              className="grid min-w-4 shrink-0 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold leading-4 tabular-nums text-gold-foreground"
            >
              {saved > 99 ? "99+" : saved}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
