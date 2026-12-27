import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useId } from "react";
import { brandingAssets } from "@/lib/branding-assets";
import { type Banner, desktopArt, shopTarget } from "@/lib/domain/mobile-home";
import "./market-banner.css";
import { useApp } from "@/lib/app-state";
import { promotionDestination } from "@/lib/domain/admin-content";
import { MediaImg } from "./bits";

function ShoppingCentreArt() {
  const id = useId();
  const { centre, gifts } = brandingAssets.hero;
  const giftSheet = { backgroundImage: `url(${gifts.src})` };
  return (
    <>
      <svg
        className="centre-silk"
        viewBox="0 0 1378 164"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${id}-line`}>
            <stop stopColor="#ffd991" stopOpacity="0" />
            <stop offset=".3" stopColor="#ffde8f" stopOpacity=".5" />
            <stop offset=".63" stopColor="#fff2bc" stopOpacity=".88" />
            <stop offset="1" stopColor="#edb046" stopOpacity=".17" />
          </linearGradient>
          <linearGradient id={`${id}-s`} x1=".6" x2=".65" y1="0" y2=".95">
            <stop stopColor="#fff2a9" stopOpacity=".23" />
            <stop offset=".54" stopColor="#d0ed9a" stopOpacity=".07" />
            <stop offset="1" stopColor="#d8ec92" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}-g`} x1=".5" x2=".6" y1=".2" y2="1">
            <stop stopColor="#002e17" stopOpacity=".02" />
            <stop offset="1" stopColor="#002e17" stopOpacity=".4" />
          </linearGradient>
          <path id={`${id}-ribbon`} d="M-20 120 Q120 66 300 132 C578 177 680 21 843 66 S1110 227 1420 38" />
        </defs>
        {/* Taper the extra folds before the original mall lighting. */}
        <path fill={`url(#${id}-s)`} opacity=".63"
          d="M-30 34 C170 -28 290 99 543 33 Q674 -1 763 -11 H-30Z" />
        <path fill={`url(#${id}-g)`} opacity=".58"
          d="M-20 10 C226 126 366 8 692 58 C403 53 201 153 -20 62Z" />
        <path fill={`url(#${id}-s)`} opacity=".72"
          d="M-20 120 Q120 66 300 132 C460 158 536 121 690 86 C443 183 213 102 -20 164Z" />
        <path fill="none" stroke="#ffe3a0" opacity=".2" vectorEffect="non-scaling-stroke"
          d="M-20 34 C160 111 382 2 657 57" />
        <path
          fill={`url(#${id}-s)`}
          d="M300 201C578 177 680 21 843 66 S1110 227 1420 38V200H300Z"
        />
        <path
          fill={`url(#${id}-g)`}
          d="M430 206 C840 163 857 -73 1144 60 Q1320 129 1438 82V230H430Z"
        />
        <path
          fill={`url(#${id}-s)`}
          opacity=".55"
          d="M572 179 Q863 3 1078 43 Q1280 70 1420 -23 V-10 Q1230 130 1030 74 Q851 14 572 197Z"
        />
        <use
          href={`#${id}-ribbon`}
          fill="none"
          stroke={`url(#${id}-line)`}
          vectorEffect="non-scaling-stroke"
          strokeWidth="1"
        />
        <path
          className="centre-trail"
          pathLength="1"
          strokeDasharray=".055 1.5"
          strokeDashoffset=".25"
          d="M300 201 C578 177 680 21 843 66 S1110 227 1420 38"
          fill="none"
          stroke="#fff1bd"
          strokeLinecap="round"
          strokeWidth="1.3"
          opacity=".71"
        />
      </svg>
      <div className="centre-stage" aria-hidden="true">
        <div className="centre-shadow" />
        <div className="centre-goldbox">
          <div className="centre-piece" style={giftSheet} />
        </div>
        <div
          className="centre-piece centre-store"
          style={{ backgroundImage: `url(${centre.src})` }}
        >
          <img className="centre-brand" src={brandingAssets.darkBackgroundLogo.src} alt="" />
          <div className="centre-window" />
        </div>
        <div className="centre-cream">
          <div className="centre-piece" style={giftSheet} />
        </div>
        <i className="centre-spark" />
        <i className="centre-spark" />
        <i className="centre-spark" />
        <i className="centre-spark" />
      </div>
      <i className="centre-spark edge-light" aria-hidden="true" />
      <i className="centre-spark edge-high" aria-hidden="true" />
      <div className="centre-glint" aria-hidden="true" />
    </>
  );
}

// Use localized copy for the built-in fallback and the original @desktop seed.
const originalTitles = new Set(["Shop local in Bago", "ပဲခူးမှာ ဈေးဝယ်မယ်", "ပဲခူးမှာ စျေးဝယ်မယ်"]);

export function HomeBanner({
  banner = { image_url: desktopArt, link: shopTarget },
  preview = false,
  desktop = false,
}: {
  banner?: Partial<Banner> | undefined;
  preview?: boolean;
  desktop?: boolean;
}) {
  const { t, pick, lang } = useApp();
  const isCentre = banner.image_url === desktopArt;
  const title = pick(banner.title_my, banner.title_en);
  const target = promotionDestination(banner.link ?? "");
  const action = (
    <>
      {pick(banner.subtitle_my, banner.subtitle_en) || t("feed.explore")}
      <ArrowRight className="size-4 shrink-0" />
    </>
  );
  const style = isCentre
    ? "centre-cta"
    : "inline-flex min-h-10 max-w-full items-center gap-1 rounded-full bg-primary px-3 max-[370px]:px-2 py-1 text-xs font-bold text-primary-foreground";
  const cta =
    target &&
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
    ));

  if (isCentre) {
    const isDefault = !title || originalTitles.has(title);
    return (
      <div className="market-centre" lang={lang}>
        <div className="centre-banner">
          <ShoppingCentreArt />
          <div className="centre-copy">
            <h2>{isDefault ? t("feed.centreTitle") : title}</h2>
            {isDefault && <p>{t("feed.centreDescription")}</p>}
            {cta}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-desktop-banner={desktop || undefined}
      className="isolate grid w-full min-w-0 grid-cols-1 overflow-hidden rounded-2xl bg-[#f1f8e7]"
    >
      <MediaImg
        path={banner.image_url}
        alt=""
        eager
        className="col-start-1 row-start-1 h-auto w-full self-center object-contain"
      />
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
          {title}
        </h2>
        {cta}
      </div>
    </div>
  );
}
