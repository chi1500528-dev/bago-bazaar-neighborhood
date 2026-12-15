import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app-state";

export function MobileShortcuts({
  selected,
}: {
  selected: "discover" | "shops" | "categories" | "saved";
}) {
  const { t } = useApp();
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
          className="flex min-h-10 flex-auto items-center justify-center rounded-full px-1 text-center text-sm font-semibold aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
        >
          {key === "categories" ? t("nav.categories") : t(`feed.${key}`)}
        </Link>
      ))}
    </nav>
  );
}
