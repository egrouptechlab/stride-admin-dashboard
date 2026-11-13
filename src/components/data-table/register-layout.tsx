"use client";
import type { ReactNode } from "react";
import { ListStats, type ListStat } from "./list-stats";
import { ListToolbar } from "./list-toolbar";
import { MoneyCards, type MoneyCardItem } from "./money-cards";

/**
 * A list page as CREAW laid it out: stat tiles (from BFF totals, never summed from one page), money
 * cards where the list has money (the BFF's sums for the filters), an optional row of tabs, the toolbar (search, filters, the main action), then the table card with
 * its pagination centred underneath.
 */
export function RegisterLayout({
  stats,
  money,
  tabs,
  toolbar,
  banner,
  table,
  pagination,
}: {
  stats?: readonly ListStat[];
  /** Money cards under the count tiles: the BFF's sums, following the list's filters. */
  money?: { items: readonly MoneyCardItem[]; filtered: boolean };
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
      {money && <MoneyCards items={money.items} filtered={money.filtered} />}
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
