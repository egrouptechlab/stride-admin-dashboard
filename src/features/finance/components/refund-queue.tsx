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
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StateMessage } from "@/components/ui/state-message";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { formatAmount, formatCount } from "@/features/collections/service/model";
import { showTime } from "@/features/collections/service/components/parts";
import { approveRefundAction, rejectRefundAction } from "../refund-actions";
import { refundDecision, REFUND_STATUS_LABELS, REFUND_STATUSES, type OpsRefund } from "../refunds";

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
 * Refunds in one status: those waiting for approval by default, any other as history. Approving
 * takes the amount and the provider's fee from the organisation's balance, so it asks first;
 * rejecting needs a reason. The proposer sees why they can't approve their own refund, and Finance
 * refuses it too.
 */
export function RefundQueue({
  initial,
  status,
  selfId,
  can,
}: {
  initial: OpsRefund[];
  /** The status the list shows. */
  status: string;
  /** The signed-in user's id, to compare with `proposedBy`. */
  selfId: number;
  can: { approve: boolean; reject: boolean };
}) {
  const router = useRouter();
  const pending = status === "PENDING_APPROVAL";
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
        <span className="flex flex-col items-start gap-1">
          <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>
          <StatusBadge tone={TONES[row.status] ?? "neutral"}>
            {REFUND_STATUS_LABELS[row.status] ?? row.status}
          </StatusBadge>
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
      cell: (row) => (
        <span className="flex max-w-xs flex-col break-words">
          <span>{row.reason}</span>
          {row.rejectionReason && (
            <span className="text-note text-psp-muted">Rejected: {row.rejectionReason}</span>
          )}
        </span>
      ),
    },
    {
      id: "result",
      header: "Provider result",
      cell: (row) =>
        row.failureCode ? <span className="text-note text-psp-body">{row.failureCode}</span> : "—",
    },
    {
      id: "actions",
      header: "Actions",
      className: "text-right",
      cell: (row) => {
        const decision = pending
          ? refundDecision(row, selfId, can)
          : { approve: false, reject: false, note: null };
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
              note: "Selected status · up to 200",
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
      <div className="mb-5 flex items-center gap-2">
        <SearchableSelect
          compact
          required
          label="Filter refunds by status"
          emptyLabel="Search statuses"
          value={status}
          options={REFUND_STATUSES.map((value) => ({
            value,
            label: REFUND_STATUS_LABELS[value],
          }))}
          onChange={(value) => {
            const next = REFUND_STATUSES.find((candidate) => candidate === value);
            if (!next) return;
            router.push(
              next === "PENDING_APPROVAL" ? "/finance/refunds" : `/finance/refunds?status=${next}`
            );
          }}
          className="w-56 min-w-0 max-w-56 flex-1"
          inputClassName={toolbarSelectClass}
        />
      </div>
      {initial.length === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage
            title={
              pending
                ? "No refunds are waiting for approval."
                : `No refunds are ${REFUND_STATUS_LABELS[status]?.toLowerCase() ?? status.toLowerCase()}.`
            }
          />
        </section>
      ) : (
        <section
          aria-label={`Refunds: ${REFUND_STATUS_LABELS[status] ?? status}`}
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <DataTable
            columns={columns}
            rows={initial}
            getRowId={(row) => row.refundId}
            label={`Refunds: ${REFUND_STATUS_LABELS[status] ?? status}`}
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
