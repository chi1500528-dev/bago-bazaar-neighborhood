import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import { useState, type MouseEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  Baby,
  CookingPot,
  HeartPulse,
  Package,
  Pencil,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Sofa,
  Sparkles,
  Tv,
  Utensils,
  ImageOff,
  type LucideIcon,
} from "lucide-react";
import { storageImageUrl } from "@/lib/sb-relay";
import { useMediaUrl } from "@/lib/media";
import { useApp } from "@/lib/app-state";
import { cn } from "@/lib/utils";
import { brandingAssets } from "@/lib/branding-assets";

export function Logo({
  compact = false,
  onDark = false,
  home = "/",
}: {
  compact?: boolean;
  onDark?: boolean;
  home?: "/" | "/merchant" | "/admin" | "/staff/choose" | { slug: string; onHome: (() => void) | undefined };
}) {
  const { t } = useApp();
  const horizontalLogoClass =
    "h-auto max-h-8 w-full max-w-[145px] object-contain object-left md:max-h-10 md:max-w-[203px]";
  return (
    <Link
      {...(typeof home === "string" ? { to: home } : {
        to: "/staff/workspace/$slug" as const,
        params: { slug: home.slug },
        onClick: (event: MouseEvent<HTMLAnchorElement>) => {
          if (!home.onHome || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          // Stay on the current assignment without reloading its register.
          event.preventDefault();
          home.onHome();
        },
      })}
      aria-label={t("brand.name")}
      className={cn("flex min-w-0 max-w-full items-center", onDark && "w-fit")}
    >
      {compact ? (
        <img
          src={brandingAssets.icon.src}
          alt=""
          width={512}
          height={512}
          className="size-11 shrink-0 object-contain"
          decoding="async"
        />
      ) : (
        <>
          {!onDark && (
            <img
              src={brandingAssets.header.small.src}
              srcSet={`${brandingAssets.header.small.src} 410w, ${brandingAssets.header.large.src} 820w`}
              sizes="(min-width: 768px) 203px, 145px"
              alt=""
              width={410}
              height={81}
              className={cn(horizontalLogoClass, "dark:hidden")}
              decoding="async"
            />
          )}
          <img
            src={brandingAssets.darkBackgroundLogo.src}
            alt=""
            width={brandingAssets.darkBackgroundLogo.width}
            height={brandingAssets.darkBackgroundLogo.height}
            className={cn(horizontalLogoClass, !onDark && "hidden dark:block")}
            decoding="async"
            loading="lazy"
          />
        </>
      )}
    </Link>
  );
}

const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  "shopping-basket": ShoppingBasket,
  shirt: Shirt,
  sparkles: Sparkles,
  tv: Tv,
  smartphone: Smartphone,
  sofa: Sofa,
  "cooking-pot": CookingPot,
  "heart-pulse": HeartPulse,
  baby: Baby,
  pencil: Pencil,
  package: Package,
};
export function CategoryIcon({ name, className }: { name?: string | null; className?: string }) {
  const I = (name && ICONS[name]) || Package;
  return <I className={className} strokeWidth={1.8} />;
}

export function MediaImg({
  path,
  alt,
  className,
  eager,
  fallback,
}: {
  path?: string | null | undefined;
  alt: string;
  className?: string | undefined;
  eager?: boolean | undefined;
  fallback?: ReactNode;
}) {
  const isUrl = !!path && path.startsWith("http");
  const { data, isPending } = useMediaUrl(isUrl ? null : path);
  const image = isUrl ? path : data;
  const src = image && storageImageUrl(image);
  const [loaded, setLoaded] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string>();
  if (fallback && src && failedSrc === src) return fallback;
  if (!src) {
    if (path && isPending)
      return <div className={cn("animate-pulse bg-muted", className)} aria-label={alt} />;
    if (fallback) return fallback;
    return (
      <div
        className={cn("grid place-items-center bg-muted text-muted-foreground", className)}
        aria-label={alt}
      >
        <ImageOff className="size-6 opacity-40" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      decoding="async"
      onLoad={() => setLoaded(true)}
      onError={fallback ? () => setFailedSrc(src) : undefined}
      className={cn(
        "object-cover bg-muted transition-opacity duration-300 motion-reduce:transition-none",
        loaded ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}

export function Section({
  title,
  action,
  children,
  variant = "default",
  icon: Icon,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  variant?: "default" | "marketplace";
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <section
      className={cn(variant === "marketplace" ? "py-3 md:py-4" : "py-8 md:py-12", className)}
    >
      <div
        className={cn(
          "section-heading flex items-center justify-between gap-3",
          variant === "marketplace" ? "mb-3" : "mb-5 border-b border-border/70 pb-3",
        )}
      >
        <h2
          className={cn(
            "flex min-w-0 items-center gap-2 font-bold text-heading",
            variant === "marketplace" ? "text-lg md:text-2xl" : "text-xl md:text-2xl",
          )}
        >
          {Icon && <Icon aria-hidden className="size-5 shrink-0 text-primary md:size-6" />}
          <span>{title}</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div role="status" className="flex min-w-0 flex-col items-center gap-2 px-4 py-6 text-center text-[15px] leading-relaxed text-muted-foreground">
      <Package aria-hidden className="size-6" />
      <p className="max-w-md">{text}</p>
      {action}
    </div>
  );
}

export function LoadingGrid({ n = 4 }: { n?: number }) {
  return (
    <div className="product-grid" aria-busy="true">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="aspect-[4/5] motion-safe:animate-pulse rounded-2xl border border-hairline bg-muted" />
      ))}
    </div>
  );
}

export function ErrorBox({ onRetry }: { onRetry?: () => void }) {
  const { t } = useApp();
  return (
    <div role="alert" className="surface flex flex-col items-center gap-2 p-4 text-center text-[15px]">
      <p className="text-destructive">{t("common.error")}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-11 rounded-full bg-primary-soft px-4 font-semibold text-primary">
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

export function StatusBadge({
  status,
  kind = "order",
}: {
  status: string;
  kind?: "order" | "shop";
}) {
  const { t } = useApp();
  const tone =
    status === "completed" || status === "approved"
      ? "bg-primary-soft text-primary"
      : status === "cancelled" || status === "rejected" || status === "suspended"
        ? "bg-destructive/10 text-destructive"
        : status === "pending"
          ? "bg-gold-soft text-gold-foreground"
          : "bg-accent text-accent-foreground";
  const key = (kind === "order" ? `status.${status}` : `shopstatus.${status}`) as Parameters<
    typeof t
  >[0];
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", tone)}>
      {t(key)}
    </span>
  );
}

/** App-style (phone, tablet, Android app) action bar pinned to the bottom edge. */
export function StickyActionBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="h-20 desk:hidden" aria-hidden />
      <div className="pos-checkout-bar fixed inset-x-0 z-30 border-t border-hairline bg-card px-3 py-2 desk:hidden sm:px-4">
        <div className="mx-auto flex min-w-0 max-w-3xl items-center gap-2 sm:gap-3">
          {children}
        </div>
      </div>
    </>
  );
}

/**
 * In-app back arrow shown beside a detail screen's title.
 * `history` returns to the list the visitor came from (filters and scroll kept by the router);
 * a direct link has no such list, so it opens the safe in-app page instead.
 */
const backArrowClass =
  "-ml-2 inline-grid size-11 shrink-0 place-items-center rounded-full text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring print:hidden";

type BackTarget = "/" | "/orders" | "/account";

export function BackArrow({
  to,
  history = false,
  fallback,
}: {
  to: BackTarget;
  history?: boolean;
  /** Preferred in-app page for a direct link, when it needs route params. */
  fallback?: () => void;
}) {
  const { t } = useApp();
  if (history) return <HistoryBackArrow to={to} {...(fallback ? { fallback } : {})} />;
  return (
    <Link to={to} aria-label={t("common.back")} className={backArrowClass}>
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );
}

export function HistoryBackArrow({
  to,
  fallback,
  showLabel = false,
}: {
  to: BackTarget;
  fallback?: () => void;
  showLabel?: boolean;
}) {
  const { t } = useApp();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  return (
    <button
      type="button"
      aria-label={t("common.back")}
      className={cn(
        backArrowClass,
        showLabel && "inline-flex w-auto gap-1 px-2 text-sm font-semibold",
      )}
      onClick={() => {
        if (canGoBack) router.history.back();
        else if (fallback) fallback();
        else void router.navigate({ to });
      }}
    >
      <ArrowLeft aria-hidden className="size-5" />
      {showLabel && t("common.back")}
    </button>
  );
}
