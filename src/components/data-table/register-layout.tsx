"use client";
import type { ReactNode } from "react";
import { ListStats, type ListStat } from "./list-stats";
import { ListToolbar } from "./list-toolbar";

/**
 * A list page as CREAW laid it out: stat tiles (from BFF totals, never summed from one page), an
 * optional row of tabs, the toolbar (search, filters, the main action), then the table card with
 * its pagination centred underneath.
 */
export function RegisterLayout({
  stats,
  tabs,
  toolbar,
  banner,
  table,
  pagination,
}: {
  stats?: readonly ListStat[];
  tabs?: ReactNode;
  toolbar: Parameters<typeof ListToolbar>[0];
  /** A notice or error shown above the toolbar. */
  banner?: ReactNode;
  table: ReactNode;
  pagination?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5">
      {stats && <ListStats items={stats} />}
      {banner}
      {tabs}
      <ListToolbar {...toolbar} />
      <section className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white">
        {table}
        {pagination && <div className="border-t border-psp-divider px-5">{pagination}</div>}
      </section>
    </div>
  );
}
