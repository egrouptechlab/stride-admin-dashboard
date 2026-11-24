import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Minus,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { StatusTone } from "@/components/ui/status-badge";
import type { Change } from "@/lib/dashboard-series";
import { cn } from "@/lib/utils";

/** What a tile counts: brand for totals, a status tone when it counts records in that state. */
export type StatTone = StatusTone | "brand";

/** The icon's ink per tone: the only colour on a tile besides a warning or a change line. */
export const STAT_TONES: Record<StatTone, string> = {
  brand: "text-psp-brand",
  info: "text-psp-info",
  success: "text-psp-success",
  warning: "text-psp-warning",
  danger: "text-psp-danger",
  neutral: "text-psp-body",
};

/** A status tile's card tint, matching its tone; totals (brand) take the page's cycle. */
const TONE_TINT: Partial<Record<StatTone, string>> = {
  success: "var(--psp-success)",
  warning: "var(--psp-series-amber)",
  danger: "var(--psp-danger)",
  info: "var(--psp-info)",
  neutral: "var(--psp-series-grey)",
};

/**
 * How a figure moved against the previous period. Green when it moved the way the business wants
 * (`good`), red when it moved the other way; the words carry the meaning, not the colour alone.
 */
export function ChangeLine({
  change,
  good,
  against,
}: {
  change: Change;
  good: "up" | "down";
  against: string;
}) {
  const Icon =
    change.direction === "up" ? TrendingUp : change.direction === "down" ? TrendingDown : Minus;
  const tone =
    change.direction === "flat"
      ? "text-psp-muted"
      : change.direction === good
        ? "text-psp-success"
        : "text-psp-danger";
  return (
    <span className={cn("flex items-center gap-1 text-note font-semibold", tone)}>
      <Icon size={14} aria-hidden="true" />
      {change.text}
      <span className="font-normal text-psp-muted">vs {against}</span>
    </span>
  );
}

export interface StatTileProps {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  /** A short line under the figure: what it adds up, or a caveat. */
  note?: string;
  /** Turns the note red with a warning mark: the figure needs someone. */
  warn?: boolean;
  /** What the figure counts; brand (a total) by default. */
  tone?: StatTone;
  /** Marks the tile whose filter the list is showing. */
  active?: boolean;
  /** With a link the tile opens the list behind it; without, it is a statistic. */
  href?: string;
  /** Against the previous period of equal length; null or absent when there is none. */
  change?: Change | null;
  /** Which way is better for the business: money and rates up, waiting times down. */
  good?: "up" | "down";
  /** The period compared with, e.g. "previous 7 days". */
  against?: string;
}

/**
 * The one figure tile: list stats (`ListStats`), money cards and the dashboards all use it, so a
 * figure looks the same wherever it appears. Figures come from the BFF; nothing here adds up.
 */
export function StatTile({
  icon: Icon,
  label,
  value,
  note,
  warn = false,
  tone = "brand",
  active = false,
  href,
  change,
  good = "up",
  against,
}: StatTileProps) {
  const frame = cn(
    "flex items-start gap-3 rounded-xl border surface-card px-4 py-3.5 sm:px-5 sm:py-4",
    active ? "border-primary ring-1 ring-primary" : "border-psp-line"
  );
  const tint = TONE_TINT[tone];
  const style = tint ? ({ "--card-tint": tint } as CSSProperties) : undefined;
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5 text-note text-psp-body">
          <Icon size={15} aria-hidden="true" className={cn("shrink-0", STAT_TONES[tone])} />
          <span className="truncate">{label}</span>
        </span>
        <strong className="figures text-figure font-bold text-psp-ink">{value}</strong>
        {note && (
          <span
            className={cn(
              "text-note",
              warn ? "flex items-center gap-1 font-semibold text-psp-danger" : "text-psp-body"
            )}
          >
            {warn && <AlertTriangle size={13} aria-hidden="true" />}
            {note}
          </span>
        )}
        {change && against && <ChangeLine change={change} good={good} against={against} />}
      </span>
    </>
  );
  if (!href)
    return (
      <div className={frame} style={style}>
        {body}
      </div>
    );
  return (
    <Link
      href={href}
      style={style}
      className={cn(
        frame,
        "group hover:border-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
      )}
    >
      {body}
      <ArrowRight
        size={16}
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-psp-faint group-hover:text-primary"
      />
    </Link>
  );
}
