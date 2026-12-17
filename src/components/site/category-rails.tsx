import { Link } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { catalogQuery } from "@/lib/catalog";
import type { Product } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { ErrorBox } from "./bits";
import { ProductCard } from "./cards";
import { ScrollRail } from "./scroll-rail";

/** Small raised open/close marker used on category and subcategory cards. */
export function ExpandMark({ open, className }: { open: boolean; className?: string }) {
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground shadow-sm",
        className,
      )}
    >
      <Icon className="size-4" strokeWidth={3} />
    </span>
  );
}

export function SeeAllLink({ slug }: { slug: string }) {
  const { t } = useApp();
  return (
    <Link
      to="/categories"
      search={{ category: slug }}
      className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline"
    >
      {t("common.see_all")}
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

/** One sideways row with the first page of a category's products, shown in place. */
export function CategoryProductRail({
  title,
  slug,
  categoryIds,
  onAdd,
}: {
  title: string;
  slug: string;
  categoryIds: string[];
  onAdd: (p: Product) => void;
}) {
  const { t } = useApp();
  const query = useInfiniteQuery(catalogQuery({ categoryIds }));
  const items = query.data?.pages[0] ?? [];
  return (
    <div className="mt-3 min-w-0 border-t border-hairline pt-3">
      <div className="mb-2 flex min-w-0 items-center justify-between gap-3">
        <h3 className="min-w-0 break-words text-base font-bold leading-relaxed text-heading">
          {title}
        </h3>
        {items.length > 0 && <SeeAllLink slug={slug} />}
      </div>
      {query.isLoading ? (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : query.isError ? (
        <ErrorBox onRetry={() => query.refetch()} />
      ) : items.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">{t("categories.no_products_yet")}</p>
      ) : (
        <ScrollRail>
          {items.map((p) => (
            <div key={p.id} className="w-40 shrink-0 snap-start md:w-52">
              <ProductCard p={p} onAdd={onAdd} />
            </div>
          ))}
        </ScrollRail>
      )}
    </div>
  );
}
