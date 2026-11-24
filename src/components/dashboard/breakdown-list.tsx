import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Empty } from "./dashboard-parts";

/** One row of a breakdown: which one, its exact figure, and a bar sized by `share`. */
export interface BreakdownRow {
  key: string;
  label: ReactNode;
  /** The filtered list behind the row. */
  href?: string;
  /** The figure, formatted from the BFF's exact value. */
  value: ReactNode;
  /** The bar's length, 0–100: a share of the total, a rate, or a size against the largest row. */
  share: number;
  /** A line under the row: counts, the base of a rate, a caveat. May hold its own links. */
  detail?: ReactNode;
  /** Danger for rows that count failures; the bar and figure take the tone. */
  tone?: "danger";
}

/**
 * The one shape for "which ones, and how much": top merchants, paybills, statuses, providers,
 * rails, failure codes. A row per item with a gradient bar in one tint, so long lists stay calm
 * and failures alone turn red. The bar is decoration; the figure carries the value.
 */
export function BreakdownList({ rows, empty }: { rows: readonly BreakdownRow[]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3 text-body">
            {row.href ? (
              <Link
                href={row.href}
                className="min-w-0 truncate font-semibold text-psp-ink hover:text-primary hover:underline"
              >
                {row.label}
              </Link>
            ) : (
              <span className="min-w-0 truncate font-semibold text-psp-ink">{row.label}</span>
            )}
            <span
              className={cn(
                "figures shrink-0 font-semibold",
                row.tone === "danger" ? "text-psp-danger" : "text-psp-ink"
              )}
            >
              {row.value}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="block h-2.5 overflow-hidden rounded-full bg-psp-divider"
          >
            <span
              className={cn(
                "block h-full rounded-full bg-linear-to-r",
                row.tone === "danger"
                  ? "from-psp-danger to-psp-series-orange"
                  : "from-psp-series-teal to-psp-series-teal/55"
              )}
              style={{ width: `${row.share}%` }}
            />
          </span>
          {row.detail && <span className="text-note text-psp-body">{row.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
