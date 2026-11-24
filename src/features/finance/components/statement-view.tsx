"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { loadStatementAction } from "../actions";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  entryHref,
  sourceHref,
  type Statement,
  type StatementQuery,
} from "../model";
import { TABLE } from "@/components/ui/table-styles";

const cell = TABLE.cell;

/**
 * FIN-02: an account's statement for a range of EAT days. Opening and closing come from the BFF
 * whatever page is shown; lines are oldest first with the balance after each.
 */
export function StatementView({
  initial,
  initialQuery,
}: {
  initial: Statement;
  initialQuery: StatementQuery;
}) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const { account } = data;
  const look = statusLook(ACCOUNT_LOOKS, account.status);

  const load = (next: StatementQuery) => {
    setQuery(next);
    startLoading(async () => {
      const reply = await loadStatementAction(next).catch(() => null);
      if (reply?.success && reply.data) {
        setData(reply.data);
        setError("");
      } else setError(reply?.message ?? "Could not load the statement. Try again.");
    });
  };

  return (
    <div className="flex flex-col gap-5" aria-busy={loading}>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-psp-line surface-card px-5 py-4">
        <div className="flex flex-col gap-1">
          <span className="text-note text-psp-body">
            {ACCOUNT_TYPE_LABELS[account.accountType] ?? account.accountType} ·{" "}
            {account.owner?.name ?? "Platform"} ·{" "}
            {account.normalSide === "DEBIT" ? "Debit" : "Credit"}
            -normal
          </span>
          <span className="flex items-center gap-2">
            <strong className="font-heading text-heading text-psp-ink">{account.name}</strong>
            <StatusBadge tone={look.tone} dot>
              {look.label}
            </StatusBadge>
          </span>
        </div>
        <DateRangePicker
          compact
          value={{ from: query.fromDay, to: query.toDay }}
          hint="days in East Africa Time"
          busy={loading}
          onChange={(range) =>
            range.from &&
            range.to &&
            load({ ...query, fromDay: range.from, toDay: range.to, page: 1 })
          }
        />
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-psp-danger-soft px-4 py-3 text-body text-psp-danger"
        >
          {error}
        </p>
      )}

      <dl className={cn("grid grid-cols-1 gap-3 sm:grid-cols-3", loading && "opacity-60")}>
        {[
          { label: "Opening balance", value: data.openingBalance },
          { label: "Closing balance", value: data.closingBalance },
          { label: "Balance now", value: account.balance },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-psp-line surface-card px-5 py-4"
          >
            <dt className="text-note text-psp-body">{item.label}</dt>
            <dd className="font-heading text-heading font-bold">
              <Money amount={item.value} currency={account.currency} problem />
            </dd>
          </div>
        ))}
      </dl>

      <section
        aria-label="Statement lines"
        className={cn(
          "overflow-hidden rounded-xl border border-psp-line surface-card",
          loading && "opacity-60"
        )}
      >
        {data.items.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead className={TABLE.head}>
                <tr>
                  <th className={cell}>Date</th>
                  <th className={cell}>Entry</th>
                  <th className={cell}>Source</th>
                  <th className={cell}>Description</th>
                  <th className={cn(cell, "text-right")}>Debit</th>
                  <th className={cn(cell, "text-right")}>Credit</th>
                  <th className={cn(cell, "text-right")}>Balance after</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((line) => {
                  const href = sourceHref(line.source);
                  return (
                    <tr key={line.lineId} className="border-t border-psp-divider">
                      <td className={cn(cell, "whitespace-nowrap")}>
                        {formatDateTime(line.createdAt)}
                      </td>
                      <td className={cell}>
                        <Link
                          href={entryHref(line.entryId)}
                          className="flex flex-col hover:underline"
                        >
                          <span className="font-mono text-note text-primary">
                            LE-{line.entryId}
                          </span>
                          <span className="text-note text-psp-body">
                            {ENTRY_TYPE_LABELS[line.entryType] ?? line.entryType}
                          </span>
                        </Link>
                      </td>
                      <td className={cn(cell, "font-mono text-note")}>
                        {href ? (
                          <Link href={href} className="text-primary hover:underline">
                            {line.sourceReference}
                          </Link>
                        ) : (
                          line.sourceReference
                        )}
                      </td>
                      <td className={cell}>{line.description}</td>
                      <td className={cn(cell, "text-right")}>
                        {line.debit === "0" ? (
                          ""
                        ) : (
                          <Money amount={line.debit} currency={account.currency} />
                        )}
                      </td>
                      <td className={cn(cell, "text-right")}>
                        {line.credit === "0" ? (
                          ""
                        ) : (
                          <Money amount={line.credit} currency={account.currency} />
                        )}
                      </td>
                      <td className={cn(cell, "text-right font-semibold")}>
                        <Money amount={line.balanceAfter} currency={account.currency} problem />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-6 text-body text-psp-muted">
            No lines in this period. The balance stayed at the opening balance.
          </p>
        )}
        <div className="border-t border-psp-divider px-5">
          <Pagination
            layout="centered"
            page={data.page}
            pageSize={data.pageSize as PageSize}
            totalItems={data.totalItems}
            onPageChange={(page) => load({ ...query, page })}
            onPageSizeChange={(pageSize) => load({ ...query, pageSize, page: 1 })}
            hint="Oldest line first"
          />
        </div>
      </section>
    </div>
  );
}
