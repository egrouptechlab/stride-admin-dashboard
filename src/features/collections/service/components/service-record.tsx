"use client";
import Link from "next/link";
import { ProposeRefundButton } from "@/features/finance/components/propose-refund-dialog";
import { Panel } from "@/components/ui/panel";
import { RecordHeadline, type HeadlineFact } from "@/components/ui/record-headline";
import {
  formatAmount,
  PAYMENT_MODE_LABELS,
  payerNumberFromRequest,
  payerNumberHidden,
  rowMessage,
  type LookupRow,
} from "../model";
import { RecordFields, showTime, statusBadge } from "./parts";
import { RECORD_HREF } from "./service-register";

const when = (value: string | null) => (value ? showTime(value) : "—");

/** The headline's facts, one value each: who and how for a request, the money's path for a receipt. */
function factsOf(item: LookupRow): HeadlineFact[] {
  if (item.source === "requests") {
    const row = item.row;
    return [
      { label: "Merchant", value: row.merchantTradingName ?? "—" },
      { label: "Service", value: row.serviceCode ?? "—", mono: true },
      {
        label: "Payment mode",
        value: row.paymentMode ? (PAYMENT_MODE_LABELS[row.paymentMode] ?? row.paymentMode) : "—",
      },
      { label: "Payer", value: row.payerMsisdn ?? "—", mono: true },
      { label: "Merchant reference", value: row.merchantTransactionReference ?? "—", mono: true },
      { label: "Created", value: when(row.createdAt) },
      { label: "Completed", value: when(row.completedAt) },
    ];
  }
  const row = item.row;
  return [
    { label: "Merchant", value: row.merchantTradingName ?? "—" },
    {
      label: "Payer",
      value:
        [
          row.payerFirstName,
          row.payerMsisdn
            ? `${row.payerMsisdn}${payerNumberFromRequest(row) ? " (from request)" : ""}`
            : payerNumberHidden(row)
              ? "number hidden by provider"
              : null,
        ]
          .filter(Boolean)
          .join(" · ") || "—",
    },
    {
      label: "Payment request",
      value: row.paymentRequestPublicId
        ? [
            row.paymentRequestReferenceCode ?? row.paymentRequestMerchantTransactionReference,
            row.paymentRequestStatus,
          ]
            .filter(Boolean)
            .join(" · ") || "Matched"
        : "None matched",
    },
    { label: "Provider transaction", value: row.providerTransactionId ?? "—", mono: true },
    { label: "Reference", value: row.referenceCode ?? "—", mono: true },
    { label: "Charges", value: row.totalCharges ? formatAmount(row.totalCharges) : "—" },
    { label: "Net amount", value: row.netAmount ? formatAmount(row.netAmount) : "—" },
    { label: "Received", value: when(row.receivedAt) },
    { label: "Created", value: when(row.createdAt) },
    { label: "Allocated", value: when(row.allocatedAt) },
  ];
}

/**
 * One payment request or C2B receipt as collection-service returns it: the headline figures, every
 * field the service sent, and the response itself. Nothing the service doesn't send is shown.
 */
export function ServiceRecord({
  item,
  body,
  canRefund = false,
}: {
  item: LookupRow;
  body: string;
  /** The caller may propose a refund and this payment can be refunded. */
  canRefund?: boolean;
}) {
  const message = rowMessage(item);
  const refundable = canRefund && item.source === "receipts";
  const linked =
    item.source === "receipts" && item.row.paymentRequestPublicId
      ? item.row.paymentRequestPublicId
      : null;
  return (
    <div className="flex flex-col gap-5">
      <RecordHeadline
        kind={item.source === "requests" ? "Payment request" : "Received payment"}
        reference={item.row.publicId}
        amount={formatAmount(item.row.amount)}
        status={statusBadge(item.source, item.row.status)}
        message={message}
        facts={factsOf(item)}
        actions={
          (linked || refundable) && (
            <>
              {refundable && item.source === "receipts" && (
                <ProposeRefundButton
                  receiptId={item.row.publicId}
                  amount={item.row.amount}
                  currency={item.row.currencyCode}
                />
              )}
              {linked && (
                <Link
                  href={RECORD_HREF.requests(linked)}
                  className="inline-flex h-10 items-center rounded-lg border border-psp-field-line bg-white px-3.5 text-note font-semibold text-primary hover:bg-psp-pastel-sky pointer-coarse:h-11"
                >
                  Open its payment request
                </Link>
              )}
            </>
          )
        }
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="All fields">
          <RecordFields item={item} />
        </Panel>
        <Panel title="Response" note="As sent">
          <pre className="max-h-[70vh] overflow-auto rounded-xl border border-psp-line bg-psp-canvas p-4 font-mono text-caption text-psp-ink">
            {body}
          </pre>
        </Panel>
      </div>
    </div>
  );
}
