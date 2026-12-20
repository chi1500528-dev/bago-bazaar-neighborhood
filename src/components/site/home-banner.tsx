import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { type Banner, desktopArt, shopTarget } from "@/lib/domain/mobile-home";
import "./market-banner.css";
import { useApp } from "@/lib/app-state";
import { promotionDestination } from "@/lib/domain/admin-content";
import { MediaImg } from "./bits";

export function HomeBanner({
  banner,
  preview = false,
  desktop = false,
}: {
  banner: Partial<Banner>;
  preview?: boolean;
  desktop?: boolean;
}) {
  const { t, pick, lang } = useApp();
  const target = promotionDestination(banner.link ?? "");
  const action = (
    <>
      {pick(banner.subtitle_my, banner.subtitle_en) || t("feed.explore")}
      <ArrowRight className="size-4 shrink-0" />
    </>
  );
  const style =
    "inline-flex min-h-10 max-w-full items-center gap-1 rounded-full bg-primary px-3 max-[370px]:px-2 py-1 text-xs font-bold text-primary-foreground";
  return (
    <div
      data-desktop-banner={(desktop && banner.image_url !== desktopArt) || undefined}
      data-market-street={banner.image_url === desktopArt || undefined}
      className="isolate grid w-full min-w-0 grid-cols-1 overflow-hidden rounded-2xl bg-[#f1f8e7]"
    >
      {banner.image_url === desktopArt ? (
        <img
          src="/bago-assets/market-street.svg"
          alt=""
          fetchPriority="high"
          width="940"
          height="210"
        />
      ) : (
        <MediaImg
          path={banner.image_url}
          alt=""
          eager
          className="col-start-1 row-start-1 h-auto w-full self-center object-contain"
        />
      )}
      <div
        data-banner-copy=""
        className="z-10 col-start-1 row-start-1 flex flex-col items-start justify-center gap-1 bg-linear-to-r from-[#f1f8e7]/85 via-[#f1f8e7]/40 to-transparent to-65% py-2 pr-[47%] pl-4 max-[370px]:pr-[44%] max-[370px]:pl-2 wrap-anywhere text-[#074119]"
      >
        <h2
          className={
            lang === "en"
              ? "max-w-[10ch] font-serif text-[clamp(1.35rem,6.8vw,2rem)] leading-none font-bold"
              : "text-xl max-[370px]:text-lg leading-relaxed font-bold"
          }
        >
          {banner.image_url === desktopArt && lang === "my"
            ? pick(banner.title_my, banner.title_en)
                ?.split(/(\s+)/)
                .map((word, i) => (
                  <span className="inline-block max-w-full whitespace-pre-wrap" key={i}>
                    {word}
                  </span>
                ))
            : pick(banner.title_my, banner.title_en)}
        </h2>
        {target &&
          (preview ? (
            <span className={style}>{action}</span>
          ) : target === shopTarget ? (
            <Link to="/" search={{ tab: "shops" }} className={style}>
              {action}
            </Link>
          ) : (
            <a href={target} className={style}>
              {action}
            </a>
          ))}
      </div>
    </div>
  );
}
