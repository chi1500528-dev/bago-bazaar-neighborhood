import { ShopGlyph } from "@/components/site/shopping-icon";
import { Package, BarChart3 } from "lucide-react";
import { ShoppingIcon } from "./shopping-icon";
import type { TKey } from "@/lib/i18n/dict";
export function shopTabs(t: (key: TKey) => string, alerts = { newOrders: 0, shopMessages: 0 }) {
  const tiles = [
    { id: "sell" as const, label: t("pos.tab"), sub: t("pos.tile"), icon: ShopGlyph, n: 0 },
    {
      id: "orders" as const,
      label: t("merchant.orders"),
      sub: t("merchant.tile_orders"),
      icon: () => (
        <span className="[&_svg]:size-4">
          <ShoppingIcon name="orders" />
        </span>
      ),
      n: alerts.newOrders,
    },
    {
      id: "chat" as const,
      label: t("chat.title"),
      sub: t("merchant.tile_chat"),
      icon: () => (
        <span className="[&_svg]:size-4">
          <ShoppingIcon name="chat" />
        </span>
      ),
      n: alerts.shopMessages,
    },
    {
      id: "products" as const,
      label: t("merchant.products"),
      sub: t("merchant.tile_products"),
      icon: Package,
      n: 0,
    },
    { id: "reports" as const, label: t("rep.tab"), sub: t("rep.tile"), icon: BarChart3, n: 0 },
  ];
  return tiles;
}
