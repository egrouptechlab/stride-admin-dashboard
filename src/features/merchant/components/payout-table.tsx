"use client";
import Link from "next/link";
import type { DataColumn } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { readServiceTime } from "@/features/collections/service/model";
import { DESTINATION_LABELS, PAYOUT_STATUS_LOOKS } from "@/features/payouts/service/model";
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

const methodLabel = (destinationType: string | null) =>
  destinationType ? (DESTINATION_LABELS[destinationType] ?? destinationType) : null;

/**
 * The provider's own confirmed name on settlement, else what the merchant gave at submission
 * (bank/I&M only) — never invented when a payout has neither (M-Pesa before it settles).
 */
const receiverName = (payout: MerchantPayoutRow) => payout.verifiedName ?? payout.recipientName;

/** Every payout has one; `submittedAt` stays null when it never reached the provider. */
const submittedOrCreated = (payout: MerchantPayoutRow) => payout.submittedAt ?? payout.createdAt;

/** The payout tables' columns, shared by the Overview's recent-five and the full list. */
export const payoutColumns: DataColumn<MerchantPayoutRow>[] = [
  {
    id: "submittedAt",
    header: "Submitted",
    pinned: true,
    cell: (payout) => (
      <span className="whitespace-nowrap text-psp-ink">{time(submittedOrCreated(payout))}</span>
    ),
    sortValue: (payout) => dateSortValue(submittedOrCreated(payout)),
  },
  {
    id: "destination",
    header: "Destination",
    cell: (payout) => payout.destinationAccount ?? none,
    sortValue: (payout) => payout.destinationAccount,
  },
  {
    id: "receiver",
    header: "Receiver",
    cell: (payout) => receiverName(payout) ?? none,
    sortValue: (payout) => receiverName(payout),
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
    cell: (payout) => {
      const reference = payout.merchantTransactionId ?? payout.payoutId;
      return (
        <Link
          href={`/merchant/payouts/${payout.payoutId}`}
          title={reference}
          className="block max-w-[220px] truncate text-psp-ink underline-offset-2 hover:underline"
        >
          {reference}
        </Link>
      );
    },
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
  {
    id: "method",
    header: "Method",
    cell: (payout) => methodLabel(payout.destinationType) ?? none,
    sortValue: (payout) => methodLabel(payout.destinationType),
  },
  {
    id: "statusDetail",
    header: "Status detail",
    cell: (payout) => payout.statusDescription ?? none,
    sortValue: (payout) => payout.statusDescription,
  },
  {
    id: "provider",
    header: "Provider",
    optional: true,
    cell: (payout) => payout.providerName ?? none,
    sortValue: (payout) => payout.providerName,
  },
  {
    id: "paidFrom",
    header: "Paid from",
    optional: true,
    cell: (payout) => payout.payoutAccountName ?? none,
    sortValue: (payout) => payout.payoutAccountName,
  },
  {
    id: "payFromAccount",
    header: "Pay-from account",
    optional: true,
    cell: (payout) => payout.payoutAccountIdentifier ?? none,
    sortValue: (payout) => payout.payoutAccountIdentifier,
  },
  {
    id: "customerCharges",
    header: "Customer charges",
    optional: true,
    cell: (payout) => (
      <span className="figures whitespace-nowrap text-psp-ink">
        {amount(payout.customerCharges, payout.currency)}
      </span>
    ),
    sortValue: (payout) => textSortValue(amount(payout.customerCharges, payout.currency)),
  },
  {
    id: "merchantCharges",
    header: "Merchant charges",
    optional: true,
    cell: (payout) => (
      <span className="figures whitespace-nowrap text-psp-ink">
        {amount(payout.merchantCharges, payout.currency)}
      </span>
    ),
    sortValue: (payout) => textSortValue(amount(payout.merchantCharges, payout.currency)),
  },
  {
    id: "completedAt",
    header: "Completed",
    optional: true,
    cell: (payout) => <span className="whitespace-nowrap text-psp-ink">{time(payout.completedAt)}</span>,
    sortValue: (payout) => dateSortValue(payout.completedAt),
  },
];

/** The default columns, every optional one left out: the Overview tab's recent-five preview. */
const defaultPayoutColumns = payoutColumns.filter((column) => !column.optional);

/** The caller's own payouts, newest first, read-only: the Overview tab's recent-five preview. */
export function PayoutsTable({ payouts }: { payouts: MerchantPayoutRow[] }) {
  return (
    <DataTable
      columns={defaultPayoutColumns}
      rows={payouts}
      getRowId={(payout) => payout.payoutId}
      label="Recent payouts"
      look="modern"
      framed={false}
      empty={{ title: "No payouts yet" }}
    />
  );
}
