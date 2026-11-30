import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Empty } from "./dashboard-parts";
import { HUE_FILL, HUE_ORDER } from "./series";

/** One ranked row: who, the list behind them, and its figures in column order. */
export interface RankedRow {
  key: string;
  name: string;
  href?: string;
  cells: ReactNode[];
}

/** "Nairobi Supermart" → "NS". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((word) => /^[\p{L}\p{N}]/u.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("") || "?";

/**
 * A short ranked list as a table ("Top merchants"): a coloured initials badge and the name, then
 * the figures, the last in bold. Light rules, no header band, so it reads as part of its card.
 */
export function RankedTable({
  columns,
  rows,
  empty,
  caption,
}: {
  /** The first is the name column; the rest are figures, right-aligned. */
  columns: readonly string[];
  rows: readonly RankedRow[];
  empty: string;
  caption: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <table className="w-full text-left text-body">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-psp-divider text-note font-semibold text-psp-muted">
          {columns.map((column, index) => (
            <th
              key={column}
              scope="col"
              className={cn("pb-2 font-semibold", index > 0 && "pl-3 text-right")}
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={row.key} className="border-b border-psp-divider last:border-b-0">
            <th scope="row" className="py-2.5 font-normal">
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full text-caption font-bold text-white",
                    HUE_FILL[HUE_ORDER[index % HUE_ORDER.length]]
                  )}
                >
                  {initials(row.name)}
                </span>
                {row.href ? (
                  <Link
                    href={row.href}
                    className="truncate font-semibold text-psp-ink hover:text-primary hover:underline"
                  >
                    {row.name}
                  </Link>
                ) : (
                  <span className="truncate font-semibold text-psp-ink">{row.name}</span>
                )}
              </span>
            </th>
            {row.cells.map((cell, cellIndex) => (
              <td
                key={columns[cellIndex + 1]}
                className={cn(
                  "figures py-2.5 pl-3 text-right",
                  cellIndex === row.cells.length - 1 ? "font-bold text-psp-ink" : "text-psp-body"
                )}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
