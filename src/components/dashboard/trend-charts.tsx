"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

/*
 * Charts the dashboards share (COL-08, PAY-11), drawn with Recharts. Colours come from tokens
 * through `currentColor`: a mark's class sets its colour, so no hex lives here. Status colours
 * appear only where the series is a status; plain magnitudes are brand blue.
 */

export const CHART_HEIGHT = 220;
/** Server render and first paint use this size, so there is no zero-size warning or layout jump. */
export const CHART_INITIAL = { width: 560, height: CHART_HEIGHT };
export const axisTick = { className: "fill-psp-muted text-[11.5px]" };
/** Thin marks with a 2px surface gap between stacked segments (dataviz → marks). */
const barMarks = "[&_.recharts-rectangle]:stroke-white [&_.recharts-rectangle]:stroke-2";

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
export function ChartLegend({ items }: { items: { label: string; ink: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-psp-body">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-2.5 rounded-sm bg-current", item.ink)} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Money per bucket in one currency. `amount` is only the bar's height; the tooltip shows
 * `display`, formatted from the BFF's exact string.
 */
export function MoneyTrendChart({
  columns,
  label,
  caption,
}: {
  columns: { label: string; amount: number; display: string }[];
  /** What the money is: "Received", "Paid out". */
  label: string;
  caption: string;
}) {
  return (
    <figure className="flex flex-col gap-2">
      <div style={{ height: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={CHART_INITIAL}>
          <BarChart data={columns} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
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
              cursor={{ className: "fill-psp-canvas" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <ChartTip
                    title={row.label}
                    rows={[{ label, value: row.display, ink: "text-psp-brand" }]}
                  />
                ) : null;
              }}
            />
            <Bar
              dataKey="amount"
              name={label}
              fill="currentColor"
              className="text-psp-brand"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-[12.5px] text-psp-muted">{caption}</figcaption>
    </figure>
  );
}

/** Counts per bucket split into outcomes, stacked in the order given (first at the bottom). */
export function StackedTrendChart<K extends string>({
  columns,
  keys,
}: {
  columns: ({ label: string } & Record<K, number>)[];
  keys: readonly { key: K; label: string; ink: string }[];
}) {
  return (
    <figure className="flex flex-col gap-2">
      <ChartLegend items={keys.map(({ label, ink }) => ({ label, ink }))} />
      <div style={{ height: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={CHART_INITIAL}>
          <BarChart data={columns} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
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
              width={32}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ className: "fill-psp-canvas" }}
              content={({ active, payload }) => {
                const row = active && payload?.[0]?.payload;
                return row ? (
                  <ChartTip
                    title={row.label}
                    rows={keys.map(({ key, label, ink }) => ({
                      label,
                      ink,
                      value: String(row[key]),
                    }))}
                  />
                ) : null;
              }}
            />
            {keys.map(({ key, label, ink }, index) => (
              <Bar
                key={key}
                dataKey={key}
                name={label}
                stackId="outcomes"
                fill="currentColor"
                className={cn(ink, barMarks)}
                radius={index === keys.length - 1 ? [4, 4, 0, 0] : 0}
                maxBarSize={28}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
