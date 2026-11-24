import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The dashboards' card surface: white, slightly see-through on the page wash, softly lifted. */
export const CARD_SURFACE =
  "rounded-xl border border-white/80 bg-white/90 shadow-[0_1px_2px_rgb(20_30_50/0.04),0_6px_20px_rgb(20_30_50/0.05)] backdrop-blur-sm";

/**
 * One dashboard card: the title on the left and the period on the right over a rule, the chart or
 * list, then an optional pill that opens the list behind it ("View all payments").
 */
export function ChartCard({
  title,
  period,
  note,
  action,
  className,
  children,
}: {
  title: string;
  /** The period label, top right: "Today", "Last 7 days". */
  period?: string;
  /** A short line under the title: what is counted. */
  note?: string;
  action?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(CARD_SURFACE, "flex min-w-0 flex-col px-5 py-4", className)}
    >
      <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-psp-divider pb-3">
        <div className="flex min-w-0 flex-col">
          <h3 className="font-heading text-title font-bold text-psp-ink">{title}</h3>
          {note && <span className="text-note text-psp-muted">{note}</span>}
        </div>
        {period && <span className="shrink-0 text-caption text-psp-muted">{period}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {action && (
        <div className="mt-4 flex justify-end">
          <Link
            href={action.href}
            className="rounded-full bg-psp-brand-soft px-4 py-2 text-note font-semibold text-primary hover:bg-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
          >
            {action.label}
          </Link>
        </div>
      )}
    </section>
  );
}
