import { categoryArtwork, type CategoryVariant } from "@/lib/branding-assets";

// Backward-compatible fallback only. Private custom media must still use MediaImg.
export function categoryImage(
  slug: string | null | undefined,
  variant: CategoryVariant = "small",
): string | null {
  return slug ? (categoryArtwork[slug]?.[variant]?.src ?? null) : null;
}
