"use client";
import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";
import { HUE_INK, HUE_VAR, type Hue } from "./series";

/*
 * The money-over-time chart the dashboards share (COL-08, PAY-11, FIN-09), drawn with Recharts.
 * Colours come from tokens through `currentColor` and CSS variables, so no hex lives here. This
 * period is a filled area in its series colour; the previous period is a quiet dashed line, so
 * the eye compares without a legend hunt. Every figure shown is formatted from the BFF's exact strings; numbers only place marks.
 */

/** Tall enough that a trend reads as a shape, not a squeezed line (CREAW's dashboards use 260). */
export const CHART_HEIGHT = 260;
/** Server render and first paint use this size, so there is no zero-size warning or layout jump. */
export const CHART_INITIAL = { width: 560, height: CHART_HEIGHT };
export const axisTick = { className: "fill-psp-muted text-caption" };

const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

/** The hover card every chart shares: the bucket or row name, then each value with its key. */
export function ChartTip({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string; ink: string }[];
}) {
  return (
    <div className="rounded-xl border border-psp-line bg-white px-3.5 py-2.5 text-note shadow-lg">
      <p className="mb-1 font-semibold text-psp-ink">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center gap-2 text-psp-body">
          <span aria-hidden="true" className={cn("size-2 rounded-full bg-current", row.ink)} />
          {row.label}
          <span className="ml-auto pl-3 font-semibold tabular-nums text-psp-ink">{row.value}</span>
        </p>
      ))}
    </div>
  );
}

/** A legend in HTML: a swatch and a label per series, text in ink tokens (never the series colour). */
export function ChartLegend({
  items,
}: {
  items: { label: string; ink: string; dashed?: boolean }[];
}) {
  return (
    <ul className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-note text-psp-body">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              item.dashed
                ? "w-4 border-t-2 border-dashed border-current"
                : "size-2.5 rounded-full bg-current",
              item.ink
            )}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const curve = { type: "monotone" as const, isAnimationActive: false };

/**
 * Money per bucket for this period as a filled area, with the previous period's bucket at the same
 * position as a quiet dashed line. `amount` and `previous` only place the marks; the hover card
 * shows the exact figures.
 */
export function MoneyAreaChart({
  columns,
  label,
  previousLabel,
  caption,
  hue = "blue",
  height = CHART_HEIGHT,
}: {
  columns: {
    label: string;
    amount: number;
    display: string;
    previous: number;
    previousDisplay: string;
  }[];
  /** What the money is: "Collected", "Paid out". */
  label: string;
  previousLabel: string;
  caption: string;
  hue?: Hue;
  height?: number;
}) {
  const id = useId().replace(/:/g, "");
  return (
    <figure className="flex flex-col gap-2">
      <ChartLegend
        items={[
          { label: "This period", ink: HUE_INK[hue] },
          { label: previousLabel, ink: "text-psp-line-strong", dashed: true },
        ]}
      />
      <div style={{ height }}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ ...CHART_INITIAL, height }}
        >
          <AreaChart data={columns} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`area-${id}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" style={{ stopColor: HUE_VAR[hue], stopOpacity: 0.28 }} />
                <stop offset="100%" style={{ stopColor: HUE_VAR[hue], stopOpacity: 0 }} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="4 4"
              className="[&_line]:stroke-psp-divider"
            />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              minTickGap={12}
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(value: number) => compact.format(value)}
            />
            <Tooltip
              cursor={{ className: "stroke-psp-line-strong" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <ChartTip
                    title={row.label}
                    rows={[
                      { label, value: row.display, ink: HUE_INK[hue] },
                      {
                        label: previousLabel,
                        value: row.previousDisplay,
                        ink: "text-psp-line-strong",
                      },
                    ]}
                  />
                ) : null;
              }}
            />
            <Area
              {...curve}
              dataKey="previous"
              name={previousLabel}
              stroke="currentColor"
              fill="none"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              className="text-psp-line-strong"
              activeDot={false}
            />
            <Area
              {...curve}
              dataKey="amount"
              name={label}
              stroke="currentColor"
              fill={`url(#area-${id})`}
              strokeWidth={3}
              className={HUE_INK[hue]}
              activeDot={{ r: 5, strokeWidth: 3, className: "fill-current stroke-white" }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-note text-psp-muted">{caption}</figcaption>
    </figure>
  );
}
