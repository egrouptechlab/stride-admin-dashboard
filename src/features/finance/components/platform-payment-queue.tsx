"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Landmark, Receipt, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StateMessage } from "@/components/ui/state-message";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { showTime } from "@/features/collections/service/components/parts";
import { formatCount } from "@/features/collections/service/model";
import { formatMoney } from "@/lib/money";
import {
  approvePlatformPaymentAction,
  rejectPlatformPaymentAction,
} from "../platform-payment-actions";
import {
  PLATFORM_PAYMENT_STATUSES,
  PLATFORM_STATUS_LABELS,
  destinationLines,
  destinationText,
  platformDecision,
  providerLabel,
  type PlatformFloat,
  type PlatformPayment,
} from "../platform-payments";
import { ProposePlatformPaymentButton } from "./propose-platform-payment-dialog";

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
 * Approving restates the payment's destination and amount before Finance confirms it, and rejecting
 * needs a reason. The proposer sees why they can't approve their own payment, and Finance refuses it too.
 */
export function PlatformPaymentQueue({
  initial,
  status,
  floats,
  selfId,
  can,
  proposalUnavailableReason,
}: {
  initial: PlatformPayment[];
  /** The status the list shows. */
  status: string;
  /** Payout floats by account, to name the source of each payment. */
  floats: PlatformFloat[];
  /** The signed-in user's id, to compare with `proposedBy`. */
  selfId: number;
  can: { approve: boolean; reject: boolean; propose: boolean };
  proposalUnavailableReason?: string;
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
  const columns: DataColumn<PlatformPayment>[] = [
    {
      id: "proposed",
      header: "Proposed",
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>
          <StatusBadge tone={TONES[row.status] ?? "neutral"}>
            {PLATFORM_STATUS_LABELS[row.status] ?? row.status}
          </StatusBadge>
        </span>
      ),
    },
    {
      id: "payee",
      header: "Payee",
      cell: (row) => row.payeeName,
    },
    {
      id: "invoice",
      header: "Invoice",
      cell: (row) =>
        row.invoiceReference ? (
          <span className="font-mono whitespace-nowrap">{row.invoiceReference}</span>
        ) : (
          "—"
        ),
    },
    {
      id: "destination",
      header: "Destination",
      cell: (row) => <span className="font-mono whitespace-nowrap">{destinationText(row)}</span>,
    },
    {
      id: "source",
      header: "From",
      cell: (row) => {
        const float = floats.find((candidate) => candidate.payoutAccountId === row.payoutAccountId);
        return (
          <span className="flex flex-col">
            <span>{floatName(row.payoutAccountId)}</span>
            {float && (
              <span className="text-note text-psp-muted">
                {providerLabel(float.providerCode)} · {float.identifier}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: "amount",
      header: "Amount",
      className: "text-right",
      cell: (row) => (
        <span className="figures whitespace-nowrap font-semibold">
          {formatMoney(row.amount, row.currency)}
        </span>
      ),
    },
    {
      id: "narration",
      header: "Narration",
      cell: (row) => (
        <span className="flex max-w-xs flex-col break-words">
          <span>{row.narration}</span>
          {row.rejectionReason && (
            <span className="text-note text-psp-muted">Rejected: {row.rejectionReason}</span>
          )}
          {row.failureCode && <span className="text-note text-psp-muted">{row.failureCode}</span>}
        </span>
      ),
    },
    {
      id: "proposedBy",
      header: "Proposed by",
      cell: (row) =>
        row.proposedBy === selfId ? "You" : row.proposedBy === null ? "—" : `#${row.proposedBy}`,
    },
    {
      id: "actions",
      header: "Actions",
      className: "text-right",
      cell: (row) => {
        const decision = pending
          ? platformDecision(row, selfId, can)
          : { approve: false, reject: false };
        const actions: RowAction[] = [
          ...(decision.approve
            ? [
                {
                  label: "Approve",
                  icon: Check,
                  onSelect: () => setDeciding({ payment: row, kind: "approve" }),
                },
              ]
            : []),
          ...(decision.reject
            ? [
                {
                  label: "Reject",
                  icon: X,
                  destructive: true,
                  onSelect: () => setDeciding({ payment: row, kind: "reject" }),
                },
              ]
            : []),
        ];
        return <RowActions label={`payment to ${row.payeeName}`} actions={actions} />;
      },
    },
  ];

  return (
    <>
      <div className="mb-5">
        <PeriodStatement
          compact
          label="Platform payment figures"
          figures={[
            {
              id: "loaded",
              icon: Receipt,
              hue: "blue",
              label: "Payments loaded",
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
              id: "sources",
              icon: Landmark,
              hue: "teal",
              label: "Source accounts",
              value: formatCount(new Set(initial.map((row) => row.payoutAccountId)).size),
              note: "In loaded list",
            },
          ]}
        />
      </div>
      <div className="mb-5 flex items-center gap-2">
        <SearchableSelect
          compact
          required
          label="Filter platform payments by status"
          emptyLabel="Search statuses"
          value={status}
          options={PLATFORM_PAYMENT_STATUSES.map((value) => ({
            value,
            label: PLATFORM_STATUS_LABELS[value],
          }))}
          onChange={(value) => {
            const next = PLATFORM_PAYMENT_STATUSES.find((candidate) => candidate === value);
            if (!next) return;
            router.push(
              next === "PENDING_APPROVAL"
                ? "/finance/platform-payments"
                : `/finance/platform-payments?status=${next}`
            );
          }}
          className="w-56 min-w-0 max-w-56 flex-1"
          inputClassName={toolbarSelectClass}
        />
        {can.propose && (
          <div className="ml-auto shrink-0">
            <ProposePlatformPaymentButton
              floats={floats}
              disabledReason={proposalUnavailableReason}
              availabilityMessageId={
                proposalUnavailableReason ? "platform-payment-proposal-availability" : undefined
              }
            />
          </div>
        )}
      </div>
      {initial.length === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage
            title={
              pending
                ? "No payments awaiting approval."
                : `No platform payments are ${PLATFORM_STATUS_LABELS[status]?.toLowerCase() ?? status.toLowerCase()}.`
            }
            body={pending ? "New proposals appear here for approval." : undefined}
          />
        </section>
      ) : (
        <section
          aria-label={`Platform payments: ${PLATFORM_STATUS_LABELS[status] ?? status}`}
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <DataTable
            columns={columns}
            rows={initial}
            getRowId={(row) => row.paymentId}
            label={`Platform payments: ${PLATFORM_STATUS_LABELS[status] ?? status}`}
            framed={false}
            look="modern"
          />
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
