"use client";
import Link from "next/link";
import type { DataColumn } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { readServiceTime, STATUS_LOOKS } from "@/features/collections/service/model";
import { StatusBadge } from "@/components/ui/status-badge";
import { titleCase } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { MerchantReceiptRow } from "../model";

const amount = (value: string | null, currency: string) =>
  value === null ? "—" : formatMoney(value, currency);

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : "—";
};

const none = <span className="text-psp-faint">—</span>;

/** The receipt tables' columns, shared by the Overview's recent-five and the full list. */
export const receiptColumns: DataColumn<MerchantReceiptRow>[] = [
  {
    id: "receivedAt",
    header: "Received",
    pinned: true,
    cell: (receipt) => (
      <span className="whitespace-nowrap text-psp-ink">{time(receipt.receivedAt)}</span>
    ),
    sortValue: (receipt) => dateSortValue(receipt.receivedAt),
  },
  {
    id: "reference",
    header: "Reference",
    cell: (receipt) => {
      const reference = receipt.merchantBillRef ?? receipt.referenceCode ?? receipt.publicId;
      return (
        <Link
          href={`/merchant/collections/${receipt.publicId}`}
          title={reference}
          className="block max-w-[220px] truncate text-psp-ink underline-offset-2 hover:underline"
        >
          {reference}
        </Link>
      );
    },
    sortValue: (receipt) => receipt.merchantBillRef ?? receipt.referenceCode ?? receipt.publicId,
  },
  {
    id: "providerTransactionId",
    header: "Provider transaction ID",
    cell: (receipt) => receipt.providerTransactionId ?? none,
    sortValue: (receipt) => receipt.providerTransactionId,
  },
  {
    id: "payer",
    header: "Payer",
    cell: (receipt) => receipt.payerName ?? none,
    sortValue: (receipt) => receipt.payerName,
  },
  {
    id: "payerMsisdn",
    header: "Payer phone",
    cell: (receipt) =>
      receipt.payerMsisdnMasked ? (
        <span className="figures text-psp-ink">{receipt.payerMsisdnMasked}</span>
      ) : (
        none
      ),
    sortValue: (receipt) => receipt.payerMsisdnMasked,
  },
  {
    id: "amount",
    header: "Amount",
    cell: (receipt) => (
      <span className="figures whitespace-nowrap font-semibold text-psp-ink">
        {amount(receipt.amount, receipt.currencyCode)}
      </span>
    ),
    sortValue: (receipt) => textSortValue(amount(receipt.amount, receipt.currencyCode)),
  },
  {
    id: "status",
    header: "Status",
    cell: (receipt) => {
      const look = statusLook(STATUS_LOOKS.receipts, receipt.status);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
    sortValue: (receipt) => statusLook(STATUS_LOOKS.receipts, receipt.status).label,
  },
  {
    id: "statusDetail",
    header: "Status detail",
    cell: (receipt) => receipt.statusDescription ?? none,
    sortValue: (receipt) => receipt.statusDescription,
  },
  {
    id: "provider",
    header: "Provider",
    optional: true,
    cell: (receipt) => receipt.providerName ?? none,
    sortValue: (receipt) => receipt.providerName,
  },
  {
    id: "paybill",
    header: "Paybill",
    optional: true,
    cell: (receipt) => receipt.collectionAccountName ?? receipt.shortcode ?? none,
    sortValue: (receipt) => receipt.collectionAccountName ?? receipt.shortcode,
  },
  {
    id: "netAmount",
    header: "Net amount",
    optional: true,
    cell: (receipt) => (
      <span className="figures whitespace-nowrap text-psp-ink">
        {amount(receipt.netAmount, receipt.currencyCode)}
      </span>
    ),
    sortValue: (receipt) => textSortValue(amount(receipt.netAmount, receipt.currencyCode)),
  },
  {
    id: "totalCharges",
    header: "Total charges",
    optional: true,
    cell: (receipt) => (
      <span className="figures whitespace-nowrap text-psp-ink">
        {amount(receipt.totalCharges, receipt.currencyCode)}
      </span>
    ),
    sortValue: (receipt) => textSortValue(amount(receipt.totalCharges, receipt.currencyCode)),
  },
  {
    id: "allocationMethod",
    header: "Allocation method",
    optional: true,
    cell: (receipt) => (receipt.allocationMethod ? titleCase(receipt.allocationMethod) : none),
    sortValue: (receipt) => receipt.allocationMethod,
  },
  {
    id: "allocatedAt",
    header: "Allocated",
    optional: true,
    cell: (receipt) => (
      <span className="whitespace-nowrap text-psp-ink">{time(receipt.allocatedAt)}</span>
    ),
    sortValue: (receipt) => dateSortValue(receipt.allocatedAt),
  },
  {
    id: "createdAt",
    header: "Recorded",
    optional: true,
    cell: (receipt) => <span className="whitespace-nowrap text-psp-ink">{time(receipt.createdAt)}</span>,
    sortValue: (receipt) => dateSortValue(receipt.createdAt),
  },
];

/** The default columns, every optional one left out: the Overview tab's recent-five preview. */
const defaultReceiptColumns = receiptColumns.filter((column) => !column.optional);

/** The caller's own received payments, newest first, read-only: the Overview tab's recent-five preview. */
export function ReceiptsTable({ receipts }: { receipts: MerchantReceiptRow[] }) {
  return (
    <DataTable
      columns={defaultReceiptColumns}
      rows={receipts}
      getRowId={(receipt) => receipt.publicId}
      label="Recent collections"
      look="modern"
      framed={false}
      empty={{ title: "No payments received yet" }}
    />
  );
}
