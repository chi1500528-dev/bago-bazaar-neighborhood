import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CheckoutSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="surface p-4 shadow-marketplace sm:p-5">
      <h2 className="hidden font-bold md:block">{title}</h2>
      <Button
        type="button"
        variant="ghost"
        aria-expanded={open}
        onClick={onToggle}
        className="h-auto min-h-11 w-full justify-between whitespace-normal px-0 text-left md:hidden"
      >
        <span>{title}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </Button>
      <div className={cn("mt-3", !open && "hidden md:block")}>{children}</div>
    </section>
  );
}
