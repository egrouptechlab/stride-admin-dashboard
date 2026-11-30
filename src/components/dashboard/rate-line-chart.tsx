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
import { Empty } from "./dashboard-parts";
import { HUE_INK, HUE_VAR, type Hue } from "./series";
import { axisTick, CHART_HEIGHT, CHART_INITIAL, ChartTip } from "./trend-charts";

/** One bucket's rate (0–100, null when nothing ended) and the exact line the hover card shows. */
export interface RatePoint {
  key: string;
  label: string;
  rate: number | null;
  display: string;
  detail?: string;
}

/**
 * A rate over time as a line with a soft fill, on a fixed 0–100% axis so a dip is never
 * exaggerated. Buckets with nothing to rate leave a gap rather than drawing a zero.
 */
export function RateLineChart({
  points,
  label,
  empty,
  hue = "violet",
}: {
  points: readonly RatePoint[];
  label: string;
  empty: string;
  hue?: Hue;
}) {
  const id = useId().replace(/:/g, "");
  if (!points.some((point) => point.rate !== null)) return <Empty>{empty}</Empty>;
  return (
    <div style={{ height: CHART_HEIGHT }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={CHART_INITIAL}>
        <AreaChart data={points as RatePoint[]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`rate-${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" style={{ stopColor: HUE_VAR[hue], stopOpacity: 0.22 }} />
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
            domain={[0, 100]}
            ticks={[0, 50, 100]}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            width={40}
            tickFormatter={(value: number) => `${value}%`}
          />
          <Tooltip
            cursor={{ className: "stroke-psp-line-strong" }}
            content={({ active, payload }) => {
              const point = active && (payload?.[0]?.payload as RatePoint | undefined);
              return point ? (
                <ChartTip
                  title={point.label}
                  rows={[
                    { label, value: point.display, ink: HUE_INK[hue] },
                    ...(point.detail
                      ? [{ label: "Ended", value: point.detail, ink: "text-psp-line-strong" }]
                      : []),
                  ]}
                />
              ) : null;
            }}
          />
          <Area
            type="monotone"
            isAnimationActive={false}
            dataKey="rate"
            name={label}
            stroke="currentColor"
            strokeWidth={2.5}
            fill={`url(#rate-${id})`}
            className={HUE_INK[hue]}
            dot={{ r: 3, strokeWidth: 2, className: "fill-white stroke-current" }}
            activeDot={{ r: 5, strokeWidth: 3, className: "fill-current stroke-white" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
