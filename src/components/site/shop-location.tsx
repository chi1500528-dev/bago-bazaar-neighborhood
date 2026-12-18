import { useState, useId } from "react";
import { ChevronDown, MapPin, ExternalLink } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { mapEmbed, mapLink, type PublicShopFields } from "@/lib/domain/shop-location";

export function ShopLocation({ shop }: { shop: PublicShopFields }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const id = useId();
  const src = mapEmbed(shop.maps_embed_url);
  const link = mapLink(shop.maps_open_url);
  if (!src) return null;
  return (
    <div className="col-span-full border-t md:mt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        <MapPin aria-hidden className="size-4 text-primary" />
        {t("shop.location")}
        <ChevronDown aria-hidden className={"ml-auto size-4 " + (open ? "rotate-180" : "")} />
      </button>
      <div id={id} hidden={!open}>
        {open && (
          <iframe
            title={t("shop.location")}
            className="h-52 w-full rounded-xl border-0 bg-muted md:h-72"
            referrerPolicy="no-referrer"
            src={src}
            sandbox="allow-scripts allow-same-origin allow-popups"
          />
        )}
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
          >
            {t("shop.map_link")}
            <ExternalLink aria-hidden className="size-4" />
          </a>
        )}
      </div>
    </div>
  );
}
