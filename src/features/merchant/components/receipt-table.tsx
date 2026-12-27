"use client";
import Link from "next/link";
import type { DataColumn } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { readServiceTime, STATUS_LOOKS } from "@/features/collections/service/model";
import { StatusBadge } from "@/components/ui/status-badge";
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
    cell: (receipt) => (
      <Link
        href={`/merchant/collections/${receipt.publicId}`}
        className="text-psp-ink underline-offset-2 hover:underline"
      >
        {receipt.merchantBillRef ?? receipt.referenceCode ?? receipt.publicId}
      </Link>
    ),
    sortValue: (receipt) => receipt.merchantBillRef ?? receipt.referenceCode ?? receipt.publicId,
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
];

/** The caller's own received payments, newest first, read-only: the Overview tab's recent-five preview. */
export function ReceiptsTable({ receipts }: { receipts: MerchantReceiptRow[] }) {
  return (
    <DataTable
      columns={receiptColumns}
      rows={receipts}
      getRowId={(receipt) => receipt.publicId}
      label="Recent collections"
      look="modern"
      framed={false}
      empty={{ title: "No payments received yet" }}
    />
  );
}
