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

function ChargesTable({
  charges,
  currency,
}: {
  charges: MerchantPayoutCharge[];
  currency: string;
}) {
  if (charges.length === 0)
    return <p className="text-body text-psp-muted">No charges were applied to this payout.</p>;
  return (
    <table className="w-full text-left text-note">
      <thead>
        <tr className="border-b border-psp-line text-psp-muted">
          <th className="py-2 pr-4 font-medium">Charge</th>
          <th className="py-2 pr-4 font-medium">Paid by</th>
          <th className="py-2 pr-4 font-medium">Base amount</th>
          <th className="py-2 font-medium">Amount</th>
        </tr>
      </thead>
      <tbody>
        {charges.map((charge, index) => (
          <tr key={index} className="border-b border-psp-line last:border-0">
            <td className="py-2 pr-4 text-psp-ink">
              {charge.chargeTypeName ?? charge.chargeTypeCode}
            </td>
            <td className="py-2 pr-4 text-psp-ink">{titleCase(charge.paidBy)}</td>
            <td className="py-2 pr-4 font-mono text-psp-ink">
              {charge.baseAmount === null ? "—" : formatMoney(charge.baseAmount, currency)}
            </td>
            <td className="py-2 font-mono text-psp-ink">
              {charge.amount === null ? "—" : formatMoney(charge.amount, currency)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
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
          { label: "Submitted", value: time(payout.submittedAt) },
          { label: "Completed", value: time(payout.completedAt) },
        ]}
      />
      <section className="flex flex-col gap-3">
        <h2 className="text-h4 font-semibold text-psp-ink">Charges</h2>
        {charges.ok ? (
          <ChargesTable charges={charges.data} currency={payout.currency} />
        ) : (
          <ServiceErrorNotice error={charges.error} />
        )}
      </section>
    </div>
  );
}
