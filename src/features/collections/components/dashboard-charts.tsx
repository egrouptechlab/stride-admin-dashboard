"use client";
import Link from "next/link";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { ChartTip } from "@/components/dashboard/trend-charts";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { REQUEST_LOOKS } from "../model";

/*
 * The requests-by-status ring for the collections dashboard (COL-08). The line reports are the
 * shared ones in `components/dashboard/trend-charts`. Colours come from tokens via `currentColor`.
 */

const STATUS_INK: Record<string, string> = {
  SUCCESS: "text-psp-success",
  PENDING: "text-psp-warning",
  FAILED: "text-psp-danger",
  EXPIRED: "text-psp-muted",
  CANCELLED: "text-psp-line-strong",
};

/** Requests by status as a ring with the total inside; each legend row opens the filtered list. */
export function StatusRing({
  byStatus,
  total,
  days,
}: {
  byStatus: Record<string, number>;
  total: number;
  days: string;
}) {
  const slices = Object.entries(byStatus)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => ({ status, count, look: statusLook(REQUEST_LOOKS, status) }));
  if (!slices.length)
    return <p className="text-sm text-psp-muted">No payment requests in the period.</p>;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative size-[180px] shrink-0">
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 180, height: 180 }}
        >
          <PieChart>
            <Pie
              data={slices}
              dataKey="count"
              nameKey="status"
              innerRadius={58}
              outerRadius={84}
              paddingAngle={slices.length > 1 ? 2 : 0}
              cornerRadius={4}
              stroke="none"
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell
                  key={slice.status}
                  fill="currentColor"
                  className={STATUS_INK[slice.status] ?? "text-psp-muted"}
                />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const slice = active && payload?.[0]?.payload;
                return slice ? (
                  <ChartTip
                    title={slice.look.label}
                    rows={[
                      {
                        label: "Requests",
                        value: String(slice.count),
                        ink: STATUS_INK[slice.status] ?? "text-psp-muted",
                      },
                    ]}
                  />
                ) : null;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <strong className="font-heading text-[26px] leading-none font-bold tabular-nums text-psp-ink">
            {total}
          </strong>
          <span className="text-[12px] text-psp-muted">requests</span>
        </span>
      </div>
      <ul className="flex w-full flex-col">
        {slices.map((slice) => (
          <li key={slice.status}>
            <Link
              href={`/collections/requests?status=${slice.status}&${days}`}
              className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-psp-surface"
            >
              <span className="flex items-center gap-2 text-[14px] text-psp-ink-soft">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2.5 rounded-sm bg-current",
                    STATUS_INK[slice.status] ?? "text-psp-muted"
                  )}
                />
                {slice.look.label}
              </span>
              <span className="font-semibold tabular-nums">
                {slice.count}
                <span className="ml-2 text-[12.5px] font-normal text-psp-muted">
                  {Math.round((slice.count * 100) / total)}%
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
