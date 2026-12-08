"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { StateMessage } from "@/components/ui/state-message";
import { TABLE } from "@/components/ui/table-styles";
import { formatAmount } from "@/features/collections/service/model";
import { showTime } from "@/features/collections/service/components/parts";
import { approveRefundAction, rejectRefundAction } from "../refund-actions";
import { refundDecision, type OpsRefund } from "../refunds";

const cell = TABLE.cell;

/**
 * Refunds waiting for approval. Approving takes the amount and the provider's fee from the
 * organisation's balance, so it asks first; rejecting needs a reason. The proposer sees why they
 * can't approve their own refund, and Finance refuses it too.
 */
export function RefundQueue({
  initial,
  selfId,
  can,
}: {
  initial: OpsRefund[];
  /** The signed-in user's id, to compare with `proposedBy`. */
  selfId: number;
  can: { approve: boolean; reject: boolean };
}) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<{
    refund: OpsRefund;
    kind: "approve" | "reject";
  } | null>(null);
  const refund = deciding?.refund;
  const done = (message: string) => {
    toast.success(message);
    setDeciding(null);
    router.refresh();
  };

  // The dialogs stay mounted when the queue empties: a refusal (409) on the last row refreshes the
  // queue while the dialog still shows what Finance or Payout said.
  return (
    <>
      {initial.length === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage title="No refunds are waiting for approval." />
        </section>
      ) : (
        <section
          aria-label="Refunds waiting for approval"
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <div className="overflow-x-auto">
            <table className={TABLE.table}>
              <thead className={TABLE.head}>
                <tr>
                  <th className={cell}>Proposed</th>
                  <th className={cell}>Payment</th>
                  <th className={cell}>Organisation</th>
                  <th className={`${cell} text-right`}>Amount</th>
                  <th className={cell}>Reason</th>
                  <th className={cell}>Proposed by</th>
                  <th className={cell}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {initial.map((row) => {
                  const decision = refundDecision(row, selfId, can);
                  return (
                    <tr key={row.refundId} className={TABLE.row}>
                      <td className={`${cell} whitespace-nowrap`}>
                        {/* Finance writes createdAt as zoneless UTC; shown in EAT. */}
                        {showTime(row.createdAt)}
                      </td>
                      <td className={cell}>
                        <Link
                          href={`/collections/payments/${row.receiptId}`}
                          className="font-mono text-note font-semibold text-primary hover:underline"
                        >
                          {row.receiptId}
                        </Link>
                      </td>
                      <td className={cell}>#{row.organisationId}</td>
                      <td className={`${cell} figures text-right whitespace-nowrap`}>
                        {formatAmount(row.amount)}
                      </td>
                      <td className={`${cell} max-w-xs break-words`}>{row.reason}</td>
                      <td className={cell}>
                        {row.proposedBy === selfId
                          ? "You"
                          : row.proposedBy === null
                            ? "—"
                            : `#${row.proposedBy}`}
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
                              onClick={() => setDeciding({ refund: row, kind: "reject" })}
                            >
                              <X aria-hidden />
                              Reject
                            </Button>
                          )}
                          {decision.approve && (
                            <Button
                              size="sm"
                              onClick={() => setDeciding({ refund: row, kind: "approve" })}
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

      <ConfirmActionDialog
        open={deciding?.kind === "approve"}
        onClose={() => setDeciding(null)}
        question="Approve this refund?"
        effect={
          refund &&
          `Takes ${formatAmount(refund.amount)} plus the provider's fee from organisation #${refund.organisationId}'s balance and sends it to the payer.`
        }
        confirmLabel="Approve refund"
        tone="danger"
        onConfirm={() => approveRefundAction({ refundId: refund!.refundId })}
        onDone={done}
        onStale={() => router.refresh()}
      />
      <ConfirmActionDialog
        open={deciding?.kind === "reject"}
        onClose={() => setDeciding(null)}
        question="Reject this refund?"
        effect="Nothing is taken from the organisation."
        confirmLabel="Reject refund"
        tone="danger"
        reason={{
          label: "Reason",
          placeholder: "e.g. The payer was already refunded in cash",
          maxLength: 200,
        }}
        onConfirm={({ reason }) =>
          rejectRefundAction({ refundId: refund!.refundId, reason: reason ?? "" })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
    </>
  );
}
