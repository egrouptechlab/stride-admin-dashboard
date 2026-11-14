"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { ExportButton } from "@/components/ui/export-button";
import { Money } from "@/components/ui/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { statementHref } from "../model";
import { exportRevenueAction, loadRevenueAction } from "../revenue-actions";
import {
  destinationLabel,
  railLabel,
  revenueBreaks,
  type RevenueQuery,
  type RevenueReport,
} from "../revenue";

const cell = "px-3 py-2.5";

/** A section with a heading and a table, or a line saying the period has none. */
function Table({
  title,
  caption,
  head,
  rows,
  empty,
}: {
  title: string;
  caption: string;
  head: { label: string; right?: boolean }[];
  rows: ReactNode[][];
  empty: string;
}) {
  return (
    <section
      aria-label={title}
      className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white"
    >
      <div className="border-b border-psp-divider px-5 py-3.5">
        <h2 className="text-[15px] font-semibold text-psp-ink">{title}</h2>
        <p className="text-[12.5px] text-psp-muted">{caption}</p>
      </div>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead className="bg-psp-header text-left text-[12.5px] text-psp-muted">
              <tr>
                {head.map((column) => (
                  <th key={column.label} className={cn(cell, column.right && "text-right")}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-t border-psp-divider">
                  {row.map((value, column) => (
                    <td key={column} className={cn(cell, head[column].right && "text-right")}>
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-5 py-6 text-sm text-psp-muted">{empty}</p>
      )}
    </section>
  );
}

/**
 * FIN-08: fees earned and provider charges for a period of EAT days, with net revenue per
 * currency, checked against the ledger. Every figure is the BFF's; a difference from the ledger's
 * fee revenue or provider expense is shown as a break with the account statement to look at.
 */
export function RevenueView({
  initial,
  initialQuery,
  ledgerAccounts,
  canExport,
}: {
  initial: RevenueReport;
  initialQuery: RevenueQuery;
  /** `FEE_REVENUE:KES` → the account's id, for the statement behind a break. */
  ledgerAccounts: Record<string, number>;
  /** The caller holds `psp.report.view`. */
  canExport: boolean;
}) {
  const [report, setReport] = useState(initial);
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const latest = useRef(0);
  const breaks = revenueBreaks(report.totals);

  /** Shows `next` once it has loaded; only the latest request counts. */
  function show(next: RevenueQuery) {
    setQuery(next);
    const request = ++latest.current;
    startLoading(async () => {
      const result = await loadRevenueAction(next);
      if (request !== latest.current) return;
      if (result.success && result.data) {
        setReport(result.data);
        setError("");
      } else setError(result.message);
    });
  }

  return (
    <div className="flex flex-col gap-5" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangePicker
          compact
          value={{ from: query.fromDay, to: query.toDay }}
          hint="days in East Africa Time"
          busy={loading}
          onChange={(range) => {
            if (range.from && range.to) show({ fromDay: range.from, toDay: range.to });
          }}
        />
        <div className="flex items-center gap-3">
          <span className="text-[12.5px] text-psp-muted">
            Checked {formatDateTime(report.checkedAt)}
          </span>
          {canExport && (
            <ExportButton
              exportAction={() => exportRevenueAction(query)}
              disabled={loading || Boolean(error)}
            />
          )}
        </div>
      </div>
      {error && <AlertBanner tone="warning">{error}</AlertBanner>}

      {breaks.length > 0 && (
        <section
          aria-label="Breaks"
          className="rounded-2xl border border-psp-danger-line bg-psp-danger-soft px-5 py-4 text-sm text-psp-ink"
        >
          <h2 className="mb-2 text-[15px] font-semibold">
            {breaks.length === 1 ? "1 break" : `${breaks.length} breaks`} against the ledger
          </h2>
          <ul className="flex flex-col gap-1.5">
            {breaks.map((item) => {
              const id = ledgerAccounts[`${item.account}:${item.currency}`];
              return (
                <li key={`${item.kind}:${item.currency}`}>
                  {item.kind === "FEES" ? "Fees" : "Provider charges"} in {item.currency}: the
                  records add up to <Money amount={item.records} currency={item.currency} />, the
                  ledger moved <Money amount={item.ledger} currency={item.currency} problem />, a
                  difference of <Money amount={item.difference} currency={item.currency} problem />.{" "}
                  {id && (
                    <Link
                      href={`${statementHref(id)}?from=${query.fromDay}&to=${query.toDay}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      Open the {item.kind === "FEES" ? "fee revenue" : "provider expense"} statement
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[12.5px] text-psp-body">
            Adjustments, reversals and records the ledger never posted all show up here. Fix them at
            the source or with an adjustment, never in this report.
          </p>
        </section>
      )}

      {report.totals.length ? (
        <section aria-label="Totals" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {report.totals.flatMap((row) =>
            [
              ["Collection fees", row.collectionFees, false],
              ["Payout fees", row.payoutFees, false],
              ["Provider charges", row.providerCharges, false],
              ["Net revenue", row.netRevenue, true],
            ].map(([label, amount, net]) => (
              <div
                key={`${row.currency}:${label}`}
                className={cn(
                  "card-shade rounded-2xl border border-psp-line bg-white px-5 py-4",
                  net && "border-psp-brand-line"
                )}
              >
                <p className="text-[12.5px] text-psp-muted">
                  {label as string} · {row.currency}
                </p>
                <p className="mt-1 text-[22px] font-semibold text-psp-ink">
                  <Money amount={amount as string} currency={row.currency} problem={!!net} />
                </p>
                {net && <p className="text-[12.5px] text-psp-body">Fees less provider charges</p>}
              </div>
            ))
          )}
        </section>
      ) : (
        <p className="card-shade rounded-2xl border border-psp-line bg-white px-5 py-6 text-sm text-psp-muted">
          No fees were earned and no provider charged anything in this period.
        </p>
      )}

      <Table
        title="Collection fees"
        caption="By merchant and service, from payments credited to the merchant"
        head={[
          { label: "Merchant" },
          { label: "Service" },
          { label: "Payments", right: true },
          { label: "Collected", right: true },
          { label: "Fees", right: true },
        ]}
        rows={report.collectionFees.map((row) => [
          row.merchant.name,
          row.service ? (
            <span className="font-mono text-[13px]">{row.service.code}</span>
          ) : (
            <span className="text-psp-muted">—</span>
          ),
          row.count.toLocaleString("en-KE"),
          <Money key="amount" amount={row.amount} currency={row.currency} />,
          <Money key="fees" amount={row.fees} currency={row.currency} className="font-semibold" />,
        ])}
        empty="No collection fees in this period."
      />
      <Table
        title="Payout fees"
        caption="By merchant and destination type, from payouts that succeeded"
        head={[
          { label: "Merchant" },
          { label: "Destination" },
          { label: "Payouts", right: true },
          { label: "Paid out", right: true },
          { label: "Fees", right: true },
        ]}
        rows={report.payoutFees.map((row) => [
          row.merchant.name,
          destinationLabel(row.destinationType),
          row.count.toLocaleString("en-KE"),
          <Money key="amount" amount={row.amount} currency={row.currency} />,
          <Money key="fees" amount={row.fees} currency={row.currency} className="font-semibold" />,
        ])}
        empty="No payout fees in this period."
      />
      <Table
        title="Provider charges"
        caption="By provider and rail, from successful payout attempts"
        head={[
          { label: "Provider" },
          { label: "Rail" },
          { label: "Attempts", right: true },
          { label: "Charges", right: true },
        ]}
        rows={report.providerCharges.map((row) => [
          row.provider.name,
          railLabel(row.rail),
          row.count.toLocaleString("en-KE"),
          <Money
            key="charges"
            amount={row.charges}
            currency={row.currency}
            className="font-semibold"
          />,
        ])}
        empty="No provider charges in this period."
      />
    </div>
  );
}
