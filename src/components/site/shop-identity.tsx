import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { categoriesQuery } from "@/lib/queries";
import { MediaImg } from "./bits";
import { ShoppingIcon } from "./shopping-icon";

export function ShopAvatar({ path, large = false }: { path: string | null; large?: boolean }) {
  return (
    <div
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-hairline bg-primary-soft text-primary ${large ? "size-12 desk:size-14" : "size-11"}`}
    >
      <MediaImg
        path={path}
        alt=""
        className="size-full object-contain opacity-100"
        fallback={<ShoppingIcon name="shop" />}
      />
    </div>
  );
}
export function ShopIdentity({
  shop,
  name,
  logo,
  categoryId,
  township,
  count,
  heading = false,
  listing = false,
}: {
  shop: { offers_delivery: boolean; offers_pickup: boolean };
  name: string;
  logo: string | null;
  categoryId?: string | null;
  township?: string;
  count?: number | undefined;
  heading?: boolean;
  listing?: boolean;
}) {
  const { t, pick } = useApp();
  const cats = useQuery(categoriesQuery);
  const c = cats.data?.find((x) => x.id === categoryId);
  const Title = heading ? "h1" : "h2";
  return (
    <div className={listing ? "flex h-full min-w-0 flex-col justify-between" : "min-w-0"}>
      <div className={`flex min-w-0 gap-2.5 ${listing ? "items-start" : "items-center"}`}>
        <ShopAvatar path={logo} large={heading} />
        <div className="min-w-0 flex-1">
          <Title
            className="truncate text-sm font-bold leading-relaxed text-heading desk:text-base"
            title={name}
          >
            {name}
          </Title>
          <p className="wrap-anywhere text-[13px] leading-relaxed text-muted-foreground">
            {[
              c ? pick(c.name_my, c.name_en) : "",
              township,
              count === undefined ? "" : t("feed.products_n", { n: count }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
        {[
          shop.offers_delivery ? t("shop.delivery") : "",
          shop.offers_pickup ? t("shop.pickup") : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
}
