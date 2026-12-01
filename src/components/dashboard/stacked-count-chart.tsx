"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty } from "./dashboard-parts";
import { HUE_INK, HUE_VAR, type Hue } from "./series";
import { axisTick, CHART_HEIGHT, CHART_INITIAL, ChartLegend, ChartTip } from "./trend-charts";

/** One bucket (an hour or a day) with a count per series key. */
export interface StackedBucket {
  key: string;
  label: string;
  [series: string]: string | number;
}

const whole = new Intl.NumberFormat("en-GB");
const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

/**
 * Counts over time split by series, stacked: how many records per bucket, and what share of them
 * ended which way. The hover card gives each bucket's exact counts.
 */
export function StackedCountChart({
  buckets,
  series,
  empty,
  caption,
}: {
  buckets: readonly StackedBucket[];
  series: readonly { key: string; label: string; hue: Hue }[];
  empty: string;
  caption?: string;
}) {
  const total = buckets.reduce(
    (sum, bucket) => sum + series.reduce((inner, item) => inner + Number(bucket[item.key] ?? 0), 0),
    0
  );
  if (!buckets.length || total === 0) return <Empty>{empty}</Empty>;
  return (
    <figure className="flex flex-col gap-2">
      <ChartLegend items={series.map((item) => ({ label: item.label, ink: HUE_INK[item.hue] }))} />
      <div aria-hidden="true" style={{ height: CHART_HEIGHT + 40 }}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ ...CHART_INITIAL, height: CHART_HEIGHT + 40 }}
        >
          <BarChart
            data={buckets as StackedBucket[]}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barCategoryGap="24%"
          >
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
              width={40}
              allowDecimals={false}
              tickFormatter={(value: number) => compact.format(value)}
            />
            <Tooltip
              cursor={{ className: "fill-psp-neutral-soft/60" }}
              content={({ active, payload }) => {
                const bucket = active && (payload?.[0]?.payload as StackedBucket | undefined);
                return bucket ? (
                  <ChartTip
                    title={bucket.label}
                    rows={series.map((item) => ({
                      label: item.label,
                      value: whole.format(Number(bucket[item.key] ?? 0)),
                      ink: HUE_INK[item.hue],
                    }))}
                  />
                ) : null;
              }}
            />
            {series.map((item, index) => (
              <Bar
                key={item.key}
                dataKey={item.key}
                name={item.label}
                stackId="counts"
                fill={HUE_VAR[item.hue]}
                maxBarSize={28}
                isAnimationActive={false}
                radius={index === series.length - 1 ? [5, 5, 0, 0] : 0}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* The exact counts for keyboard and screen-reader users: the hover card is mouse-only. */}
      <table className="sr-only">
        <caption>Counts per period</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((item) => (
              <th key={item.key} scope="col">
                {item.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket) => (
            <tr key={bucket.key}>
              <th scope="row">{bucket.label}</th>
              {series.map((item) => (
                <td key={item.key}>{whole.format(Number(bucket[item.key] ?? 0))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {caption && <figcaption className="text-note text-psp-muted">{caption}</figcaption>}
    </figure>
  );
}
