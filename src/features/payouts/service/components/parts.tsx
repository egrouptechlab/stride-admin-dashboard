"use client";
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

const merchantName = (row: PayoutRow) =>
  row.merchantTradingName ?? (row.merchantId ? `Merchant ${row.merchantId}` : null);
const destination = (row: PayoutRow) =>
  row.destinationType ? (DESTINATION_LABELS[row.destinationType] ?? row.destinationType) : null;
const payoutType = (row: PayoutRow) =>
  row.payoutType ? (PAYOUT_TYPE_LABELS[row.payoutType] ?? row.payoutType) : null;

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

const plain = (value: string | null | undefined, mono = false) =>
  value ? (
    <span className={cn("truncate text-psp-ink", mono && "font-mono text-note")}>{value}</span>
  ) : (
    none
  );

/** A time column: Nairobi wall-clock time, sortable, a dash when the service didn't send it. */
const timeColumn = (
  id: string,
  header: string,
  time: (row: PayoutRow) => string | null,
  optional = false
): DataColumn<PayoutRow> => ({
  id,
  header,
  optional,
  cell: (row) =>
    time(row) ? (
      <span className="whitespace-nowrap text-note text-psp-body">{showPayoutTime(time(row))}</span>
    ) : (
      none
    ),
  sortValue: (row) => dateSortValue(readPayoutTime(time(row))),
});

/**
 * The payout tables' columns, one value to a cell. The ones people look for show by default; the
 * rest wait in the toolbar's Columns menu. A mobile recipient's number is shown whole; any other
 * account arrives masked.
 */
export const payoutColumns: DataColumn<PayoutRow>[] = [
  {
    id: "payout",
    header: "Payout ID",
    pinned: true,
    cell: (row) => <Identifier value={row.payoutId} keep={4} />,
    sortValue: (row) => row.payoutId,
  },
  {
    id: "reference",
    header: "Merchant transaction ID",
    cell: (row) => plain(row.merchantTransactionId, true),
    sortValue: (row) => textSortValue(row.merchantTransactionId),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) =>
      merchantName(row) ? (
        <span className="truncate font-semibold text-psp-ink">{merchantName(row)}</span>
      ) : (
        none
      ),
    sortValue: (row) => textSortValue(merchantName(row)),
  },
  {
    id: "merchantCode",
    header: "Merchant code",
    optional: true,
    cell: (row) => plain(row.merchantCode, true),
    sortValue: (row) => textSortValue(row.merchantCode),
  },
  {
    id: "recipientName",
    header: "Recipient",
    cell: (row) => plain(row.recipientName),
    sortValue: (row) => textSortValue(row.recipientName),
  },
  {
    id: "recipient",
    header: "Recipient number",
    cell: (row) => plain(row.recipient, true),
    sortValue: (row) => textSortValue(row.recipient),
  },
  {
    id: "destination",
    header: "Paid to",
    cell: (row) => plain(destination(row)),
    sortValue: (row) => textSortValue(destination(row)),
  },
  {
    id: "billRef",
    header: "Account reference",
    optional: true,
    cell: (row) => plain(row.merchantBillRef, true),
    sortValue: (row) => textSortValue(row.merchantBillRef),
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
    id: "customerCharges",
    header: "Customer charges",
    optional: true,
    className: "text-right tabular-nums",
    cell: (row) => (
      <MoneyCell amount={row.customerCharges} currency={row.currency} strong={false} />
    ),
    sortValue: (row) => (row.customerCharges === null ? null : Number(row.customerCharges)),
  },
  {
    id: "merchantCharges",
    header: "Merchant charges",
    optional: true,
    className: "text-right tabular-nums",
    cell: (row) => (
      <MoneyCell amount={row.merchantCharges} currency={row.currency} strong={false} />
    ),
    sortValue: (row) => (row.merchantCharges === null ? null : Number(row.merchantCharges)),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <PayoutStatus status={row.status} />,
    sortValue: (row) => row.status,
  },
  {
    id: "result",
    header: "Provider result",
    optional: true,
    cell: (row) =>
      row.resultDescription ? (
        <span className="line-clamp-2 max-w-64 text-note text-psp-body">
          {row.resultDescription}
        </span>
      ) : (
        none
      ),
    sortValue: (row) => textSortValue(row.resultDescription),
  },
  {
    id: "source",
    header: "Source account",
    optional: true,
    cell: (row) => plain(row.payoutAccountIdentifier, true),
    sortValue: (row) => textSortValue(row.payoutAccountIdentifier),
  },
  {
    id: "sourceName",
    header: "Source account name",
    optional: true,
    cell: (row) => plain(row.payoutAccountName),
    sortValue: (row) => textSortValue(row.payoutAccountName),
  },
  {
    id: "provider",
    header: "Provider",
    optional: true,
    cell: (row) => plain(row.providerName ?? row.providerCode),
    sortValue: (row) => textSortValue(row.providerName ?? row.providerCode),
  },
  {
    id: "providerRequest",
    header: "Provider request ID",
    optional: true,
    cell: (row) => plain(row.providerRequestId, true),
    sortValue: (row) => textSortValue(row.providerRequestId),
  },
  {
    id: "providerTransaction",
    header: "Provider transaction ID",
    optional: true,
    cell: (row) => plain(row.providerTransactionId, true),
    sortValue: (row) => textSortValue(row.providerTransactionId),
  },
  timeColumn("created", "Created", (row) => row.createdAt),
  timeColumn("submitted", "Submitted", (row) => row.submittedAt),
  timeColumn("completed", "Completed", (row) => row.completedAt),
  timeColumn("updated", "Last updated", (row) => row.updatedAt),
];

/** Shown by default on Payouts made; the rest stay in its Columns menu. */
const MADE_DEFAULTS = new Set([
  "customerCharges",
  "merchantCharges",
  "source",
  "provider",
  "providerTransaction",
]);

/**
 * Payouts made: the same columns, without Status (every row is paid), with the money and the
 * provider's receipt on screen by default.
 */
export const madeColumns: DataColumn<PayoutRow>[] = payoutColumns
  .filter((column) => column.id !== "status" && column.id !== "result")
  .map((column) => (MADE_DEFAULTS.has(column.id) ? { ...column, optional: false } : column));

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
 * is left out or guessed. Account numbers already masked.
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
