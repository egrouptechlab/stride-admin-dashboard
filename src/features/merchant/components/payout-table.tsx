import Link from "next/link";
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

/** The caller's own payouts, newest first: shared by the Overview's recent-five and the full list. */
export function PayoutsTable({ payouts }: { payouts: MerchantPayoutRow[] }) {
  if (payouts.length === 0) return <p className="text-body text-psp-muted">No payouts yet.</p>;
  return (
    <table className="w-full text-left text-note">
      <thead>
        <tr className="border-b border-psp-line text-psp-muted">
          <th className="py-2 pr-4 font-medium">Submitted</th>
          <th className="py-2 pr-4 font-medium">Destination</th>
          <th className="py-2 pr-4 font-medium">Amount</th>
          <th className="py-2 pr-4 font-medium">Reference</th>
          <th className="py-2 font-medium">Status</th>
        </tr>
      </thead>
      <tbody>
        {payouts.map((payout) => {
          const look = statusLook(PAYOUT_STATUS_LOOKS, payout.status);
          return (
            <tr key={payout.payoutId} className="border-b border-psp-line last:border-0">
              <td className="py-2 pr-4 text-psp-ink">{time(payout.submittedAt)}</td>
              <td className="py-2 pr-4 text-psp-ink">{payout.destinationAccount ?? "—"}</td>
              <td className="py-2 pr-4 font-mono text-psp-ink">
                {amount(payout.amount, payout.currency)}
              </td>
              <td className="py-2 pr-4">
                <Link
                  href={`/merchant/payouts/${payout.payoutId}`}
                  className="text-psp-ink underline-offset-2 hover:underline"
                >
                  {payout.merchantTransactionId ?? payout.payoutId}
                </Link>
              </td>
              <td className="py-2">
                <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
