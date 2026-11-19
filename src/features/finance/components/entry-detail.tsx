import Link from "next/link";
import { Money } from "@/components/ui/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { adjustmentHref } from "../adjustments";
import {
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  entryHref,
  sourceHref,
  statementHref,
  type LedgerEntry,
} from "../model";
import { TABLE } from "@/components/ui/table-styles";

const cell = TABLE.cell;

/**
 * FIN-02: one entry with every line, where it came from, and its reversal links both ways. An
 * entry posted from an approved adjustment (FIN-06) names who prepared and who approved it.
 */
export function EntryDetail({
  entry,
  reverseNote,
}: {
  entry: LedgerEntry;
  /** Why Finance can't reverse it here (a payout hold entry), from the BFF. */
  reverseNote?: string | null;
}) {
  const href = sourceHref(entry.source);
  const facts: [string, React.ReactNode][] = [
    ["Type", ENTRY_TYPE_LABELS[entry.entryType] ?? entry.entryType],
    ["Amount", <Money key="amount" amount={entry.totalAmount} currency={entry.currency} />],
    ["Effective date", entry.effectiveDate],
    ["Posted", formatDateTime(entry.createdAt)],
    [
      "Source",
      href ? (
        <Link key="source" href={href} className="font-mono text-primary hover:underline">
          {entry.sourceReference}
        </Link>
      ) : (
        <span key="source" className="font-mono">
          {entry.sourceReference}
        </span>
      ),
    ],
    ["Source system", entry.sourceSystem],
    [
      "Posted by",
      entry.createdBy.kind === "STAFF" ? entry.createdBy.name : `${entry.createdBy.name} (service)`,
    ],
    [
      "Idempotency key",
      <span key="key" className="font-mono text-note break-all">
        {entry.idempotencyKey}
      </span>,
    ],
  ];
  return (
    <div className="flex flex-col gap-5">
      {(entry.reversesEntryId || entry.reversedByEntryId) && (
        <p className="rounded-xl border border-psp-warning-line bg-psp-warning-soft px-4 py-3 text-body text-psp-ink">
          {entry.reversesEntryId ? (
            <>
              This entry reverses{" "}
              <Link
                href={entryHref(entry.reversesEntryId)}
                className="font-mono font-semibold text-primary hover:underline"
              >
                LE-{entry.reversesEntryId}
              </Link>
              .
            </>
          ) : (
            <>
              Reversed by{" "}
              <Link
                href={entryHref(entry.reversedByEntryId!)}
                className="font-mono font-semibold text-primary hover:underline"
              >
                LE-{entry.reversedByEntryId}
              </Link>
              ; it can&apos;t be reversed again.
            </>
          )}
        </p>
      )}
      {entry.adjustment && (
<<<<<<< HEAD
        <p className="rounded-xl border border-psp-line bg-psp-header px-4 py-3 text-body text-psp-ink">
=======
        <p className="rounded-xl border border-psp-line bg-psp-header px-4 py-3 text-sm text-psp-ink">
>>>>>>> feature/04-finance-adjustments
          Posted from{" "}
          <Link
            href={adjustmentHref(entry.adjustment.id)}
            className="font-semibold text-primary hover:underline"
          >
            adjustment ADJ-{entry.adjustment.id}
          </Link>
          : prepared by {entry.adjustment.requestedBy}, approved by {entry.adjustment.decidedBy}.
        </p>
      )}
      {reverseNote && (
<<<<<<< HEAD
        <p className="rounded-xl border border-psp-line bg-psp-header px-4 py-3 text-body text-psp-body">
          Can&apos;t be reversed here. {reverseNote}.
        </p>
      )}
      <section className="rounded-xl border border-psp-line bg-white px-5 py-4">
        <p className="mb-3 text-title text-psp-ink">{entry.description}</p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-body sm:grid-cols-2 xl:grid-cols-4">
=======
        <p className="rounded-xl border border-psp-line bg-psp-header px-4 py-3 text-sm text-psp-body">
          Can&apos;t be reversed here. {reverseNote}.
        </p>
      )}
      <section className="card-shade rounded-2xl border border-psp-line bg-white px-5 py-4">
        <p className="mb-3 text-[15px] text-psp-ink">{entry.description}</p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2 xl:grid-cols-4">
>>>>>>> feature/04-finance-adjustments
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col">
              <dt className="text-note text-psp-muted">{label}</dt>
              <dd className="text-psp-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section
        aria-label="Lines"
        className="overflow-hidden rounded-xl border border-psp-line bg-white"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={TABLE.head}>
              <tr>
                <th className={cell}>Account</th>
                <th className={cn(cell, "text-right")}>Debit</th>
                <th className={cn(cell, "text-right")}>Credit</th>
                <th className={cn(cell, "text-right")}>Balance after</th>
              </tr>
            </thead>
            <tbody>
              {entry.lines.map((line) => (
                <tr key={line.lineId} className="border-t border-psp-divider">
                  <td className={cell}>
                    <Link
                      href={statementHref(line.account.id)}
                      className="flex flex-col hover:underline"
                    >
                      <span className="font-semibold text-primary">{line.account.name}</span>
                      <span className="text-note text-psp-body">
                        {ACCOUNT_TYPE_LABELS[line.account.accountType] ?? line.account.accountType}
                      </span>
                    </Link>
                  </td>
                  <td className={cn(cell, "text-right")}>
                    {line.debit === "0" ? (
                      ""
                    ) : (
                      <Money amount={line.debit} currency={entry.currency} />
                    )}
                  </td>
                  <td className={cn(cell, "text-right")}>
                    {line.credit === "0" ? (
                      ""
                    ) : (
                      <Money amount={line.credit} currency={entry.currency} />
                    )}
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Money amount={line.balanceAfter} currency={entry.currency} problem />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
