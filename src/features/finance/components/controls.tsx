import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Money } from "@/components/ui/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  entryHref,
  statementHref,
  type LedgerControls,
} from "../model";

const label = (labels: Record<string, string>, code: string) => labels[code] ?? code;
const head = "border-b border-psp-divider text-left text-[12.5px] text-psp-muted";
const cell = "px-3 py-2.5";

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-psp-line bg-psp-header px-5 py-3.5">
        <h2 className="font-heading text-[16px] font-bold text-psp-ink">{title}</h2>
        <span className="text-[12.5px] text-psp-muted">{note}</span>
      </div>
      <div className="overflow-x-auto px-2 py-2">{children}</div>
    </section>
  );
}

/**
 * FIN-03: the ledger's integrity checks. Healthy means every currency's trial balance agrees and
 * no entry or account is out of line. Read-only: corrections go through adjustments (FIN-06).
 */
export function LedgerControlsView({ data }: { data: LedgerControls }) {
  const breaks =
    data.trialBalance.filter((row) => row.difference !== "0").length +
    data.unbalancedEntries.length +
    data.balanceMismatches.length;
  return (
    <div className="flex flex-col gap-5">
      <div
        role="status"
        className={cn(
          "flex items-center gap-3 rounded-2xl border px-5 py-4",
          data.healthy
            ? "border-psp-success-line bg-psp-success-soft"
            : "border-psp-danger-line bg-psp-danger-soft"
        )}
      >
        {data.healthy ? (
          <CircleCheck aria-hidden="true" className="size-6 text-psp-success" />
        ) : (
          <TriangleAlert aria-hidden="true" className="size-6 text-psp-danger" />
        )}
        <div className="flex flex-col">
          <strong className="font-heading text-[17px] text-psp-ink">
            {data.healthy ? "Books balanced" : `Ledger break: ${breaks}`}
          </strong>
          <span className="text-[13px] text-psp-body">
            Checked {formatDateTime(data.checkedAt)}.{" "}
            {data.healthy
              ? "Every currency's debits equal its credits, every entry balances, and every account matches its lines."
              : "Fix each break at its source or with an adjustment; this page never changes the ledger."}{" "}
            To compare the ledger with collections, payouts and float, open{" "}
            <Link
              href="/finance/reconciliation"
              className="font-semibold text-primary hover:underline"
            >
              Reconciliation
            </Link>
            .
          </span>
        </div>
      </div>

      <Section
        title="Trial balance"
        note="Debit-normal against credit-normal balances, per currency"
      >
        <table className="w-full text-[14px]">
          <thead className={head}>
            <tr>
              <th className={cell}>Currency</th>
              <th className={cn(cell, "text-right")}>Debit-normal</th>
              <th className={cn(cell, "text-right")}>Credit-normal</th>
              <th className={cn(cell, "text-right")}>Difference</th>
            </tr>
          </thead>
          <tbody>
            {data.trialBalance.map((row) => (
              <tr key={row.currency} className="border-t border-psp-divider">
                <td className={cn(cell, "font-mono")}>{row.currency}</td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.debitNormal} currency={row.currency} />
                </td>
                <td className={cn(cell, "text-right")}>
                  <Money amount={row.creditNormal} currency={row.currency} />
                </td>
                <td
                  className={cn(
                    cell,
                    "text-right font-semibold",
                    row.difference === "0" ? "text-psp-success" : "text-psp-danger"
                  )}
                >
                  <Money amount={row.difference} currency={row.currency} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Entries that don't balance" note="Debits and credits differ">
        {data.unbalancedEntries.length ? (
          <table className="w-full text-[14px]">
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
                <tr key={row.entryId} className="border-t border-psp-divider">
                  <td className={cell}>
                    <Link
                      href={entryHref(row.entryId)}
                      className="font-mono text-primary hover:underline"
                    >
                      LE-{row.entryId}
                    </Link>
                  </td>
                  <td className={cell}>{label(ENTRY_TYPE_LABELS, row.entryType)}</td>
                  <td className={cn(cell, "text-right")}>
                    <Money amount={row.totalDebit} currency={row.currency} />
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Money amount={row.totalCredit} currency={row.currency} />
                  </td>
                  <td className={cn(cell, "whitespace-nowrap")}>{formatDateTime(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-3 py-2 text-sm text-psp-muted">Every entry balances.</p>
        )}
      </Section>

      <Section
        title="Accounts that don't match their lines"
        note="Stored balance against the sum of its lines"
      >
        {data.balanceMismatches.length ? (
          <table className="w-full text-[14px]">
            <thead className={head}>
              <tr>
                <th className={cell}>Account</th>
                <th className={cn(cell, "text-right")}>Stored</th>
                <th className={cn(cell, "text-right")}>From lines</th>
                <th className={cn(cell, "text-right")}>Difference</th>
              </tr>
            </thead>
            <tbody>
              {data.balanceMismatches.map((row) => (
                <tr key={row.accountId} className="border-t border-psp-divider">
                  <td className={cell}>
                    <Link
                      href={statementHref(row.accountId)}
                      className="flex flex-col hover:underline"
                    >
                      <span className="font-semibold text-primary">{row.name}</span>
                      <span className="text-[12.5px] text-psp-body">
                        {label(ACCOUNT_TYPE_LABELS, row.accountType)}
                      </span>
                    </Link>
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Money amount={row.storedBalance} currency={row.currency} />
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Money amount={row.linesBalance} currency={row.currency} />
                  </td>
                  <td className={cn(cell, "text-right font-semibold text-psp-danger")}>
                    <Money amount={row.difference} currency={row.currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-3 py-2 text-sm text-psp-muted">Every account matches its lines.</p>
        )}
      </Section>
    </div>
  );
}
