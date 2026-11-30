import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Hue } from "./series";

/** The dashboards' card frame: a paper-white card with a cool hairline, on the mist page. */
export const CARD_SURFACE = "rounded-xl surface-paper";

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
  /** Kept for callers; every card is paper white now and the series carry the colour. */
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
      className={cn(CARD_SURFACE, "flex min-w-0 flex-col px-5 py-4", className)}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <h3 className="font-heading text-title font-bold text-psp-ink">{title}</h3>
          {note && <span className="text-note text-psp-muted">{note}</span>}
        </div>
        {period && (
          <span className="shrink-0 rounded-lg border border-psp-paper-line px-2.5 py-1 text-caption font-semibold text-psp-body">
            {period}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {action && (
        <div className="mt-3 flex justify-end">
          <Link
            href={action.href}
            className="rounded-full bg-psp-pastel-sky px-3.5 py-1.5 text-note font-semibold text-primary hover:bg-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
          >
            {action.label}
          </Link>
        </div>
      )}
    </section>
  );
}
