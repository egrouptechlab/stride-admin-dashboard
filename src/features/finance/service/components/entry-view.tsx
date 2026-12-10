import { Fragment } from "react";
import { Panel } from "@/components/ui/panel";
import { RecordHeadline } from "@/components/ui/record-headline";
import { FieldGrid } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { TABLE } from "@/components/ui/table-styles";
import { formatMoney } from "@/lib/money";
import { formatEatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPE_LABELS,
  createdByText,
  ENTRY_TYPE_LABELS,
  isZeroAmount,
  label,
  PAID_BY_LABELS,
  type EntryDetail,
} from "../model";
import { REVERSIBLE_ENTRY_TYPES } from "../../adjustments";
import { ReverseEntryButton } from "../../components/reverse-entry-button";
import { AccountLink, Plain, Amount, EntryLink, showTime } from "./cells";

const { head, cell } = TABLE;

/**
 * One journal entry in full: what it moved on each account, the charges each line carries, and
 * where it came from. Read-only; a correction is a new entry, never an edit.
 */
export function EntryView({ data, canAdjust = false }: { data: EntryDetail; canAdjust?: boolean }) {
  const { entry } = data;
  // Finance reverses only entries whose journal is their whole record, and each once.
  const reversible =
    canAdjust &&
    REVERSIBLE_ENTRY_TYPES.has(entry.entryType) &&
    data.reversedByEntryId === null &&
    entry.reversesEntryId === null;
  const currency = entry.currency;
  const dash = (amount: string) =>
    isZeroAmount(amount) ? (
      <span className="text-psp-faint">—</span>
    ) : (
      <Amount amount={amount} currency={currency} />
    );
  return (
    <div className="flex flex-col gap-5">
      <RecordHeadline
        kind={label(ENTRY_TYPE_LABELS, entry.entryType)}
        reference={`JE-${entry.journalEntryId}`}
        amount={formatMoney(entry.totalAmount, currency).replace(`${currency} `, "")}
        currency={currency}
        status={
          data.reversedByEntryId !== null ? (
            <StatusBadge tone="warning">Reversed</StatusBadge>
          ) : entry.reversesEntryId !== null ? (
            <StatusBadge tone="info">Reversal</StatusBadge>
          ) : (
            <StatusBadge tone="success">Posted</StatusBadge>
          )
        }
        facts={[
          { label: "Posted", value: showTime(entry.postedAt) },
          {
            label: "Business date",
            value: data.businessDate ? formatEatDate(data.businessDate) : "—",
          },
          { label: "Source", value: entry.sourceSystem ?? "—" },
          { label: "Source reference", value: entry.sourceReference ?? "—", mono: true },
          { label: "Posted by", value: createdByText(entry.createdBy) },
          {
            label: "Period",
            value: data.periodId === null ? "—" : `#${data.periodId}`,
            mono: true,
          },
          { label: "Description", value: entry.description ?? "—" },
        ]}
      />

      {(entry.reversesEntryId !== null || data.reversedByEntryId !== null) && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-psp-line surface-card px-5 py-3 text-body">
          {entry.reversesEntryId !== null && (
            <span>
              Reverses <EntryLink id={entry.reversesEntryId} />
            </span>
          )}
          {data.reversedByEntryId !== null && (
            <span>
              Reversed by <EntryLink id={data.reversedByEntryId} />
            </span>
          )}
        </div>
      )}

      <Panel level={2} flush title="Lines" note="What the entry moved on each account">
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={head}>
              <tr>
                <th className={cell}>Account</th>
                <th className={cell}>Account type</th>
                <th className={cn(cell, "text-right")}>Debit</th>
                <th className={cn(cell, "text-right")}>Credit</th>
                <th className={cn(cell, "text-right")}>Balance after</th>
                <th className={cn(cell, "text-right")}>Seq.</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((line) => (
                <Fragment key={line.journalLineId}>
                  <tr className="border-t border-psp-divider align-top">
                    <td className={cell}>
                      <AccountLink
                        accountId={line.account.accountId}
                        accountName={line.account.accountName}
                      />
                      {line.account.ownerName && (
                        <span className="block text-note text-psp-muted">
                          {line.account.ownerName}
                        </span>
                      )}
                    </td>
                    <td className={cell}>
                      <Plain value={label(ACCOUNT_TYPE_LABELS, line.account.accountType)} />
                    </td>
                    <td className={cn(cell, "text-right")}>{dash(line.debit)}</td>
                    <td className={cn(cell, "text-right")}>{dash(line.credit)}</td>
                    <td className={cn(cell, "text-right")}>
                      <Amount amount={line.balanceAfter} currency={currency} strong />
                    </td>
                    <td className={cn(cell, "text-right")}>
                      <span
                        className="font-mono text-note text-psp-muted"
                        title="The account's version after this line; matches a provider balance snapshot's ledger sequence"
                      >
                        #{line.accountSequence}
                      </span>
                    </td>
                  </tr>
                  {line.chargeAllocations.length > 0 && (
                    <tr className="bg-psp-header/40">
                      <td colSpan={6} className={cn(cell, "pt-0")}>
                        <ul className="flex flex-col gap-1 border-l-2 border-psp-line pl-3 text-note">
                          {line.chargeAllocations.map((charge, index) => (
                            <li key={index} className="flex flex-wrap items-baseline gap-x-3">
                              <span className="font-semibold text-psp-ink">
                                {charge.chargeTypeName ?? "Charge type"}{" "}
                                <span className="font-mono font-normal text-psp-muted">
                                  #{charge.chargeTypeId}
                                </span>
                              </span>
                              {charge.ledgerAccountCode && (
                                <span className="text-psp-muted">
                                  {label(ACCOUNT_TYPE_LABELS, charge.ledgerAccountCode)}
                                </span>
                              )}
                              {charge.paidBy && (
                                <span className="text-psp-body">
                                  Paid by {label(PAID_BY_LABELS, charge.paidBy).toLowerCase()}
                                </span>
                              )}
                              {charge.payeeRef && (
                                <span className="text-psp-body">To {charge.payeeRef}</span>
                              )}
                              <Amount amount={charge.amount} currency={currency} />
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel level={2} title="Where it came from">
        {data.inboxEvent ? (
          <FieldGrid
            fields={[
              ["Sent by", data.inboxEvent.sourceSystem ?? "—"],
              ["Event", data.inboxEvent.eventType ?? "—"],
              [
                "Transport event ID",
                <span key="id" className="font-mono text-note">
                  {data.inboxEvent.transportEventId ?? "—"}
                </span>,
              ],
              [
                "Posting key",
                <span key="key" className="font-mono text-note">
                  {entry.postingKey ?? "—"}
                </span>,
              ],
            ]}
          />
        ) : (
          <p className="text-body text-psp-body">
            Posted by operations, not from a service event.
            {entry.postingKey && (
              <>
                {" "}
                Posting key <span className="font-mono text-note">{entry.postingKey}</span>.
              </>
            )}
          </p>
        )}
      </Panel>
      {reversible && (
        <div className="flex justify-end">
          <ReverseEntryButton
            entryId={entry.journalEntryId}
            amount={formatMoney(entry.totalAmount, currency)}
          />
        </div>
      )}
    </div>
  );
}
