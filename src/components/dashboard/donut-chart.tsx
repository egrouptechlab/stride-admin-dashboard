"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { cn } from "@/lib/utils";
import { Empty } from "./dashboard-parts";
import { HUE_FILL, HUE_INK, HUE_ORDER, type Hue } from "./series";
import { ChartTip } from "./trend-charts";

/** One slice: its name, the exact figure to show, and a number that only sizes the slice. */
export interface DonutSlice {
  key: string;
  label: ReactNode;
  /** A plain name for the hover card and screen readers. */
  name: string;
  /** Sizes the slice only; never shown. */
  size: number;
  /** The figure, formatted from the BFF's exact value. */
  display: string;
  href?: string;
  hue?: Hue;
}

const SIZE = 200;

/**
 * "How the whole splits": a ring with the total in its middle and, beside it, a legend row per
 * slice with its swatch, name and exact figure, each opening the list behind it. The ring is
 * decoration; the legend carries every figure. More than `max` slices fold the smallest into
 * "Other" when `other` can state their figure exactly.
 */
export function DonutChart({
  slices,
  centre,
  empty,
  max = 6,
  other,
}: {
  slices: readonly DonutSlice[];
  centre: { value: string; label: string };
  empty: string;
  max?: number;
  /** The folded slices' figure, worked exactly by the caller; without it nothing folds. */
  other?: (rest: readonly DonutSlice[]) => string;
}) {
  const shown = slices.filter((slice) => slice.size > 0);
  if (!shown.length) return <Empty>{empty}</Empty>;
  const sorted = [...shown].sort((a, b) => b.size - a.size);
  const rows: DonutSlice[] =
    other && sorted.length > max
      ? [
          ...sorted.slice(0, max - 1),
          {
            key: "other",
            label: "Other",
            name: "Other",
            size: sorted.slice(max - 1).reduce((sum, slice) => sum + slice.size, 0),
            display: other(sorted.slice(max - 1)),
            hue: "grey",
          },
        ]
      : sorted;
  const coloured = rows.map((row, index) => ({
    ...row,
    hue: row.hue ?? HUE_ORDER[index % HUE_ORDER.length],
  }));

  return (
    // The legend sits beside the ring only once the card itself is wide enough, wherever it sits.
    // `my-auto` centres it in a card stretched to its row's height.
    <div className="@container my-auto w-full">
      <div className="flex flex-col items-center gap-5 py-2 @md:flex-row @md:gap-8">
        <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
          <PieChart width={SIZE} height={SIZE}>
            <Pie
              data={coloured}
              dataKey="size"
              nameKey="name"
              innerRadius={70}
              outerRadius={96}
              paddingAngle={coloured.length > 1 ? 2 : 0}
              cornerRadius={4}
              stroke="none"
              isAnimationActive={false}
            >
              {coloured.map((row) => (
                <Cell key={row.key} fill="currentColor" className={HUE_INK[row.hue]} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const row = active && (payload?.[0]?.payload as (typeof coloured)[number]);
                return row ? (
                  <ChartTip
                    title={row.name}
                    rows={[{ label: "Total", value: row.display, ink: HUE_INK[row.hue] }]}
                  />
                ) : null;
              }}
            />
          </PieChart>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="figures text-figure font-bold text-psp-ink">{centre.value}</span>
            <span className="text-caption text-psp-muted">{centre.label}</span>
          </div>
        </div>
        <ul className="flex w-full min-w-0 flex-col gap-2">
          {coloured.map((row) => (
            <li key={row.key} className="flex items-center gap-2.5 text-body">
              <span
                aria-hidden="true"
                className={cn("size-2.5 shrink-0 rounded-full", HUE_FILL[row.hue])}
              />
              {row.href ? (
                <Link
                  href={row.href}
                  className="min-w-0 truncate text-psp-body hover:text-primary hover:underline"
                >
                  {row.label}
                </Link>
              ) : (
                <span className="min-w-0 truncate text-psp-body">{row.label}</span>
              )}
              <span className="figures ml-auto shrink-0 pl-2 font-semibold text-psp-ink">
                {row.display}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
