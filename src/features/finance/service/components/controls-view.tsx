import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { TABLE } from "@/components/ui/table-styles";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  findingsHref,
  isZeroAmount,
  label,
  type LedgerControls,
} from "../model";
import { AccountLink, Plain, Amount, EntryLink, showTime } from "./cells";

const { head, cell } = TABLE;

/** How many checks fail: each unbalanced currency, entry and mismatched account. */
export function controlBreaks(data: LedgerControls): number {
  return (
    data.trialBalance.filter((row) => !isZeroAmount(row.difference)).length +
    data.unbalancedEntries.length +
    data.balanceMismatches.length
  );
}

/**
 * The ledger's own checks, always fresh: per currency the debit-side accounts equal the
 * credit-side ones, every entry's lines balance, and every stored balance equals its newest
 * line's running balance. Read-only: a break is fixed at its source.
 */
export function ControlsView({ data }: { data: LedgerControls }) {
  const breaks = controlBreaks(data);
  return (
    <div className="flex flex-col gap-5">
      <div
        role="status"
        className={cn(
          "flex items-center gap-4 rounded-xl border px-5 py-4",
          data.healthy
            ? "border-psp-success-line bg-psp-success-soft"
            : "border-psp-danger-line bg-psp-danger-soft"
        )}
      >
        {data.healthy ? (
          <CircleCheck aria-hidden="true" className="size-7 shrink-0 text-psp-success" />
        ) : (
          <TriangleAlert aria-hidden="true" className="size-7 shrink-0 text-psp-danger" />
        )}
        <div className="flex flex-col gap-0.5">
          <strong className="font-heading text-title text-psp-ink">
            {data.healthy ? "Books balanced" : `Ledger break: ${breaks}`}
          </strong>
          <span className="text-note text-psp-body">
            Checked {showTime(data.checkedAt)}.{" "}
            {data.healthy
              ? "Every currency balances, every entry balances, and every account matches its lines."
              : "Each break below needs fixing where it started; this page never changes the ledger."}{" "}
            Provider balances are compared in{" "}
            <Link href={findingsHref()} className="font-semibold text-primary hover:underline">
              Reconciliation
            </Link>
            .
          </span>
        </div>
      </div>

      <Panel
        level={2}
        flush
        title="Trial balance"
        note="Accounts that grow by debit against those that grow by credit, per currency"
      >
        {data.trialBalance.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead className={head}>
                <tr>
                  <th className={cell}>Currency</th>
                  <th className={cn(cell, "text-right")}>Debit side</th>
                  <th className={cn(cell, "text-right")}>Credit side</th>
                  <th className={cn(cell, "text-right")}>Difference</th>
                  <th className={cell}>Check</th>
                </tr>
              </thead>
              <tbody>
                {data.trialBalance.map((row) => {
                  const balanced = isZeroAmount(row.difference);
                  return (
                    <tr key={row.currency} className="border-t border-psp-divider">
                      <td className={cn(cell, "font-mono font-semibold")}>{row.currency}</td>
                      <td className={cn(cell, "text-right")}>
                        <Amount amount={row.debitSide} currency={row.currency} />
                      </td>
                      <td className={cn(cell, "text-right")}>
                        <Amount amount={row.creditSide} currency={row.currency} />
                      </td>
                      <td
                        className={cn(
                          cell,
                          "text-right font-semibold",
                          balanced ? "text-psp-success" : "text-psp-danger"
                        )}
                      >
                        <Amount amount={row.difference} currency={row.currency} />
                      </td>
                      <td className={cell}>
                        <CheckMark ok={balanced} okText="Balanced" badText="Out" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-4 text-body text-psp-muted">No accounts hold money yet.</p>
        )}
      </Panel>

      <Panel level={2} flush title="Entries that don't balance" note="Debits and credits differ">
        {data.unbalancedEntries.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead className={head}>
                <tr>
                  <th className={cell}>Entry</th>
                  <th className={cell}>Type</th>
                  <th className={cn(cell, "text-right")}>Debits</th>
                  <th className={cn(cell, "text-right")}>Credits</th>
                  <th className={cell}>Posted</th>
                </tr>
              </thead>
              <tbody>
                {data.unbalancedEntries.map((row) => (
                  <tr key={row.journalEntryId} className="border-t border-psp-divider">
                    <td className={cell}>
                      <EntryLink id={row.journalEntryId} />
                    </td>
                    <td className={cell}>{label(ENTRY_TYPE_LABELS, row.entryType)}</td>
                    <td className={cn(cell, "text-right")}>
                      <Amount amount={row.totalDebit} currency={row.currency} />
                    </td>
                    <td className={cn(cell, "text-right")}>
                      <Amount amount={row.totalCredit} currency={row.currency} />
                    </td>
                    <td className={cn(cell, "whitespace-nowrap")}>{showTime(row.postedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AllClear>Every entry balances.</AllClear>
        )}
      </Panel>

      <Panel
        level={2}
        flush
        title="Accounts that don't match their lines"
        note="Stored balance against the newest line's running balance"
      >
        {data.balanceMismatches.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead className={head}>
                <tr>
                  <th className={cell}>Account</th>
                  <th className={cell}>Account type</th>
                  <th className={cn(cell, "text-right")}>Stored</th>
                  <th className={cn(cell, "text-right")}>Newest line</th>
                  <th className={cn(cell, "text-right")}>Difference</th>
                </tr>
              </thead>
              <tbody>
                {data.balanceMismatches.map((row) => (
                  <tr key={row.accountId} className="border-t border-psp-divider">
                    <td className={cell}>
                      <AccountLink accountId={row.accountId} accountName={row.accountName} />
                    </td>
                    <td className={cell}>
                      <Plain value={label(ACCOUNT_TYPE_LABELS, row.accountType)} />
                    </td>
                    <td className={cn(cell, "text-right")}>
                      <Amount amount={row.storedBalance} currency={row.currency} />
                    </td>
                    <td className={cn(cell, "text-right")}>
                      <Amount amount={row.newestLineBalance} currency={row.currency} />
                    </td>
                    <td className={cn(cell, "text-right font-semibold text-psp-danger")}>
                      <Amount amount={row.difference} currency={row.currency} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AllClear>Every account matches its lines.</AllClear>
        )}
      </Panel>
    </div>
  );
}

function CheckMark({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-note font-semibold",
        ok ? "text-psp-success" : "text-psp-danger"
      )}
    >
      {ok ? (
        <CircleCheck size={14} aria-hidden="true" />
      ) : (
        <TriangleAlert size={14} aria-hidden="true" />
      )}
      {ok ? okText : badText}
    </span>
  );
}

function AllClear({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 px-5 py-4 text-body text-psp-success">
      <CircleCheck size={16} aria-hidden="true" />
      {children}
    </p>
  );
}
