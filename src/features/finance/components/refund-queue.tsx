"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Check, Receipt, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { StateMessage } from "@/components/ui/state-message";
import { formatAmount, formatCount } from "@/features/collections/service/model";
import { showTime } from "@/features/collections/service/components/parts";
import { approveRefundAction, rejectRefundAction } from "../refund-actions";
import { refundDecision, type OpsRefund } from "../refunds";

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
  const columns: DataColumn<OpsRefund>[] = [
    {
      id: "proposed",
      header: "Proposed",
      cell: (row) => (
        <span className="flex flex-col whitespace-nowrap">
          <span>{showTime(row.createdAt)}</span>
          <span className="text-note text-psp-muted">
            by{" "}
            {row.proposedBy === selfId
              ? "you"
              : row.proposedBy === null
                ? "—"
                : `#${row.proposedBy}`}
          </span>
        </span>
      ),
    },
    {
      id: "payment",
      header: "Payment",
      cell: (row) => (
        <Link
          href={`/collections/payments/${row.receiptId}`}
          className="font-mono text-note font-semibold text-primary hover:underline"
        >
          {row.receiptId}
        </Link>
      ),
    },
    {
      id: "organisation",
      header: "Organisation",
      cell: (row) => `#${row.organisationId}`,
    },
    {
      id: "amount",
      header: "Amount",
      className: "text-right",
      cell: (row) => (
        <span className="figures whitespace-nowrap font-semibold">{formatAmount(row.amount)}</span>
      ),
    },
    {
      id: "reason",
      header: "Reason",
      cell: (row) => <span className="max-w-xs break-words">{row.reason}</span>,
    },
    {
      id: "actions",
      header: "Actions",
      className: "text-right",
      cell: (row) => {
        const decision = refundDecision(row, selfId, can);
        return (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {decision.note && <span className="text-note text-psp-muted">{decision.note}</span>}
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
              <Button size="sm" onClick={() => setDeciding({ refund: row, kind: "approve" })}>
                <Check aria-hidden />
                Approve
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  // The dialogs stay mounted when the queue empties: a refusal (409) on the last row refreshes the
  // queue while the dialog still shows what Finance or Payout said.
  return (
    <>
      <div className="mb-5">
        <PeriodStatement
          compact
          label="Refund figures"
          figures={[
            {
              id: "loaded",
              icon: Receipt,
              hue: "blue",
              label: "Refunds loaded",
              value: formatCount(initial.length),
              note: "Awaiting approval · up to 200",
            },
            {
              id: "mine",
              icon: UserRound,
              hue: "violet",
              label: "Proposed by you",
              value: formatCount(initial.filter((row) => row.proposedBy === selfId).length),
              note: "In loaded list",
            },
            {
              id: "organisations",
              icon: Building2,
              hue: "teal",
              label: "Organisations",
              value: formatCount(new Set(initial.map((row) => row.organisationId)).size),
              note: "In loaded list",
            },
          ]}
        />
      </div>
      {initial.length === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage title="No refunds are waiting for approval." />
        </section>
      ) : (
        <section
          aria-label="Refunds waiting for approval"
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <DataTable
            columns={columns}
            rows={initial}
            getRowId={(row) => row.refundId}
            label="Refunds waiting for approval"
            framed={false}
            look="modern"
          />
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
