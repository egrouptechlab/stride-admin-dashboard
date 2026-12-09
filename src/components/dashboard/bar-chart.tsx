"use client";
import { useId } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Empty } from "./dashboard-parts";
import { HUE_INK, HUE_VAR, type Hue } from "./series";
import { axisTick, CHART_HEIGHT, CHART_INITIAL, ChartLegend, ChartTip } from "./trend-charts";

/** One group: its name and two counts, each with the exact figure the hover card shows. */
export interface BarGroup {
  key: string;
  label: string;
  a: number;
  b: number;
  /** Extra lines for the hover card, e.g. how the second count splits. */
  detail?: { label: string; value: string }[];
}

const whole = new Intl.NumberFormat("en-GB");
const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

/**
 * Two counts side by side per group ("paid" against "failed" per paybill): rounded bars in a
 * gradient of their colour over a pale full-height track, so the eye reads both the pair and the
 * scale. The hover card gives the exact counts.
 */
export function GroupedBarChart({
  groups,
  series,
  empty,
  caption,
  height = CHART_HEIGHT,
}: {
  groups: readonly BarGroup[];
  series: readonly [{ label: string; hue: Hue }, { label: string; hue: Hue }];
  empty: string;
  caption?: string;
  height?: number;
}) {
  const id = useId().replace(/:/g, "");
  if (!groups.length || groups.every((group) => group.a + group.b === 0))
    return <Empty>{empty}</Empty>;
  const bar = { radius: 6, maxBarSize: 22, isAnimationActive: false } as const;
  return (
    <figure className="flex flex-col gap-2">
      <ChartLegend items={series.map((item) => ({ label: item.label, ink: HUE_INK[item.hue] }))} />
      <div style={{ height }}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ ...CHART_INITIAL, height }}
        >
          <BarChart
            data={groups as BarGroup[]}
            margin={{ top: 20, right: 8, bottom: 0, left: 0 }}
            barGap={4}
            barCategoryGap="28%"
          >
            <defs>
              {series.map((item, index) => (
                <linearGradient
                  key={item.label}
                  id={`bar-${id}-${index}`}
                  x1="0"
                  x2="0"
                  y1="0"
                  y2="1"
                >
                  <stop offset="0%" style={{ stopColor: HUE_VAR[item.hue], stopOpacity: 1 }} />
                  <stop offset="100%" style={{ stopColor: HUE_VAR[item.hue], stopOpacity: 0.55 }} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="4 4"
              className="[&_line]:stroke-psp-divider"
            />
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval={0} />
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
                const row = active && (payload?.[0]?.payload as BarGroup | undefined);
                return row ? (
                  <ChartTip
                    title={row.label}
                    rows={[
                      {
                        label: series[0].label,
                        value: whole.format(row.a),
                        ink: HUE_INK[series[0].hue],
                      },
                      {
                        label: series[1].label,
                        value: whole.format(row.b),
                        ink: HUE_INK[series[1].hue],
                      },
                      ...(row.detail ?? []).map((line) => ({ ...line, ink: "text-transparent" })),
                    ]}
                  />
                ) : null;
              }}
            />
            <Bar
              {...bar}
              dataKey="a"
              name={series[0].label}
              fill={`url(#bar-${id}-0)`}
              background={{ className: "fill-psp-pastel-sky", radius: 6 }}
            >
              {/* Each count printed on its bar: the pair reads without colour or hover. */}
              <LabelList
                dataKey="a"
                position="top"
                formatter={(value) => compact.format(Number(value))}
                className="fill-psp-body text-caption"
              />
            </Bar>
            <Bar
              {...bar}
              dataKey="b"
              name={series[1].label}
              fill={`url(#bar-${id}-1)`}
              background={{ className: "fill-psp-pastel-sky", radius: 6 }}
            >
              {/* Each count printed on its bar: the pair reads without colour or hover. */}
              <LabelList
                dataKey="b"
                position="top"
                formatter={(value) => compact.format(Number(value))}
                className="fill-psp-body text-caption"
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {caption && <figcaption className="text-note text-psp-muted">{caption}</figcaption>}
    </figure>
  );
}
