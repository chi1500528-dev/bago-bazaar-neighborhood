// Same-origin production defaults. Later admin overrides can replace these roles,
// without changing the consumers or introducing remote decorative image hosts.
export type Artwork = { src: string; width: number; height: number };
const asset = (src: string, width: number, height: number): Artwork => ({
  src: `/bago-assets/${src}`,
  width,
  height,
});

export const brandingAssets = {
  header: {
    small: asset("brand/header-410.webp", 410, 81),
    large: asset("brand/header-820.webp", 820, 162),
  },
  darkBackgroundLogo: asset("brand/bago-market-logo-horizontal-ivory.png", 1642, 324),
  icon: asset("brand/bago-market-app-icon-512.png", 512, 512),
  hero: {
    centre: asset("hero/shopping-centre.webp", 600, 400),
    gifts: asset("hero/shopping-gifts.webp", 768, 512),
    desktop: [
      asset("hero/desktop-1280.webp", 1280, 480),
      asset("hero/desktop-1920.webp", 1920, 720),
    ],
    mobile: [asset("hero/mobile-720.webp", 720, 720), asset("hero/mobile-1080.webp", 1080, 1080)],
  },
  background: {
    small: asset("backgrounds/marketplace-768.webp", 768, 432),
    large: asset("backgrounds/marketplace-1600.webp", 1600, 900),
  },
  // Bump the ?v= value whenever the icon files change, so browsers drop cached copies.
  favicon: {
    ico: "/favicon.ico?v=20261211",
    tiny: "/favicon-16x16.png?v=20261211",
    small: "/favicon-32x32.png?v=20261211",
    large: "/favicon-48x48.png?v=20261211",
    appleTouch: "/apple-touch-icon.png?v=20261211",
    manifest: "/manifest.webmanifest?v=20261211",
  },
} as const;

export type CategoryVariant = "full" | "small" | "square";
const categorySlugs = [
  "food",
  "groceries",
  "fashion",
  "beauty",
  "electronics",
  "phones",
  "home",
  "kitchen",
  "health",
  "baby",
  "stationery",
  "other",
] as const;
export const categoryArtwork: Readonly<Record<string, Record<CategoryVariant, Artwork>>> =
  Object.fromEntries(
    categorySlugs.map((slug) => [
      slug,
      {
        full: asset(`categories/${slug}-768.webp`, 768, slug === "food" ? 768 : 512),
        small: asset(`categories/${slug}-384.webp`, 384, slug === "food" ? 384 : 256),
        square: asset(`categories/${slug}-square-512.webp`, 512, 512),
      },
    ]),
  );

// No subcategories or campaigns are invented; these are only future artwork roles.
export const subcategoryArtwork: Readonly<Record<string, Artwork>> = {};
export const promotionalArtwork: Readonly<Record<string, readonly Artwork[]>> = Object.fromEntries(
  [
    ["beauty", 433, 722],
    ["deals", 432, 720],
    ["electronics", 432, 721],
    ["fashion", 432, 721],
    ["food-groceries", 432, 720],
    ["home-living", 433, 721],
    ["local-shopping-delivery", 432, 720],
    ["sports-outdoors", 432, 721],
  ].map(([slug, smallHeight, largeHeight]) => [
    slug,
    [
      asset(`promotions/${slug}-768.webp`, 768, Number(smallHeight)),
      asset(`promotions/${slug}-1280.webp`, 1280, Number(largeHeight)),
    ],
  ]),
);

export function artworkSources(artwork: readonly Artwork[]) {
  return artwork.map((image) => `${image.src} ${image.width}w`).join(", ");
}
