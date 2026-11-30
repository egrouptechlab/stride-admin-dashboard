"use client";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Empty } from "./dashboard-parts";
import { axisTick, CHART_HEIGHT, CHART_INITIAL, ChartTip } from "./trend-charts";

/** One column: its name and count. */
export interface Column {
  key: string;
  label: string;
  value: number;
}

const whole = new Intl.NumberFormat("en-GB");

/**
 * One count per column on a pale full-height track, the busiest column in signal blue and the
 * rest in a soft tint, so the peak reads at a glance. The hover card gives the exact count.
 */
export function ColumnChart({
  columns,
  label,
  empty,
  caption,
}: {
  columns: readonly Column[];
  /** What is counted, for the hover card: "Payment requests". */
  label: string;
  empty: string;
  caption?: string;
}) {
  const peak = Math.max(0, ...columns.map((column) => column.value));
  if (!peak) return <Empty>{empty}</Empty>;
  return (
    <figure className="flex flex-col gap-2">
      <div style={{ height: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={CHART_INITIAL}>
          <BarChart
            data={columns as Column[]}
            margin={{ top: 8, right: 4, bottom: 0, left: 4 }}
            barCategoryGap="22%"
          >
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={8}
            />
            <Tooltip
              cursor={false}
              content={({ active, payload }) => {
                const column = active && (payload?.[0]?.payload as Column | undefined);
                return column ? (
                  <ChartTip
                    title={column.label}
                    rows={[{ label, value: whole.format(column.value), ink: "text-psp-signal" }]}
                  />
                ) : null;
              }}
            />
            <Bar
              dataKey="value"
              radius={6}
              isAnimationActive={false}
              background={{ className: "fill-psp-pastel-sky", radius: 6 }}
            >
              {columns.map((column) => (
                <Cell
                  key={column.key}
                  className={column.value === peak ? "fill-psp-signal" : "fill-psp-signal/45"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {caption && <figcaption className="text-note text-psp-muted">{caption}</figcaption>}
    </figure>
  );
}
