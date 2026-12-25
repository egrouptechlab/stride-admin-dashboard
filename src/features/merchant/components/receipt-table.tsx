import Link from "next/link";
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

/** The caller's own received payments, newest first: shared by the Overview's recent-five and the full list. */
export function ReceiptsTable({ receipts }: { receipts: MerchantReceiptRow[] }) {
  if (receipts.length === 0)
    return <p className="text-body text-psp-muted">No payments received yet.</p>;
  return (
    <table className="w-full text-left text-note">
      <thead>
        <tr className="border-b border-psp-line text-psp-muted">
          <th className="py-2 pr-4 font-medium">Received</th>
          <th className="py-2 pr-4 font-medium">Reference</th>
          <th className="py-2 pr-4 font-medium">Amount</th>
          <th className="py-2 font-medium">Status</th>
        </tr>
      </thead>
      <tbody>
        {receipts.map((receipt) => {
          const look = statusLook(STATUS_LOOKS.receipts, receipt.status);
          return (
            <tr key={receipt.publicId} className="border-b border-psp-line last:border-0">
              <td className="py-2 pr-4 text-psp-ink">{time(receipt.receivedAt)}</td>
              <td className="py-2 pr-4">
                <Link
                  href={`/merchant/collections/${receipt.publicId}`}
                  className="text-psp-ink underline-offset-2 hover:underline"
                >
                  {receipt.merchantBillRef ?? receipt.referenceCode ?? receipt.publicId}
                </Link>
              </td>
              <td className="py-2 pr-4 font-mono text-psp-ink">
                {amount(receipt.amount, receipt.currencyCode)}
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
