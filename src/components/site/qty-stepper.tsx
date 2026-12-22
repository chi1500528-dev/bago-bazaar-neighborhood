import { Minus, Plus } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { cn } from "@/lib/utils";

/** Compact − n + pill. The visible control is small; each button keeps a 44 px touch area. */
export function QtyStepper({
  value,
  onChange,
  max,
  className,
}: {
  value: number;
  onChange: (next: number) => void;
  /** Stock limit; the plus button stops here. */
  max?: number;
  className?: string;
}) {
  const { t } = useApp();
  const button =
    "relative grid size-8 shrink-0 place-items-center rounded-full text-foreground after:absolute after:-inset-1.5 after:content-[''] hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40";
  return (
    <div
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border border-hairline bg-primary-soft/60 px-0.5",
        className,
      )}
    >
      <button
        type="button"
        className={button}
        aria-label={t("pos.decrease")}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden className="size-3.5" />
      </button>
      <span aria-live="polite" className="min-w-7 text-center text-sm font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        className={button}
        aria-label={t("pos.increase")}
        disabled={max !== undefined && value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}
