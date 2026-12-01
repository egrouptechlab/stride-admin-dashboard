"use client";
import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChartColumn, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Hue } from "./series";
import { CARD_SURFACE } from "./surface";

/** A chart's figures as rows: the first column names each row, the rest are its values. */
export interface ChartTable {
  columns: readonly string[];
  rows: readonly (readonly ReactNode[])[];
}

/** The same figures as the chart, as a plain table: nothing is reachable only by sight or hover. */
function FiguresTable({ title, table }: { title: string; table: ChartTable }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-note">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr className="border-b border-psp-paper-line text-caption uppercase tracking-wide text-psp-muted">
            {table.columns.map((column, index) => (
              <th
                key={column}
                scope="col"
                className={cn("py-2 font-semibold", index > 0 && "text-right")}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-psp-divider last:border-0">
              {row.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row" className="py-2 font-medium text-psp-ink">
                    {cell}
                  </th>
                ) : (
                  <td key={index} className="figures py-2 text-right text-psp-body">
                    {cell}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One dashboard card: the title on the left and the period on the right, the chart or list, then
 * an optional pill that opens the list behind it ("View all payments"). With `table`, a switch in
 * the header shows the same figures as a table.
 */
export function ChartCard({
  title,
  period,
  note,
  action,
  table,
  className,
  children,
}: {
  /** Kept for callers; every card is paper white now and the series carry the colour. */
  hue?: Exclude<Hue, "grey">;
  title: string;
  /** The period label, top right: "Today", "Last 7 days". */
  period?: string;
  /** A short line under the title: what is counted. */
  note?: string;
  action?: { href: string; label: string };
  /** The chart's figures; adds the chart/table switch. Leave out when there is nothing to show. */
  table?: ChartTable | null;
  className?: string;
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const headingId = useId();
  const showTable = asTable && table && table.rows.length > 0;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(CARD_SURFACE, "flex min-w-0 flex-col px-6 py-5", className)}
    >
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <h3 id={headingId} className="font-heading text-title font-bold text-psp-ink">
            {title}
          </h3>
          {note && <span className="mt-0.5 text-note text-psp-muted">{note}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {table && table.rows.length > 0 && (
            <button
              type="button"
              onClick={() => setAsTable((value) => !value)}
              aria-pressed={asTable}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-psp-paper-line px-2.5 text-caption font-semibold text-psp-body hover:bg-psp-pastel-sky focus-visible:outline-2 focus-visible:outline-primary pointer-coarse:h-11"
            >
              {asTable ? (
                <ChartColumn size={14} aria-hidden="true" />
              ) : (
                <Table2 size={14} aria-hidden="true" />
              )}
              {asTable ? "Chart" : "Table"}
              <span className="sr-only"> view of {title}</span>
            </button>
          )}
          {period && (
            <span className="rounded-lg border border-psp-paper-line px-2.5 py-1 text-caption font-semibold text-psp-body">
              {period}
            </span>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {showTable ? <FiguresTable title={title} table={table} /> : children}
      </div>
      {action && (
        <div className="mt-4 flex justify-end">
          <Link
            href={action.href}
            className="rounded-full bg-psp-pastel-sky px-3.5 py-1.5 text-note font-semibold text-primary hover:bg-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
          >
            {action.label}
          </Link>
        </div>
      )}
    </section>
  );
}
