"use client";
import { fieldLabel } from "@/lib/field-label";
import type { DataColumn } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatAmount } from "@/features/collections/service/model";
import {
  DESTINATION_LABELS,
  PAYOUT_STATUS_LOOKS,
  PAYOUT_TYPE_LABELS,
  showPayoutTime,
  type PayoutRow,
  type ServiceFields,
} from "../model";

export function PayoutStatus({ status }: { status: string }) {
  const look = statusLook(PAYOUT_STATUS_LOOKS, status);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

const none = <span className="text-psp-muted">—</span>;
const plain = (value: string | null | undefined) =>
  value ? <span className="whitespace-nowrap text-psp-ink">{value}</span> : none;
const mono = (value: string | null | undefined) =>
  value ? (
    <span className="whitespace-nowrap font-mono text-note font-semibold text-psp-ink">
      {value}
    </span>
  ) : (
    none
  );

const when = (value: string | null) =>
  value ? (
    <span className="whitespace-nowrap text-note text-psp-body">{showPayoutTime(value)}</span>
  ) : (
    none
  );

const merchantName = (row: PayoutRow) =>
  row.merchantTradingName ?? (row.merchantId ? `Merchant ${row.merchantId}` : null);
const destination = (row: PayoutRow) =>
  row.destinationType ? (DESTINATION_LABELS[row.destinationType] ?? row.destinationType) : null;
const payoutType = (row: PayoutRow) =>
  row.payoutType ? (PAYOUT_TYPE_LABELS[row.payoutType] ?? row.payoutType) : null;
const amountColumn = (
  id: string,
  header: string,
  value: (row: PayoutRow) => string | null,
  optional = false
): DataColumn<PayoutRow> => ({
  id,
  header,
  optional,
  className: "figures text-right tabular-nums",
  cell: (row) => formatAmount(value(row)),
  sortValue: (row) => {
    const amount = value(row);
    return amount === null ? null : Number(amount);
  },
});

/**
 * The payout tables' columns, one value per cell: the merchant's reference and the payout's id,
 * the merchant and service, the recipient (masked), the source account and provider, the amount
 * and currency, and how it went.
 */
export const payoutColumns: DataColumn<PayoutRow>[] = [
  {
    id: "payout",
    header: "Merchant transaction ID",
    pinned: true,
    cell: (row) => mono(row.merchantTransactionId),
    sortValue: (row) => textSortValue(row.merchantTransactionId),
  },
  {
    id: "payoutId",
    optional: true,
    header: "Payout ID",
    cell: (row) => mono(row.payoutId),
    sortValue: (row) => textSortValue(row.payoutId),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) => plain(merchantName(row)),
    sortValue: (row) => textSortValue(merchantName(row)),
  },
  {
    id: "merchantCode",
    optional: true,
    header: "Merchant code",
    cell: (row) => mono(row.merchantCode),
    sortValue: (row) => textSortValue(row.merchantCode),
  },
  {
    id: "service",
    optional: true,
    header: "Service code",
    cell: (row) => mono(row.serviceCode),
    sortValue: (row) => textSortValue(row.serviceCode),
  },
  {
    id: "type",
    header: "Type",
    cell: (row) => plain(payoutType(row)),
    sortValue: (row) => textSortValue(payoutType(row)),
  },
  {
    id: "recipientName",
    optional: true,
    header: "Recipient name",
    cell: (row) => plain(row.recipientName),
    sortValue: (row) => textSortValue(row.recipientName),
  },
  {
    id: "recipient",
    header: "Recipient number",
    cell: (row) => mono(row.recipient),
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
    optional: true,
    header: "Bill reference",
    cell: (row) => mono(row.merchantBillRef),
    sortValue: (row) => textSortValue(row.merchantBillRef),
  },
  amountColumn("amount", "Amount", (row) => row.amount),
  amountColumn("customerCharges", "Customer charges", (row) => row.customerCharges, true),
  amountColumn("merchantCharges", "Merchant charges", (row) => row.merchantCharges, true),
  {
    id: "currency",
    header: "Currency",
    cell: (row) => row.currency ?? "—",
    sortValue: (row) => textSortValue(row.currency),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <PayoutStatus status={row.status} />,
    sortValue: (row) => row.status,
  },
  {
    id: "result",
    optional: true,
    header: "Provider result",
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
    cell: (row) => mono(row.payoutAccountIdentifier),
    sortValue: (row) => textSortValue(row.payoutAccountIdentifier),
  },
  {
    id: "sourceName",
    optional: true,
    header: "Source account name",
    cell: (row) => plain(row.payoutAccountName),
    sortValue: (row) => textSortValue(row.payoutAccountName),
  },
  {
    id: "provider",
    optional: true,
    header: "Provider",
    cell: (row) => plain(row.providerName),
    sortValue: (row) => textSortValue(row.providerName),
  },
  {
    id: "submitted",
    header: "Submitted",
    cell: (row) => when(row.submittedAt),
    sortValue: (row) => dateSortValue(row.submittedAt),
  },
  {
    id: "completed",
    optional: true,
    header: "Completed",
    cell: (row) => when(row.completedAt),
    sortValue: (row) => dateSortValue(row.completedAt),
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
