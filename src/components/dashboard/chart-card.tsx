import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Hue } from "./series";

/**
 * The dashboards' card frame: rounded, a white edge and the shared lift. Its background is a tint
 * in the card's colour (`TINT`) fading to white, or the shared `surface-card`.
 */
export const CARD_SURFACE = "rounded-xl border border-white/80 surface-lift backdrop-blur-sm";

/** A chart card's shade: its series colour at the top left, fading to white. */
export const TINT: Record<Exclude<Hue, "grey">, string> = {
  blue: "bg-linear-to-br from-psp-series-blue/[0.08] via-white/95 to-white/90",
  teal: "bg-linear-to-br from-psp-series-teal/[0.08] via-white/95 to-white/90",
  violet: "bg-linear-to-br from-psp-series-violet/[0.08] via-white/95 to-white/90",
  orange: "bg-linear-to-br from-psp-series-orange/[0.08] via-white/95 to-white/90",
  amber: "bg-linear-to-br from-psp-series-amber/[0.1] via-white/95 to-white/90",
  red: "bg-linear-to-br from-psp-danger/[0.07] via-white/95 to-white/90",
};

/**
 * One dashboard card: the title on the left and the period on the right over a rule, the chart or
 * list, then an optional pill that opens the list behind it ("View all payments").
 */
export function ChartCard({
  title,
  period,
  note,
  action,
  hue = "blue",
  className,
  children,
}: {
  /** The card's shade. */
  hue?: Exclude<Hue, "grey">;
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
      className={cn(CARD_SURFACE, TINT[hue], "flex min-w-0 flex-col px-5 py-3.5", className)}
    >
      <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-psp-divider pb-2.5">
        <div className="flex min-w-0 flex-col">
          <h3 className="font-heading text-title font-bold text-psp-ink">{title}</h3>
          {note && <span className="text-note text-psp-muted">{note}</span>}
        </div>
        {period && <span className="shrink-0 text-caption text-psp-muted">{period}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {action && (
        <div className="mt-3 flex justify-end">
          <Link
            href={action.href}
            className="rounded-full bg-psp-brand-soft px-3.5 py-1.5 text-note font-semibold text-primary hover:bg-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
          >
            {action.label}
          </Link>
        </div>
      )}
    </section>
  );
}
