"use client";
import Link from "next/link";
import type { DataColumn } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { readServiceTime } from "@/features/collections/service/model";
import { PAYOUT_STATUS_LOOKS } from "@/features/payouts/service/model";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { MerchantPayoutRow } from "../model";

const amount = (value: string | null, currency: string) =>
  value === null ? "—" : formatMoney(value, currency);

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : "—";
};

const none = <span className="text-psp-faint">—</span>;

/** The payout tables' columns, shared by the Overview's recent-five and the full list. */
export const payoutColumns: DataColumn<MerchantPayoutRow>[] = [
  {
    id: "submittedAt",
    header: "Submitted",
    pinned: true,
    cell: (payout) => <span className="whitespace-nowrap text-psp-ink">{time(payout.submittedAt)}</span>,
    sortValue: (payout) => dateSortValue(payout.submittedAt),
  },
  {
    id: "destination",
    header: "Destination",
    cell: (payout) => payout.destinationAccount ?? none,
    sortValue: (payout) => payout.destinationAccount,
  },
  {
    id: "amount",
    header: "Amount",
    cell: (payout) => (
      <span className="figures whitespace-nowrap font-semibold text-psp-ink">
        {amount(payout.amount, payout.currency)}
      </span>
    ),
    sortValue: (payout) => textSortValue(amount(payout.amount, payout.currency)),
  },
  {
    id: "reference",
    header: "Reference",
    cell: (payout) => (
      <Link
        href={`/merchant/payouts/${payout.payoutId}`}
        className="text-psp-ink underline-offset-2 hover:underline"
      >
        {payout.merchantTransactionId ?? payout.payoutId}
      </Link>
    ),
    sortValue: (payout) => payout.merchantTransactionId ?? payout.payoutId,
  },
  {
    id: "status",
    header: "Status",
    cell: (payout) => {
      const look = statusLook(PAYOUT_STATUS_LOOKS, payout.status);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
    sortValue: (payout) => statusLook(PAYOUT_STATUS_LOOKS, payout.status).label,
  },
];

/** The caller's own payouts, newest first, read-only: the Overview tab's recent-five preview. */
export function PayoutsTable({ payouts }: { payouts: MerchantPayoutRow[] }) {
  return (
    <DataTable
      columns={payoutColumns}
      rows={payouts}
      getRowId={(payout) => payout.payoutId}
      label="Recent payouts"
      look="modern"
      framed={false}
      empty={{ title: "No payouts yet" }}
    />
  );
}
