"use client";
import type { ReactNode } from "react";
import { fieldLabel } from "@/lib/field-label";
import type { DataColumn } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { Identifier } from "@/components/ui/identifier";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/features/collections/service/model";
import {
  DESTINATION_LABELS,
  PAYOUT_STATUS_LOOKS,
  PAYOUT_TYPE_LABELS,
  readPayoutTime,
  showPayoutTime,
  type PayoutRow,
  type ServiceFields,
} from "../model";

export function PayoutStatus({ status }: { status: string }) {
  const look = statusLook(PAYOUT_STATUS_LOOKS, status);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

const none = <span className="text-psp-faint">—</span>;

/** A cell's two lines, as Collections lays them: the value people look for, then its details. */
function Stack({
  main,
  details,
  mono = false,
}: {
  main: ReactNode;
  details?: (string | null | undefined)[];
  mono?: boolean;
}) {
  const below = (details ?? []).filter(Boolean).join(" · ");
  return (
    <span className="flex min-w-0 flex-col">
      <span className={cn("truncate text-psp-ink", mono && "font-mono text-note")}>{main}</span>
      {below && <span className="truncate font-mono text-caption text-psp-muted">{below}</span>}
    </span>
  );
}

const merchantName = (row: PayoutRow) =>
  row.merchantTradingName ?? (row.merchantId ? `Merchant ${row.merchantId}` : null);
const destination = (row: PayoutRow) =>
  row.destinationType ? (DESTINATION_LABELS[row.destinationType] ?? row.destinationType) : null;
const payoutType = (row: PayoutRow) =>
  row.payoutType ? (PAYOUT_TYPE_LABELS[row.payoutType] ?? row.payoutType) : null;

/** What the provider said, worth a line only when the payout didn't simply go through. */
const resultNote = (row: PayoutRow) =>
  row.status === "SUCCESS" || row.status === "PENDING" || row.status === "SUBMITTED"
    ? null
    : row.resultDescription;

/** An amount with its currency before it, quieter, as the Collections charges show it. */
export function MoneyCell({
  amount,
  currency,
  strong = true,
}: {
  amount: string | null;
  currency: string | null;
  strong?: boolean;
}) {
  if (amount === null) return none;
  return (
    <span className={cn("figures whitespace-nowrap", strong && "font-semibold text-psp-ink")}>
      {currency && <span className="mr-1 text-caption font-normal text-psp-muted">{currency}</span>}
      {formatAmount(amount)}
    </span>
  );
}

/**
 * The payout tables' eight columns, two lines to a cell where a second line helps: the payout and
 * the merchant's reference, the merchant and its codes, the recipient (masked) and how they were
 * paid, the type, the amount, how it went, the source account and provider, and when.
 */
export const payoutColumns: DataColumn<PayoutRow>[] = [
  {
    id: "payout",
    header: "Payout",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <Identifier value={row.payoutId} keep={4} />
        {row.merchantTransactionId && (
          <span className="truncate font-mono text-caption text-psp-muted">
            {row.merchantTransactionId}
          </span>
        )}
      </span>
    ),
    sortValue: (row) => textSortValue(row.merchantTransactionId),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) =>
      merchantName(row) ? (
        <Stack
          main={<span className="font-semibold">{merchantName(row)}</span>}
          details={[row.merchantCode, row.serviceCode]}
        />
      ) : (
        none
      ),
    sortValue: (row) => textSortValue(merchantName(row)),
  },
  {
    id: "recipient",
    header: "Recipient",
    cell: (row) =>
      row.recipient || row.recipientName ? (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-mono text-note text-psp-ink">
            {row.recipient ?? row.recipientName}
          </span>
          <span className="truncate text-caption text-psp-muted">
            {[row.recipient ? row.recipientName : null, destination(row), row.merchantBillRef]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      ) : (
        <span className="text-psp-body">{destination(row) ?? "—"}</span>
      ),
    sortValue: (row) => textSortValue(row.recipient ?? row.recipientName),
  },
  {
    id: "type",
    header: "Type",
    cell: (row) => payoutType(row) ?? none,
    sortValue: (row) => textSortValue(payoutType(row)),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right tabular-nums",
    cell: (row) => <MoneyCell amount={row.amount} currency={row.currency} />,
    sortValue: (row) => (row.amount === null ? null : Number(row.amount)),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <span className="flex min-w-0 flex-col items-start gap-1">
        <PayoutStatus status={row.status} />
        {resultNote(row) && (
          <span className="line-clamp-2 max-w-56 text-caption text-psp-muted">
            {resultNote(row)}
          </span>
        )}
      </span>
    ),
    sortValue: (row) => row.status,
  },
  {
    id: "source",
    header: "Source",
    cell: (row) =>
      row.payoutAccountIdentifier || row.providerName ? (
        <Stack
          main={row.payoutAccountIdentifier ?? "—"}
          mono
          details={[row.providerName ?? row.providerCode, row.payoutAccountName]}
        />
      ) : (
        none
      ),
    sortValue: (row) => textSortValue(row.payoutAccountIdentifier),
  },
  {
    id: "submitted",
    header: "Submitted",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span className="text-psp-body">{showPayoutTime(row.submittedAt)}</span>
        {row.completedAt && (
          <span className="text-caption text-psp-muted">
            Done {showPayoutTime(row.completedAt)}
          </span>
        )}
      </span>
    ),
    sortValue: (row) => dateSortValue(readPayoutTime(row.submittedAt)),
  },
];

const AMOUNT = /amount|fee|charge|limit|threshold/i;

/** One value from a sub-record, shown the way its name suggests. */
function FieldValue({ name, value }: { name: string; value: unknown }) {
  if (value === null || value === undefined || value === "")
    return <span className="text-psp-faint">—</span>;
  if (typeof value === "object")
    return (
      <code className="break-all font-mono text-caption text-psp-body">
        {JSON.stringify(value)}
      </code>
    );
  const text = String(value);
  if (name === "status") return <PayoutStatus status={text} />;
  if (/At$|Time$/.test(name)) return <span title={text}>{showPayoutTime(text)}</span>;
  if (AMOUNT.test(name) && /^-?\d+(\.\d+)?$/.test(text))
    return <span className="figures">{formatAmount(text)}</span>;
  return (
    <span className={/Id$|Code$|Reference|Identifier/.test(name) ? "font-mono text-note" : ""}>
      {text}
    </span>
  );
}

/**
 * A record's fields as the service sent them, labelled in plain words (the service's own name
 * shows on hover): attempts, charges, callbacks and accounts have no fixed shape here, so nothing
 * is left out or guessed. Numbers already masked.
 */
export function FieldList({ fields }: { fields: ServiceFields }) {
  return (
    <dl className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-body">
      {Object.entries(fields).map(([name, value]) => (
        <div key={name} className="contents">
          <dt title={name} className="text-note text-psp-muted">
            {fieldLabel(name)}
          </dt>
          <dd className="min-w-0 break-words text-psp-ink">
            <FieldValue name={name} value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The first time-like field of a sub-record, for its heading. */
export function timeOf(fields: ServiceFields): string | null {
  const key = Object.keys(fields).find((name) => /At$/.test(name) && fields[name]);
  return key ? String(fields[key]) : null;
}
