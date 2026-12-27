import { RecordHeadline } from "@/components/ui/record-headline";
import { StatusBadge } from "@/components/ui/status-badge";
import { STATUS_LOOKS, readServiceTime } from "@/features/collections/service/model";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { statusLook } from "@/lib/status";
import type { MerchantReceiptRow } from "../model";

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : "—";
};

/** One of the caller's own received payments, by public ID: every field, read-only. */
export function MerchantReceiptDetail({ receipt }: { receipt: MerchantReceiptRow }) {
  const look = statusLook(STATUS_LOOKS.receipts, receipt.status);
  const net =
    receipt.netAmount === null ? "—" : formatMoney(receipt.netAmount, receipt.currencyCode);
  return (
    <RecordHeadline
      kind="Payment received"
      reference={receipt.merchantBillRef ?? receipt.referenceCode ?? receipt.publicId}
      amount={receipt.amount === null ? "—" : formatMoney(receipt.amount, receipt.currencyCode)}
      currency={receipt.currencyCode}
      status={<StatusBadge tone={look.tone}>{look.label}</StatusBadge>}
      message={receipt.statusDescription}
      facts={[
        { label: "Public ID", value: receipt.publicId, mono: true },
        { label: "Provider transaction", value: receipt.providerTransactionId, mono: true },
        { label: "Payer", value: receipt.payerName },
        { label: "Payer phone", value: receipt.payerMsisdnMasked, mono: true },
        { label: "Provider", value: receipt.providerName },
        { label: "Collection account", value: receipt.collectionAccountName },
        { label: "Shortcode", value: receipt.shortcode, mono: true },
        { label: "Net amount", value: net },
        {
          label: "Total charges",
          value:
            receipt.totalCharges === null
              ? "—"
              : formatMoney(receipt.totalCharges, receipt.currencyCode),
        },
        { label: "Reference", value: receipt.referenceCode },
        { label: "Merchant bill ref", value: receipt.merchantBillRef },
        { label: "Payment request", value: receipt.paymentRequestPublicId, mono: true },
        { label: "Allocation method", value: receipt.allocationMethod },
        { label: "Received", value: time(receipt.receivedAt) },
        { label: "Recorded", value: time(receipt.createdAt) },
        { label: "Allocated", value: time(receipt.allocatedAt) },
      ]}
    />
  );
}
