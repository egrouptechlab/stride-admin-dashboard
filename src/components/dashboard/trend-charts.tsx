"use client";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";

/*
 * The line reports the dashboards share (COL-08, PAY-11), drawn with Recharts. Colours come from
 * tokens through `currentColor`: a mark's class sets its colour, so no hex lives here. This period
 * is brand blue; the previous period is a quiet dashed line, so the eye compares without a legend
 * hunt. Every figure shown is formatted from the BFF's exact strings; numbers only place marks.
 */

export const CHART_HEIGHT = 220;
/** Server render and first paint use this size, so there is no zero-size warning or layout jump. */
export const CHART_INITIAL = { width: 560, height: CHART_HEIGHT };
export const axisTick = { className: "fill-psp-muted text-[11.5px]" };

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
    <div className="rounded-xl border border-psp-line bg-white px-3 py-2 text-[12.5px] shadow-lg">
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
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-psp-body">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              "w-4 border-t-2",
              item.dashed ? "border-dashed" : "border-solid",
              item.ink,
              "border-current"
            )}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const lineProps = { type: "monotone" as const, dot: false, isAnimationActive: false };

/**
 * Money per bucket for this period, with the previous period's bucket at the same position as a
 * dashed line. `amount` and `previous` only place the lines; the tooltip shows the exact figures.
 */
export function MoneyLineChart({
  columns,
  label,
  previousLabel,
  caption,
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
}) {
  return (
    <figure className="flex flex-col gap-2">
      <ChartLegend
        items={[
          { label: "This period", ink: "text-psp-brand" },
          { label: previousLabel, ink: "text-psp-line-strong", dashed: true },
        ]}
      />
      <div style={{ height: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={CHART_INITIAL}>
          <LineChart data={columns} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} className="[&_line]:stroke-psp-divider" />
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
              cursor={{ className: "stroke-psp-line" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <ChartTip
                    title={row.label}
                    rows={[
                      { label, value: row.display, ink: "text-psp-brand" },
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
            <Line
              {...lineProps}
              dataKey="previous"
              name={previousLabel}
              stroke="currentColor"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              className="text-psp-line-strong"
            />
            <Line
              {...lineProps}
              dataKey="amount"
              name={label}
              stroke="currentColor"
              strokeWidth={2.5}
              className="text-psp-brand"
              activeDot={{ r: 4, className: "fill-psp-brand stroke-white" }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-[12.5px] text-psp-muted">{caption}</figcaption>
    </figure>
  );
}

/**
 * A success rate per bucket, 0–100%. Buckets where nothing ended are gaps, not zeros, so a quiet
 * hour never reads as a failure.
 */
export function RateLineChart({
  columns,
  label,
  caption,
}: {
  columns: { label: string; rate: number | null }[];
  label: string;
  caption: string;
}) {
  return (
    <figure className="flex flex-col gap-2">
      <div style={{ height: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={CHART_INITIAL}>
          <LineChart data={columns} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} className="[&_line]:stroke-psp-divider" />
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
              width={40}
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tickFormatter={(value: number) => `${value}%`}
            />
            <Tooltip
              cursor={{ className: "stroke-psp-line" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <ChartTip
                    title={row.label}
                    rows={[
                      {
                        label,
                        value: row.rate === null ? "None ended" : `${row.rate.toFixed(2)}%`,
                        ink: "text-psp-success",
                      },
                    ]}
                  />
                ) : null;
              }}
            />
            <Line
              {...lineProps}
              dataKey="rate"
              name={label}
              stroke="currentColor"
              strokeWidth={2.5}
              connectNulls={false}
              className="text-psp-success"
              dot={{ r: 2.5, className: "fill-psp-success stroke-none" }}
              activeDot={{ r: 4, className: "fill-psp-success stroke-white" }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-[12.5px] text-psp-muted">{caption}</figcaption>
    </figure>
  );
}
