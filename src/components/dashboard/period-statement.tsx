"use client";
import { useId, type ReactNode } from "react";
import Link from "next/link";
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { Change } from "@/lib/dashboard-series";
import { cn } from "@/lib/utils";
import { CARD_SURFACE } from "./chart-card";
import { sparkSegments } from "./metrics";
import { HUE_INK, HUE_VAR, type Hue } from "./series";

/** A period figure: its exact value, the change against the previous period, and its trend. */
export interface StatementFigure {
  id: string;
  label: string;
  value: ReactNode;
  /** The tile's badge icon. */
  icon: LucideIcon;
  /** The tile's colour: its badge, tint and trend. */
  hue: Exclude<Hue, "red">;
  /** The list behind the figure, when it has one. */
  href?: string;
  /** One short line: what it counts, its base, a caveat. */
  note?: string;
  /** Turns the note red: something in the figure needs a look. */
  warn?: boolean;
  change?: Change | null;
  /** Which way is better: money and rates up, waiting times down. */
  good?: "up" | "down";
  /** Per bucket, for the trend line; `before` is the previous period, drawn dashed. */
  trend?: { now: readonly (number | null)[]; before?: readonly (number | null)[] };
}

/** Each hue's tile: a tint from the top left, a solid badge with a coloured glow, a corner disc. */
const TILE: Record<StatementFigure["hue"], { tint: string; badge: string; disc: string }> = {
  blue: {
    tint: "from-psp-series-blue/10",
    badge: "bg-psp-series-blue shadow-psp-series-blue/35",
    disc: "bg-psp-series-blue",
  },
  teal: {
    tint: "from-psp-series-teal/10",
    badge: "bg-psp-series-teal shadow-psp-series-teal/35",
    disc: "bg-psp-series-teal",
  },
  violet: {
    tint: "from-psp-series-violet/10",
    badge: "bg-psp-series-violet shadow-psp-series-violet/35",
    disc: "bg-psp-series-violet",
  },
  orange: {
    tint: "from-psp-series-orange/10",
    badge: "bg-psp-series-orange shadow-psp-series-orange/35",
    disc: "bg-psp-series-orange",
  },
  amber: {
    tint: "from-psp-series-amber/10",
    badge: "bg-psp-series-amber shadow-psp-series-amber/35",
    disc: "bg-psp-series-amber",
  },
  grey: {
    tint: "from-psp-series-grey/10",
    badge: "bg-psp-series-grey shadow-psp-series-grey/35",
    disc: "bg-psp-series-grey",
  },
};

const BOTTOM = 32;

/** The tile's trend: this period filled in the tile's colour, the previous period dashed. */
function Trend({ now, before = [], hue }: NonNullable<StatementFigure["trend"]> & { hue: Hue }) {
  const id = useId();
  const known = [...now, ...before].filter((value): value is number => value !== null);
  if (!known.length) return null;
  const [min, max] = [Math.min(...known), Math.max(...known)];
  const segments = (values: readonly (number | null)[]) => sparkSegments(values, min, max);
  const points = (segment: [number, number][]) => segment.map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <svg
      aria-hidden="true"
      viewBox="-1 -2 102 36"
      preserveAspectRatio="none"
      className={cn("mt-3 h-10 w-full overflow-visible", HUE_INK[hue])}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: HUE_VAR[hue], stopOpacity: 0.3 }} />
          <stop offset="1" style={{ stopColor: HUE_VAR[hue], stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {segments(before).map((segment) => (
        <polyline
          key={`b${points(segment)}`}
          points={points(segment)}
          fill="none"
          strokeWidth={1.25}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
          className="stroke-psp-line-strong"
        />
      ))}
      {segments(now).map((segment) => (
        <g key={`n${points(segment)}`}>
          {segment.length > 1 && (
            <polygon
              points={`${segment[0][0]},${BOTTOM} ${points(segment)} ${segment[segment.length - 1][0]},${BOTTOM}`}
              fill={`url(#${id})`}
            />
          )}
          <polyline
            points={points(segment)}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </svg>
  );
}

/**
 * How a figure moved, as a pill: green when it moved the way the business wants (`good`), red
 * when the other way. The arrow and words carry the meaning; the comparison is read out too.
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
  const Icon =
    change.direction === "up" ? TrendingUp : change.direction === "down" ? TrendingDown : Minus;
  const tone =
    change.direction === "flat"
      ? "bg-psp-neutral-soft text-psp-muted"
      : change.direction === good
        ? "bg-psp-success-soft text-psp-success"
        : "bg-psp-danger-soft text-psp-danger";
  return (
    <span
      title={`vs ${against}`}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-caption font-bold",
        tone
      )}
    >
      <Icon size={12} aria-hidden="true" />
      {change.text}
      <span className="sr-only">vs {against}</span>
    </span>
  );
}

/**
 * The period's figures as a row of tiles, each in its own colour: the badge and label, the big
 * exact figure, how it moved against the previous period, a short note and its trend (previous
 * period dashed). The period picker sits above them.
 */
export function PeriodStatement({
  figures,
  against,
  controls,
}: {
  figures: readonly StatementFigure[];
  /** The period compared with, e.g. "previous 7 days". */
  against: string;
  /** The period picker. */
  controls: ReactNode;
}) {
  return (
    <section aria-labelledby="period-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="period-heading" className="font-heading text-heading font-bold text-psp-ink">
            This period
          </h2>
          <p className="text-note text-psp-muted">Each figure against the {against}</p>
        </div>
        {controls}
      </div>
      <dl
        className={cn(
          "grid grid-cols-1 gap-4 sm:grid-cols-2",
          figures.length >= 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"
        )}
      >
        {figures.map((figure) => {
          const look = TILE[figure.hue];
          return (
            <div
              key={figure.id}
              className={cn(
                CARD_SURFACE,
                "relative flex min-w-0 flex-col overflow-hidden bg-linear-to-br via-white to-white px-5 py-4",
                look.tint
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute -right-8 -top-8 size-28 rounded-full opacity-[0.08]",
                  look.disc
                )}
              />
              <dt className="flex min-w-0 items-center gap-2.5 text-note font-semibold text-psp-body">
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-lg",
                    look.badge
                  )}
                >
                  <figure.icon size={18} />
                </span>
                {figure.href ? (
                  <Link href={figure.href} className="truncate hover:text-primary hover:underline">
                    {figure.label}
                  </Link>
                ) : (
                  <span className="truncate">{figure.label}</span>
                )}
              </dt>
              <dd className="mt-3 flex flex-1 flex-col gap-1">
                <span className="figures text-figure font-bold text-psp-ink">{figure.value}</span>
                <span className="flex items-start justify-between gap-2">
                  {figure.note ? (
                    <span
                      className={cn(
                        "text-note",
                        figure.warn ? "font-semibold text-psp-danger" : "text-psp-muted"
                      )}
                    >
                      {figure.note}
                    </span>
                  ) : (
                    <span />
                  )}
                  {figure.change && (
                    <ChangePill
                      change={figure.change}
                      good={figure.good ?? "up"}
                      against={against}
                    />
                  )}
                </span>
                {figure.trend && <Trend {...figure.trend} hue={figure.hue} />}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
