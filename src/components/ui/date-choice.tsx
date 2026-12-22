import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { useApp } from "@/lib/app-state";
import { cn } from "@/lib/utils";

export function DateChoice({
  value,
  onValueChange,
  max,
  id,
  className,
  label,
}: {
  value: string;
  onValueChange: (v: string) => void;
  max?: string;
  id?: string;
  className?: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const { lang } = useApp();
  const my = lang === "my",
    locale = my ? "my-MM" : "en-GB";
  const selected = value ? parseISO(value) : undefined;
  const limit = max ? parseISO(max) : undefined;
  const choose = (v: string) => {
    onValueChange(v);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-label={label + " " + value}
          data-date={value}
          className={cn(
            "flex items-center justify-between gap-1 rounded-xl border border-input px-2 text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          {value || "—"} <CalendarDays aria-hidden size={15} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        collisionPadding={8}
        className="w-fit max-w-[95vw] max-h-[min(24rem,78dvh,var(--radix-popover-content-available-height))] overflow-auto overscroll-contain rounded-xl p-0"
      >
        <Calendar
          mode="single"
          autoFocus
          selected={selected}
          defaultMonth={selected ?? limit ?? new Date()}
          {...(limit ? { endMonth: limit, disabled: { after: limit } } : {})}
          onSelect={(day) => choose(day ? format(day, "yyyy-MM-dd") : value)}
          formatters={{
            formatCaption: (d) => d.toLocaleDateString(locale, { month: "long", year: "numeric" }),
            formatWeekdayName: (d) => d.toLocaleDateString(locale, { weekday: "narrow" }),
          }}
          labels={{
            labelPrevious: () => (my ? "ယခင်လ" : "Previous month"),
            labelNext: () => (my ? "နောက်လ" : "Next month"),
            labelDayButton: (d) => d.toLocaleDateString(locale, { dateStyle: "full" }),
          }}
        />
        <div className="flex justify-between border-t text-sm text-primary">
          <button type="button" className="min-h-11 px-3" onClick={() => choose("")}>
            {my ? "ရှင်းရန်" : "Clear"}
          </button>
          <button
            type="button"
            className="min-h-11 px-3"
            onClick={() => choose(max ?? format(new Date(), "yyyy-MM-dd"))}
          >
            {my ? "ယနေ့" : "Today"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
