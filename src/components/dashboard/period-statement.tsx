"use client";
import { useId, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import type { Change } from "@/lib/dashboard-series";
import { cn } from "@/lib/utils";
import { SectionTitle } from "./dashboard-parts";
import { HUE_INK, type Hue } from "./series";

/** A period figure: its exact value, the change against the previous period, and its trend. */
export interface StatementFigure {
  id: string;
  label: string;
  value: ReactNode;
  /** The tile's badge icon. */
  icon: LucideIcon;
  /** The icon's colour, by what the figure is. Red only for a count of failures. */
  hue: Hue;
  /** The list behind the figure, when it has one. */
  href?: string;
  /** One short line: what it counts, its base, a caveat. */
  note?: string;
  /** Turns the note red: something in the figure needs a look. */
  warn?: boolean;
  change?: Change | null;
  /** Which way is better: money and rates up, waiting times down. */
  good?: "up" | "down";
  /** Per bucket: drawn small beside the figure, the previous period dashed. */
  trend?: { now: readonly (number | null)[]; before?: readonly (number | null)[] };
}

/**
 * The icon square: a soft tint per kind of figure with the icon in a deeper shade of it, so a row
 * of cards reads at a glance (money blue, success green, rates violet, time and counts peach or
 * amber) without out-shouting the figures. Red is only for failures. Every icon keeps 4:1 or
 * more against its tint. The icon is decoration; the label names the figure.
 */
const ICON: Record<Hue, string> = {
  blue: "bg-psp-pastel-sky text-psp-signal ring-psp-signal/15",
  teal: "bg-psp-pastel-mint text-psp-success ring-psp-success/15",
  violet: "bg-psp-pastel-lilac text-psp-pop-lilac ring-psp-pop-lilac/15",
  orange: "bg-psp-pastel-peach text-psp-accent-strong ring-psp-accent-strong/15",
  amber: "bg-psp-pastel-amber text-psp-warning ring-psp-warning/15",
  grey: "bg-psp-pastel-grey text-psp-muted ring-psp-muted/15",
  red: "bg-psp-danger-soft text-psp-danger ring-psp-danger/15",
};

/** The pill's look per outcome: green the way the business wants, red the other, grey flat. */
const PILL = {
  good: "bg-psp-success-soft text-psp-success",
  bad: "bg-psp-danger-soft text-psp-danger",
  flat: "bg-psp-pastel-grey text-psp-muted",
} as const;

/**
 * How a figure moved, as a small pill with an arrow ("↗ +30%"): green when it moved the way the
 * business wants (`good`), red the other way, grey when flat. The comparison is read out.
 */
function ChangePill({
  change,
  good,
  against,
}: {
  change: Change;
  good: "up" | "down";
  against: string;
}) {
  const outcome = change.direction === "flat" ? "flat" : change.direction === good ? "good" : "bad";
  const Arrow =
    change.direction === "up" ? ArrowUpRight : change.direction === "down" ? ArrowDownRight : Minus;
  return (
    <span
      title={`vs ${against}`}
      className={cn(
        "figures inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-caption font-semibold",
        PILL[outcome]
      )}
    >
      <Arrow size={12} aria-hidden="true" />
      {change.text}
      <span className="sr-only"> vs {against}</span>
    </span>
  );
}

/** A path through the points, broken where a value is missing; x and y scaled to the box. */
function sparkPath(values: readonly (number | null)[], top: number, width: number, height: number) {
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  let path = "";
  let open = false;
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      open = false;
      return;
    }
    const x = (index * step).toFixed(1);
    const y = (height - 2 - (top ? (value / top) * (height - 4) : 0)).toFixed(1);
    path += `${open ? "L" : "M"}${x} ${y}`;
    open = true;
  });
  return path;
}

/**
 * The figure's shape over the period, small and quiet beside it: this period in the figure's
 * colour, the previous one dashed and pale. Decoration only: the figure and its change are the
 * information, and the charts below carry the detail.
 */
function Sparkline({ trend, hue }: { trend: NonNullable<StatementFigure["trend"]>; hue: Hue }) {
  const now = trend.now;
  const points = now.filter((value) => value !== null).length;
  if (points < 2) return null;
  const all = [...now, ...(trend.before ?? [])].filter(
    (value): value is number => value !== null && Number.isFinite(value)
  );
  const top = Math.max(0, ...all);
  const width = 96;
  const height = 36;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      className={cn("h-9 w-24 shrink-0 overflow-visible", HUE_INK[hue])}
      fill="none"
    >
      {trend.before && (
        <path
          d={sparkPath(trend.before, top, width, height)}
          stroke="currentColor"
          strokeOpacity={0.3}
          strokeWidth={1.5}
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
      )}
      <path
        d={sparkPath(now, top, width, height)}
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The period's figures as a row of white cards. Each opens with its tinted icon and label, then
 * the exact figure large enough to lead the page, the change against the previous period as a
 * pill, a one-line note, and the figure's trend drawn small on the right when it has one. With
 * `title` the row gets a visible heading; the period picker is the dashboard's `PeriodBar`.
 */
export function PeriodStatement({
  figures,
  against,
  label = "This period",
  title,
  subtitle,
  compact = false,
}: {
  figures: readonly StatementFigure[];
  /** The period compared with, e.g. "previous 7 days"; without it no figure shows a change. */
  against?: string;
  /** What the cards state, for screen readers. */
  label?: string;
  /** A visible heading over the row, e.g. "This period". */
  title?: string;
  /** A short line beside the visible heading. */
  subtitle?: string;
  /** Tighter cards for table pages. */
  compact?: boolean;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3.5">
      {title ? (
        <SectionTitle id={id} title={title} subtitle={subtitle} />
      ) : (
        <h2 id={id} className="sr-only">
          {against ? `${label}, each figure against the ${against}` : label}
        </h2>
      )}
      <dl
        className={cn(
          "grid gap-4 sm:grid-cols-2",
          compact ? "grid-cols-2" : "grid-cols-1",
          figures.length >= 5
            ? "xl:grid-cols-5"
            : figures.length === 4
              ? "xl:grid-cols-4"
              : "xl:grid-cols-3"
        )}
      >
        {figures.map((figure) => {
          // Long values (a date, a large sum in another currency) step down so they fit the tile.
          const long = typeof figure.value === "string" && figure.value.length > 14;
          return (
            <div
              key={figure.id}
              className={cn(
                "flex min-w-0 flex-col rounded-xl surface-paper",
                compact ? "gap-1.5 px-4 py-3" : "gap-3.5 px-5 py-5"
              )}
            >
              <dt className="flex min-w-0 items-center gap-2.5 text-note font-medium text-psp-muted">
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex shrink-0 items-center justify-center rounded-lg ring-1 ring-inset",
                    compact ? "size-7" : "size-9",
                    ICON[figure.hue]
                  )}
                >
                  <figure.icon size={17} />
                </span>
                <span className="line-clamp-2 min-w-0">
                  {figure.href ? (
                    <Link href={figure.href} className="hover:text-primary hover:underline">
                      {figure.label}
                    </Link>
                  ) : (
                    figure.label
                  )}
                </span>
              </dt>
              <dd className={cn("flex min-w-0 flex-col", compact ? "gap-1" : "gap-1.5")}>
                <span className="flex min-w-0 items-end justify-between gap-3">
                  <span
                    className={cn(
                      "figures min-w-0 break-words font-bold leading-none text-psp-ink",
                      long ? "text-heading" : "text-figure"
                    )}
                  >
                    {figure.value}
                  </span>
                  {figure.trend && <Sparkline trend={figure.trend} hue={figure.hue} />}
                </span>
                {(figure.note || (figure.change && against)) && (
                  <span className="flex min-w-0 items-start gap-2">
                    {figure.change && against && (
                      <ChangePill
                        change={figure.change}
                        good={figure.good ?? "up"}
                        against={against}
                      />
                    )}
                    {figure.note && (
                      <span
                        className={cn(
                          // Two lines, never a hover-only tooltip: keyboard and touch users read it.
                          "line-clamp-2 min-w-0 pt-px text-caption",
                          figure.warn ? "font-semibold text-psp-danger" : "text-psp-muted"
                        )}
                      >
                        {figure.note}
                      </span>
                    )}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
