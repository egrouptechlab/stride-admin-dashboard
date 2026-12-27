"use client";
import type { DataColumn } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { Panel } from "@/components/ui/panel";
import type { ServiceRead } from "@/features/collections/service/api";
import { readServiceTime } from "@/features/collections/service/model";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { PAYOUT_STATUS_LOOKS } from "@/features/payouts/service/model";
import { RecordHeadline } from "@/components/ui/record-headline";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { titleCase } from "@/lib/format";
import { statusLook } from "@/lib/status";
import type { MerchantPayoutCharge, MerchantPayoutRow } from "../model";

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : "—";
};

function chargeColumns(currency: string): DataColumn<MerchantPayoutCharge>[] {
  const amount = (value: string | null) => (value === null ? "—" : formatMoney(value, currency));
  return [
    {
      id: "charge",
      header: "Charge",
      cell: (charge) => charge.chargeTypeName ?? charge.chargeTypeCode,
    },
    { id: "paidBy", header: "Paid by", cell: (charge) => titleCase(charge.paidBy) },
    {
      id: "baseAmount",
      header: "Base amount",
      cell: (charge) => <span className="figures text-psp-ink">{amount(charge.baseAmount)}</span>,
    },
    {
      id: "amount",
      header: "Amount",
      cell: (charge) => (
        <span className="figures font-semibold text-psp-ink">{amount(charge.amount)}</span>
      ),
    },
  ];
}

function ChargesTable({
  charges,
  currency,
}: {
  charges: MerchantPayoutCharge[];
  currency: string;
}) {
  return (
    <DataTable
      columns={chargeColumns(currency)}
      rows={charges}
      getRowId={(charge) => charge.chargeTypeCode}
      label="Charges"
      framed={false}
      empty={{ title: "No charges were applied to this payout" }}
    />
  );
}

/** One of the caller's own payouts, by ID: every field, then the charges applied to it at creation. */
export function MerchantPayoutDetail({
  payout,
  charges,
}: {
  payout: MerchantPayoutRow;
  charges: ServiceRead<MerchantPayoutCharge[]>;
}) {
  const look = statusLook(PAYOUT_STATUS_LOOKS, payout.status);
  return (
    <div className="flex flex-col gap-5">
      <RecordHeadline
        kind="Payout"
        reference={payout.merchantTransactionId ?? payout.payoutId}
        amount={payout.amount === null ? "—" : formatMoney(payout.amount, payout.currency)}
        currency={payout.currency}
        status={<StatusBadge tone={look.tone}>{look.label}</StatusBadge>}
        message={payout.statusDescription}
        facts={[
          { label: "Payout ID", value: payout.payoutId, mono: true },
          { label: "Destination", value: payout.destinationAccount, mono: true },
          { label: "Receiver", value: payout.verifiedName ?? payout.recipientName },
          { label: "Paid from", value: payout.payoutAccountName },
          { label: "Provider", value: payout.providerName },
          {
            label: "Customer charges",
            value:
              payout.customerCharges === null
                ? "—"
                : formatMoney(payout.customerCharges, payout.currency),
          },
          {
            label: "Merchant charges",
            value:
              payout.merchantCharges === null
                ? "—"
                : formatMoney(payout.merchantCharges, payout.currency),
          },
          { label: "Submitted", value: time(payout.submittedAt ?? payout.createdAt) },
          { label: "Completed", value: time(payout.completedAt) },
        ]}
      />
      <Panel
        title="Charges"
        level={2}
        flush
        error={!charges.ok ? "Could not be loaded" : undefined}
      >
        {charges.ok ? (
          <ChargesTable charges={charges.data} currency={payout.currency} />
        ) : (
          <div className="p-5">
            <ServiceErrorNotice error={charges.error} />
          </div>
        )}
      </Panel>
    </div>
  );
}
