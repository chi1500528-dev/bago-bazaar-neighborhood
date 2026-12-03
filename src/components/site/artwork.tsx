import { useState } from "react";
import {
  artworkSources,
  brandingAssets,
  categoryArtwork,
  type CategoryVariant,
} from "@/lib/branding-assets";
import { CategoryIcon, MediaImg } from "@/components/site/bits";

export function HomepageHeroArt({ alt }: { alt: string }) {
  return (
    <picture className="homepage-hero-art">
      <source
        media="(min-width: 768px)"
        srcSet={artworkSources(brandingAssets.hero.desktop)}
        sizes="(min-width: 1280px) 1232px, 100vw"
        width={1280}
        height={480}
      />
      {/* Phones use the same desktop photograph, shown whole (hero.mobile stays in branding assets for future appearance settings). */}
      <source
        srcSet={artworkSources(brandingAssets.hero.desktop)}
        sizes="100vw"
        width={1280}
        height={480}
      />
      <img
        src={brandingAssets.hero.desktop[0].src}
        alt={alt}
        width={1280}
        height={480}
        fetchPriority="high"
        loading="eager"
        decoding="async"
        className="block h-full w-full object-contain"
      />
    </picture>
  );
}

export function MarketplaceBackground({ workspace = false }: { workspace?: boolean }) {
  return (
    <picture
      className={workspace ? "marketplace-art is-workspace" : "marketplace-art"}
      aria-hidden="true"
    >
      <source
        media="(min-width: 768px)"
        srcSet={brandingAssets.background.large.src}
        width={1600}
        height={900}
      />
      <img
        src={brandingAssets.background.small.src}
        alt=""
        width={768}
        height={432}
        decoding="async"
        loading="lazy"
        className="size-full object-cover object-center"
      />
    </picture>
  );
}

export function CategoryArtwork({
  slug,
  icon,
  variant = "square",
  customPath,
}: {
  slug: string;
  icon: string | null;
  variant?: CategoryVariant;
  customPath?: string | null;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const image = categoryArtwork[slug]?.[variant];
  if (customPath) return <MediaImg path={customPath} alt="" className="size-full object-contain" />;
  if (!image || failedSrc === image.src) return <CategoryIcon name={icon} className="size-7" />;
  return (
    <img
      src={image.src}
      srcSet={
        variant === "square"
          ? undefined
          : artworkSources([
              categoryArtwork[slug]?.small ?? image,
              categoryArtwork[slug]?.full ?? image,
            ])
      }
      sizes="(min-width: 1024px) 300px, (min-width: 768px) 240px, 80px"
      width={image.width}
      height={image.height}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(image.src)}
      className={variant === "square" ? "size-full object-cover" : "size-full object-contain"}
    />
  );
}
