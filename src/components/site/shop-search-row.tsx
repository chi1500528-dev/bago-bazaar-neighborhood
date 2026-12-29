import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { ShopIdentity } from "./shop-identity";
import { useTownshipName } from "./cards";
import type { Shop } from "@/lib/queries";
import { shopPreviewQuery } from "@/lib/shop-directory";
export function ShopSearchRow({ shop }: { shop: Shop }) {
  const count = useQuery(shopPreviewQuery(shop.id)); const tw = useTownshipName();
  return <Link to="/shops/$slug" params={{ slug: shop.slug }} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-hairline bg-card p-3 focus-visible:outline-2 focus-visible:outline-ring"><ShopIdentity shop={shop} name={shop.name} logo={shop.logo_url} categoryId={shop.category_id} township={tw(shop.township_id)} count={count.data?.count} /><ChevronRight aria-hidden className="size-4 text-primary" /></Link>;
}
