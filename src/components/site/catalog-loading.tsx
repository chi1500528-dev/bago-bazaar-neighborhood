import { useApp } from "@/lib/app-state";
function Shape({ size }: { size: string }) {
  return (
    <div
      className={
        "rounded-xl bg-primary/10 motion-safe:animate-[pulse_2.6s_ease-in-out_infinite] " + size
      }
    />
  );
}
export function CatalogLoading({
  kind,
  desktop = false,
}: {
  kind: "feed" | "shops" | "products";
  desktop?: boolean;
}) {
  const { t } = useApp();
  const feed = kind === "feed";
  return (
    <div
      role="status"
      aria-label={t("common.loading")}
      className={
        feed
          ? desktop
            ? "grid gap-5 lg:grid-cols-2"
            : "grid gap-3"
          : kind === "shops"
            ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            : "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
      }
    >
      {Array.from({ length: feed ? 4 : kind === "shops" ? 1 : 8 }, (_, i) => (
        <div
          aria-hidden
          key={i}
          className="min-w-0 overflow-hidden rounded-2xl border border-hairline bg-card shadow-marketplace"
        >
          {feed ? (
            <div className="px-2.5 pb-2 md:px-5">
              <div className="flex h-[60px] items-center gap-2">
                <Shape size="size-10 rounded-full" />
                <Shape size="h-5 w-2/5" />
                <Shape size="ml-auto h-10 w-1/4" />
              </div>
              <div className="mb-1.5 flex gap-2">
                <Shape size="h-9 w-16 md:h-10" />
                <Shape size="h-9 w-24 md:h-10" />
              </div>
              <div className="grid grid-cols-3 gap-1.5 md:gap-3">
                {[1, 2, 3].map((j) => (
                  <div key={j}>
                    <Shape size="aspect-[1.42] md:aspect-[1.6]" />
                    <Shape size="mx-auto my-2 h-4 w-3/4" />
                  </div>
                ))}
              </div>
            </div>
          ) : kind === "shops" ? (
            <div className="flex items-center gap-3 p-3 md:p-4">
              <Shape size="size-16" />
              <Shape size="h-5 w-1/2" />
            </div>
          ) : (
            <>
              <Shape size="aspect-square" />
              <div className="grid gap-2 p-3">
                <Shape size="h-6 w-5/6" />
                <Shape size="h-4 w-3/5" />
                <Shape size="h-5 w-2/3" />
                <Shape size="mt-1 h-11" />
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
