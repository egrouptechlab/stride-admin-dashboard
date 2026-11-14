"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PAYOUT_LOOKS } from "@/features/payouts/model";
import { HOLD_LOOKS } from "../model";
import {
  BREAK_LABELS,
  CHECK_NAMES,
  breakLinks,
  type BreakPage,
  type BreakQuery,
  type ReconciliationBreak,
  type ReconciliationCheck,
  type ReconciliationQuery,
  type ReconciliationSummary,
} from "../reconciliation";
import { loadBreaksAction, loadReconciliationAction } from "../reconciliation-actions";

const cell = "px-3 py-2.5 align-top";
const head = "bg-psp-header text-left text-[12.5px] text-psp-muted";

function Sides({ row }: { row: ReconciliationBreak }) {
  const { source, ledger } = breakLinks(row);
  return (
    <span className="flex flex-col gap-1 text-[13px]">
      {[source, ledger].map(
        (link) =>
          link && (
            <Link key={link.label} href={link.href} className="text-primary hover:underline">
              {link.label}
            </Link>
          )
      )}
    </span>
  );
}

function Kind({ kind }: { kind: string }) {
  return <StatusBadge tone="danger">{BREAK_LABELS[kind] ?? kind}</StatusBadge>;
}

function BreakTable({ check, rows }: { check: ReconciliationCheck; rows: ReconciliationBreak[] }) {
  if (check === "collections")
    return (
      <table className="w-full text-[14px]">
        <thead className={head}>
          <tr>
            <th className={cell}>Break</th>
            <th className={cell}>Day · paybill</th>
            <th className={cell}>Record</th>
            <th className={cn(cell, "text-right")}>Received</th>
            <th className={cn(cell, "text-right")}>In the ledger</th>
            <th className={cn(cell, "text-right")}>Difference</th>
            <th className={cell}>Both sides</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) =>
            row.check !== "collections" ? null : (
              <tr key={index} className="border-t border-psp-divider">
                <td className={cell}>
                  <Kind kind={row.kind} />
                </td>
                <td className={cn(cell, "whitespace-nowrap")}>
                  {row.day}
                  <span className="block font-mono text-[12.5px] text-psp-body">
                    {row.paybill?.shortcode ?? "—"}
                  </span>
                </td>
                <td className={cn(cell, "font-mono text-[13px]")}>
                  {row.payment?.receipt ??
                    (row.entry ? `LE-${row.entry.id}` : "Every posted payment that day")}
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.sourceAmount} currency={row.currency} />
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.ledgerAmount} currency={row.currency} />
                </td>
                <td className={cn(cell, "text-right font-semibold text-psp-danger")}>
                  <Money amount={row.difference} currency={row.currency} />
                </td>
                <td className={cell}>
                  <Sides row={row} />
                </td>
              </tr>
            )
          )}
        </tbody>
      </table>
    );
  if (check === "suspense")
    return (
      <table className="w-full text-[14px]">
        <thead className={head}>
          <tr>
            <th className={cell}>Paybill</th>
            <th className={cn(cell, "text-right")}>Suspense balance</th>
            <th className={cn(cell, "text-right")}>Open cases</th>
            <th className={cn(cell, "text-right")}>Difference</th>
            <th className={cell}>Both sides</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) =>
            row.check !== "suspense" ? null : (
              <tr key={index} className="border-t border-psp-divider">
                <td className={cn(cell, "font-mono")}>{row.paybill.shortcode}</td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.ledgerBalance} currency={row.currency} />
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.openCases.amount} currency={row.currency} />
                  <span className="block text-[12.5px] text-psp-body">
                    {row.openCases.count} {row.openCases.count === 1 ? "case" : "cases"}
                  </span>
                </td>
                <td className={cn(cell, "text-right font-semibold text-psp-danger")}>
                  <Money amount={row.difference} currency={row.currency} />
                </td>
                <td className={cell}>
                  <Sides row={row} />
                </td>
              </tr>
            )
          )}
        </tbody>
      </table>
    );
  if (check === "payout-holds")
    return (
      <table className="w-full text-[14px]">
        <thead className={head}>
          <tr>
            <th className={cell}>Break</th>
            <th className={cell}>Payout · merchant</th>
            <th className={cell}>Payout status</th>
            <th className={cell}>Hold</th>
            <th className={cn(cell, "text-right")}>Total debit</th>
            <th className={cell}>Both sides</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            if (row.check !== "payout-holds") return null;
            const payoutLook = statusLook(PAYOUT_LOOKS, row.payout.status);
            return (
              <tr key={index} className="border-t border-psp-divider">
                <td className={cell}>
                  <Kind kind={row.kind} />
                </td>
                <td className={cell}>
                  <span className="font-mono text-[13px]">{row.payout.clientReference}</span>
                  <span className="block text-[12.5px] text-psp-body">{row.merchantName}</span>
                </td>
                <td className={cell}>
                  <StatusBadge tone={payoutLook.tone}>{payoutLook.label}</StatusBadge>
                </td>
                <td className={cell}>
                  {row.hold ? (
                    <StatusBadge tone={statusLook(HOLD_LOOKS, row.hold.status).tone}>
                      {statusLook(HOLD_LOOKS, row.hold.status).label}
                    </StatusBadge>
                  ) : (
                    <span className="text-psp-danger">No hold</span>
                  )}
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.payout.totalDebit} currency={row.payout.currency} />
                </td>
                <td className={cell}>
                  <Sides row={row} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  return (
    <table className="w-full text-[14px]">
      <thead className={head}>
        <tr>
          <th className={cell}>Funding account</th>
          <th className={cn(cell, "text-right")}>Provider reports</th>
          <th className={cn(cell, "text-right")}>Float in the ledger</th>
          <th className={cn(cell, "text-right")}>Difference</th>
          <th className={cell}>Both sides</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) =>
          row.check !== "float" ? null : (
            <tr key={index} className="border-t border-psp-divider">
              <td className={cell}>
                <span className="font-semibold">{row.fundingAccount.name}</span>
                <span className="block font-mono text-[12.5px] text-psp-body">
                  {row.fundingAccount.identifierMasked}
                </span>
              </td>
              <td className={cn(cell, "text-right")}>
                {row.providerBalance === null ? (
                  <span className="text-psp-danger">Never reported</span>
                ) : (
                  <>
                    <Money amount={row.providerBalance} currency={row.currency} />
                    <span
                      className={cn(
                        "block text-[12.5px]",
                        row.stale ? "text-psp-warning" : "text-psp-body"
                      )}
                    >
                      {row.stale ? "Stale · " : ""}
                      {row.reportedAt ? formatDateTime(row.reportedAt) : ""}
                    </span>
                  </>
                )}
              </td>
              <td className={cn(cell, "text-right")}>
                <Money amount={row.ledgerBalance} currency={row.currency} />
              </td>
              <td className={cn(cell, "text-right font-semibold text-psp-danger")}>
                {row.difference === null ? (
                  "—"
                ) : (
                  <Money amount={row.difference} currency={row.currency} />
                )}
              </td>
              <td className={cell}>
                <Sides row={row} />
              </td>
            </tr>
          )
        )}
      </tbody>
    </table>
  );
}

/**
 * FIN-04: the four reconciliation checks, each with its breaks and links to both sides. Read-only:
 * a break is fixed at its source or by an adjustment, never by changing this report.
 */
export function ReconciliationView({
  initialSummary,
  initialBreaks,
  initialQuery,
}: {
  initialSummary: ReconciliationSummary;
  initialBreaks: BreakPage;
  initialQuery: BreakQuery;
}) {
  const [summary, setSummary] = useState(initialSummary);
  const [breaks, setBreaks] = useState(initialBreaks);
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const latest = useRef(0);

  /**
   * Shows `next` once it has loaded: its breaks, and the summary again only when the period
   * changed. Until then, and if it fails, the screen keeps what it shows, so the period, the
   * selected check and the rows always belong together. The last request wins.
   */
  function show(next: BreakQuery) {
    const samePeriod = next.fromDay === query.fromDay && next.toDay === query.toDay;
    const request = ++latest.current;
    startLoading(async () => {
      const period: ReconciliationQuery = { fromDay: next.fromDay, toDay: next.toDay };
      const [summaryResult, breaksResult] = await Promise.all([
        samePeriod ? undefined : loadReconciliationAction(period).catch(() => undefined),
        loadBreaksAction(next).catch(() => undefined),
      ]);
      if (request !== latest.current) return;
      const nextSummary = samePeriod ? summary : summaryResult?.success && summaryResult.data;
      const nextBreaks = breaksResult?.success && breaksResult.data;
      if (!nextSummary || !nextBreaks) {
        const failed = [breaksResult, summaryResult].find((result) => result && !result.success);
        setError(failed?.message || "Could not run the checks. Try again.");
        return;
      }
      setSummary(nextSummary);
      setBreaks(nextBreaks);
      setQuery(next);
      setError("");
    });
  }

  const current = summary.checks.find((row) => row.check === query.check);
  return (
    <div className="flex flex-col gap-5" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-psp-body">
          Checked {formatDateTime(summary.checkedAt)}. Collections and payouts cover the period;
          suspense and float are compared as they stand now.
        </p>
        <DateRangePicker
          compact
          value={{ from: query.fromDay, to: query.toDay }}
          hint="days in East Africa Time"
          busy={loading}
          onChange={(range) =>
            range.from &&
            range.to &&
            show({ ...query, fromDay: range.from, toDay: range.to, page: 1 })
          }
        />
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger">
          {error}
        </p>
      )}

      <div
        className={cn(
          "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4",
          loading && "opacity-60"
        )}
      >
        {summary.checks.map((row) => {
          const clean = row.breaks === 0;
          return (
            <button
              key={row.check}
              type="button"
              onClick={() => show({ ...query, check: row.check, page: 1 })}
              aria-pressed={query.check === row.check}
              className={cn(
                "card-shade flex flex-col gap-1 rounded-2xl border px-5 py-4 text-left transition-shadow hover:shadow-md",
                clean
                  ? "border-psp-success-line bg-psp-success-soft"
                  : "border-psp-danger-line bg-psp-danger-soft",
                query.check === row.check && "ring-2 ring-primary"
              )}
            >
              <span className="flex items-center gap-2 text-[13px] font-semibold text-psp-ink">
                {clean ? (
                  <CircleCheck size={16} aria-hidden="true" className="text-psp-success" />
                ) : (
                  <TriangleAlert size={16} aria-hidden="true" className="text-psp-danger" />
                )}
                {CHECK_NAMES[row.check].name}
              </span>
              <strong className="font-heading text-[24px] leading-tight text-psp-ink">
                {clean ? "Clean" : `${row.breaks} ${row.breaks === 1 ? "break" : "breaks"}`}
              </strong>
              <span className="text-[12.5px] text-psp-body">
                {row.compared} compared
                {row.posting > 0 && ` · ${row.posting} still posting`}
              </span>
            </button>
          );
        })}
      </div>

      <section
        aria-label={CHECK_NAMES[query.check].name}
        className={cn(
          "card-shade overflow-hidden rounded-2xl border border-psp-line bg-white",
          loading && "opacity-60"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-psp-line bg-psp-header px-5 py-3.5">
          <div>
            <h2 className="font-heading text-[16px] font-bold text-psp-ink">
              {CHECK_NAMES[query.check].name}
            </h2>
            <p className="text-[12.5px] text-psp-muted">{CHECK_NAMES[query.check].compares}</p>
          </div>
          {Object.keys(breaks.totals).length > 0 && (
            <p className="text-[12.5px] text-psp-body">
              {Object.entries(breaks.totals)
                .map(([kind, count]) => `${count} ${(BREAK_LABELS[kind] ?? kind).toLowerCase()}`)
                .join(" · ")}
            </p>
          )}
        </div>
        {breaks.items.length ? (
          <div className="overflow-x-auto">
            <BreakTable check={query.check} rows={breaks.items} />
          </div>
        ) : (
          <p className="px-5 py-6 text-sm text-psp-muted">
            {current?.breaks === 0
              ? "Nothing to reconcile: both sides agree."
              : "No breaks on this page."}
          </p>
        )}
        <div className="border-t border-psp-divider px-5">
          <Pagination
            layout="centered"
            page={breaks.page}
            pageSize={breaks.pageSize as PageSize}
            totalItems={breaks.totalItems}
            onPageChange={(page) => show({ ...query, page })}
            onPageSizeChange={(pageSize) => show({ ...query, pageSize, page: 1 })}
            hint="Fix a break at its source, or with an adjustment"
          />
        </div>
      </section>
    </div>
  );
}
