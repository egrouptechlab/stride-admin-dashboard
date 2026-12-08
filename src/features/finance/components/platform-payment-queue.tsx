"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StateMessage } from "@/components/ui/state-message";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { TABLE } from "@/components/ui/table-styles";
import { formatAmount } from "@/features/collections/service/model";
import { showTime } from "@/features/collections/service/components/parts";
import { formatMoney } from "@/lib/money";
import {
  approvePlatformPaymentAction,
  rejectPlatformPaymentAction,
} from "../platform-payment-actions";
import {
  PLATFORM_PAYMENT_STATUSES,
  PLATFORM_STATUS_LABELS,
  destinationLines,
  maskDestination,
  platformDecision,
  type PlatformFloat,
  type PlatformPayment,
} from "../platform-payments";

const cell = TABLE.cell;

const TONES: Record<string, StatusTone> = {
  PENDING_APPROVAL: "warning",
  REJECTED: "neutral",
  REQUESTED: "info",
  HELD: "info",
  REFUSED: "danger",
  FAILED: "danger",
  SUCCEEDED: "success",
};

/**
 * Platform payments in one status: those waiting for approval by default, any other as history.
 * Destinations are masked in the list; approving restates the whole payment with its full
 * destination first, and rejecting needs a reason. The proposer sees why they can't approve their
 * own payment, and Finance refuses it too.
 */
export function PlatformPaymentQueue({
  initial,
  status,
  floats,
  selfId,
  can,
}: {
  initial: PlatformPayment[];
  /** The status the list shows. */
  status: string;
  /** Payout floats by account, to name the source of each payment. */
  floats: PlatformFloat[];
  /** The signed-in user's id, to compare with `proposedBy`. */
  selfId: number;
  can: { approve: boolean; reject: boolean };
}) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<{
    payment: PlatformPayment;
    kind: "approve" | "reject";
  } | null>(null);
  const payment = deciding?.payment;
  const pending = status === "PENDING_APPROVAL";
  const floatName = (id: number) =>
    floats.find((float) => float.payoutAccountId === id)?.name ?? `Payout float #${id}`;
  const done = (message: string) => {
    toast.success(message);
    setDeciding(null);
    router.refresh();
  };

  return (
    <>
      <SegmentedFilter
        label="Status"
        value={status}
        onChange={(next) =>
          router.push(
            next === "PENDING_APPROVAL"
              ? "/finance/platform-payments"
              : `/finance/platform-payments?status=${next}`
          )
        }
        options={PLATFORM_PAYMENT_STATUSES.map((value) => ({
          value,
          label: PLATFORM_STATUS_LABELS[value],
        }))}
      />
      {initial.length === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage
            title={
              pending
                ? "No platform payments are waiting for approval."
                : `No platform payments are ${PLATFORM_STATUS_LABELS[status]?.toLowerCase() ?? status.toLowerCase()}.`
            }
          />
        </section>
      ) : (
        <section
          aria-label={`Platform payments: ${PLATFORM_STATUS_LABELS[status] ?? status}`}
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <div className="overflow-x-auto">
            <table className={TABLE.table}>
              <thead className={TABLE.head}>
                <tr>
                  <th className={cell}>Proposed</th>
                  <th className={cell}>Payee</th>
                  <th className={cell}>Destination</th>
                  <th className={cell}>From</th>
                  <th className={`${cell} text-right`}>Amount</th>
                  <th className={cell}>Narration</th>
                  <th className={cell}>Proposed by</th>
                  <th className={cell}>Status</th>
                  <th className={cell}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {initial.map((row) => {
                  const decision = pending
                    ? platformDecision(row, selfId, can)
                    : { approve: false, reject: false, note: null };
                  return (
                    <tr key={row.paymentId} className={TABLE.row}>
                      <td className={`${cell} whitespace-nowrap`}>
                        {/* Finance writes createdAt as zoneless UTC; shown in EAT. */}
                        {showTime(row.createdAt)}
                      </td>
                      <td className={cell}>
                        {row.payeeName}
                        {row.invoiceReference && (
                          <div className="text-note text-psp-muted">{row.invoiceReference}</div>
                        )}
                      </td>
                      <td className={`${cell} font-mono whitespace-nowrap`}>
                        {maskDestination(row)}
                      </td>
                      <td className={cell}>{floatName(row.payoutAccountId)}</td>
                      <td className={`${cell} figures text-right whitespace-nowrap`}>
                        {row.currency} {formatAmount(row.amount)}
                      </td>
                      <td className={`${cell} max-w-xs break-words`}>
                        {row.narration}
                        {row.rejectionReason && (
                          <div className="text-note text-psp-muted">
                            Rejected: {row.rejectionReason}
                          </div>
                        )}
                        {row.failureCode && (
                          <div className="text-note text-psp-muted">{row.failureCode}</div>
                        )}
                      </td>
                      <td className={cell}>
                        {row.proposedBy === selfId
                          ? "You"
                          : row.proposedBy === null
                            ? "—"
                            : `#${row.proposedBy}`}
                      </td>
                      <td className={cell}>
                        <StatusBadge tone={TONES[row.status] ?? "neutral"}>
                          {PLATFORM_STATUS_LABELS[row.status] ?? row.status}
                        </StatusBadge>
                      </td>
                      <td className={cell}>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {decision.note && (
                            <span className="text-note text-psp-muted">{decision.note}</span>
                          )}
                          {decision.reject && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDeciding({ payment: row, kind: "reject" })}
                            >
                              <X aria-hidden />
                              Reject
                            </Button>
                          )}
                          {decision.approve && (
                            <Button
                              size="sm"
                              onClick={() => setDeciding({ payment: row, kind: "approve" })}
                            >
                              <Check aria-hidden />
                              Approve
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* The dialogs stay mounted when the list empties: a refusal (409) on the last row refreshes
          it while the dialog still shows what Finance or Payout said. */}
      <ConfirmActionDialog
        open={deciding?.kind === "approve"}
        onClose={() => setDeciding(null)}
        question="Approve this platform payment?"
        effect={
          payment && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-left">
              <dt className="font-semibold">Payee</dt>
              <dd>{payment.payeeName}</dd>
              {destinationLines(payment).map(([label, text]) => (
                <div key={label} className="contents">
                  <dt className="font-semibold">{label}</dt>
                  <dd className="font-mono">{text}</dd>
                </div>
              ))}
              <dt className="font-semibold">From</dt>
              <dd>{floatName(payment.payoutAccountId)}</dd>
              <dt className="font-semibold">Amount</dt>
              <dd>{formatMoney(payment.amount, payment.currency)}, plus the provider&apos;s fee</dd>
              <dt className="font-semibold">Narration</dt>
              <dd>{payment.narration}</dd>
            </dl>
          )
        }
        confirmLabel="Approve payment"
        tone="danger"
        onConfirm={() => approvePlatformPaymentAction({ paymentId: payment!.paymentId })}
        onDone={done}
        onStale={() => router.refresh()}
      />
      <ConfirmActionDialog
        open={deciding?.kind === "reject"}
        onClose={() => setDeciding(null)}
        question="Reject this platform payment?"
        effect="Nothing is taken from the float. The payment can't be edited; propose it again if it is still due."
        confirmLabel="Reject payment"
        tone="danger"
        reason={{
          label: "Reason",
          placeholder: "e.g. The account number was wrong",
          maxLength: 200,
        }}
        onConfirm={({ reason }) =>
          rejectPlatformPaymentAction({ paymentId: payment!.paymentId, reason: reason ?? "" })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
    </>
  );
}
