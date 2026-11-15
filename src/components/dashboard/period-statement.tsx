import type { ReactNode } from "react";
import Link from "next/link";
import { ChangeLine } from "@/components/ui/stat-tile";
import type { Change } from "@/lib/dashboard-series";
import { cn } from "@/lib/utils";
import { sparkSegments } from "./metrics";

/** A period figure: its exact value, the change against the previous period, and its trend. */
export interface StatementFigure {
  id: string;
  label: string;
  value: ReactNode;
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

function Trend({ now, before = [] }: NonNullable<StatementFigure["trend"]>) {
  const known = [...now, ...before].filter((value): value is number => value !== null);
  if (!known.length) return null;
  const [min, max] = [Math.min(...known), Math.max(...known)];
  const line = (values: readonly (number | null)[]) =>
    sparkSegments(values, min, max).map((segment) =>
      segment.map(([x, y]) => `${x},${y}`).join(" ")
    );
  return (
    <svg
      aria-hidden="true"
      viewBox="-1 -2 102 36"
      preserveAspectRatio="none"
      className="mt-1 h-9 w-full overflow-visible"
    >
      {line(before).map((points) => (
        <polyline
          key={`b${points}`}
          points={points}
          fill="none"
          strokeWidth={1.25}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
          className="stroke-psp-line-strong"
        />
      ))}
      {line(now).map((points) => (
        <polyline
          key={`n${points}`}
          points={points}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-psp-brand"
        />
      ))}
    </svg>
  );
}

/**
 * The period's figures as one statement band: big exact figures side by side under the period
 * picker, each with how it moved against the previous period and its own trend (previous period
 * dashed), so the number and its shape are read together. The full chart waits behind "Show the
 * chart".
 */
export function PeriodStatement({
  figures,
  against,
  controls,
  chart,
}: {
  figures: readonly StatementFigure[];
  /** The period compared with, e.g. "previous 7 days". */
  against: string;
  /** The period picker. */
  controls: ReactNode;
  /** The full chart, shown on request. */
  chart?: ReactNode;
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
      <div className="overflow-hidden rounded-xl border border-psp-line bg-white">
        <dl
          className={cn(
            "grid grid-cols-1 sm:grid-cols-2",
            figures.length >= 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"
          )}
        >
          {figures.map((figure) => (
            <div
              key={figure.id}
              className="flex min-w-0 flex-col gap-0.5 border-b border-psp-divider px-5 py-4 sm:border-r xl:border-b-0 xl:last:border-r-0"
            >
              <dt className="text-note text-psp-body">
                {figure.href ? (
                  <Link href={figure.href} className="hover:text-primary hover:underline">
                    {figure.label}
                  </Link>
                ) : (
                  figure.label
                )}
              </dt>
              <dd className="flex flex-col gap-0.5">
                <span className="figures text-figure font-bold text-psp-ink">{figure.value}</span>
                {figure.change && (
                  <ChangeLine change={figure.change} good={figure.good ?? "up"} against={against} />
                )}
                {figure.note && (
                  <span
                    className={cn(
                      "text-note",
                      figure.warn ? "font-semibold text-psp-danger" : "text-psp-body"
                    )}
                  >
                    {figure.note}
                  </span>
                )}
                {figure.trend && <Trend {...figure.trend} />}
              </dd>
            </div>
          ))}
        </dl>
        {chart && (
          <details className="group border-t border-psp-divider">
            <summary className="cursor-pointer px-5 py-2.5 text-note font-semibold text-primary hover:underline">
              <span className="group-open:hidden">Show the chart</span>
              <span className="hidden group-open:inline">Hide the chart</span>
            </summary>
            <div className="px-5 pb-5">{chart}</div>
          </details>
        )}
      </div>
    </section>
  );
}
