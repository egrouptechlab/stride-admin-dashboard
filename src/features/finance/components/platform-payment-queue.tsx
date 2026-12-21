"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Landmark, Receipt, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StateMessage } from "@/components/ui/state-message";
import { StatusBadge } from "@/components/ui/status-badge";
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
  PLATFORM_STATUS_TONES,
  destinationLines,
  destinationText,
  platformDecision,
  providerLabel,
  type PlatformFloat,
  type PlatformPayment,
} from "../platform-payments";
import { approveWalletPaymentAction, rejectWalletPaymentAction } from "../wallets/actions";
import { walletTabHref } from "../wallets/model";
import {
  ProposePlatformPaymentButton,
  type PaymentWallet,
} from "./propose-platform-payment-dialog";

/** Where a server-paged list stands: the page shown and how many payments match in all. */
export type QueuePaging = { page: number; pageSize: PageSize; totalItems: number };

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
  wallet,
  paging,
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
  /** Shows one wallet's payments: decisions and proposals go through the wallet's routes. */
  wallet?: PaymentWallet;
  /** A wallet's payments come a page at a time; platform payments load as one list. */
  paging?: QueuePaging;
}) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<{
    payment: PlatformPayment;
    kind: "approve" | "reject";
  } | null>(null);
  const payment = deciding?.payment;
  const pending = status === "PENDING_APPROVAL";
  const noun = wallet ? "wallet payment" : "platform payment";
  const listPath = (next: string) =>
    wallet
      ? walletTabHref(wallet.walletId, "payments", {
          status: next === "PENDING_APPROVAL" ? undefined : next,
          pageSize: paging?.pageSize,
        })
      : next === "PENDING_APPROVAL"
        ? "/finance/platform-payments"
        : `/finance/platform-payments?status=${next}`;
  // A size change also asks for page 1: carry the new size into that navigation.
  const nextSize = useRef<PageSize | null>(null);
  const toPage = (page: number) => {
    const pageSize = nextSize.current ?? paging?.pageSize;
    nextSize.current = null;
    if (wallet)
      router.push(
        walletTabHref(wallet.walletId, "payments", {
          status: pending ? undefined : status,
          page,
          pageSize,
        })
      );
  };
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
          <StatusBadge tone={PLATFORM_STATUS_TONES[row.status] ?? "neutral"}>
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
          label={wallet ? "Wallet payment figures" : "Platform payment figures"}
          figures={[
            {
              id: "loaded",
              icon: Receipt,
              hue: "blue",
              label: paging ? "Payments" : "Payments loaded",
              value: formatCount(paging ? paging.totalItems : initial.length),
              note: paging ? "In the selected status" : "Selected status · up to 200",
            },
            {
              id: "mine",
              icon: UserRound,
              hue: "violet",
              label: "Proposed by you",
              value: formatCount(initial.filter((row) => row.proposedBy === selfId).length),
              note: paging ? "On this page" : "In loaded list",
            },
            {
              id: "sources",
              icon: Landmark,
              hue: "teal",
              label: "Source accounts",
              value: formatCount(new Set(initial.map((row) => row.payoutAccountId)).size),
              note: paging ? "On this page" : "In loaded list",
            },
          ]}
        />
      </div>
      <div className="mb-5 flex items-center gap-2">
        <SearchableSelect
          compact
          required
          label={`Filter ${noun}s by status`}
          emptyLabel="Search statuses"
          value={status}
          options={PLATFORM_PAYMENT_STATUSES.map((value) => ({
            value,
            label: PLATFORM_STATUS_LABELS[value],
          }))}
          onChange={(value) => {
            const next = PLATFORM_PAYMENT_STATUSES.find((candidate) => candidate === value);
            if (!next) return;
            router.push(listPath(next));
          }}
          className="w-56 min-w-0 max-w-56 flex-1"
          inputClassName={toolbarSelectClass}
        />
        {can.propose && (
          <div className="ml-auto shrink-0">
            <ProposePlatformPaymentButton
              floats={floats}
              wallet={wallet}
              disabledReason={proposalUnavailableReason}
              availabilityMessageId={
                proposalUnavailableReason ? "platform-payment-proposal-availability" : undefined
              }
            />
          </div>
        )}
      </div>
      {initial.length === 0 && !paging?.totalItems ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage
            title={
              pending
                ? "No payments awaiting approval."
                : `No ${noun}s are ${PLATFORM_STATUS_LABELS[status]?.toLowerCase() ?? status.toLowerCase()}.`
            }
            body={pending ? "New proposals appear here for approval." : undefined}
          />
        </section>
      ) : (
        <section
          aria-label={`${wallet ? "Wallet" : "Platform"} payments: ${PLATFORM_STATUS_LABELS[status] ?? status}`}
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <DataTable
            columns={columns}
            rows={initial}
            getRowId={(row) => row.paymentId}
            label={`${wallet ? "Wallet" : "Platform"} payments: ${PLATFORM_STATUS_LABELS[status] ?? status}`}
            framed={false}
            look="modern"
          />
          {paging && (
            <div className="border-t border-psp-divider px-5">
              <Pagination
                layout="centered"
                page={paging.page}
                pageSize={paging.pageSize}
                totalItems={paging.totalItems}
                onPageChange={toPage}
                onPageSizeChange={(pageSize) => {
                  nextSize.current = pageSize;
                }}
                hint="Newest first"
              />
            </div>
          )}
        </section>
      )}

      {/* The dialogs stay mounted when the list empties: a refusal (409) on the last row refreshes
          it while the dialog still shows what Finance or Payout said. */}
      <ConfirmActionDialog
        open={deciding?.kind === "approve"}
        onClose={() => setDeciding(null)}
        question={`Approve this ${noun}?`}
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
              {wallet && (
                <>
                  <dt className="font-semibold">Budget</dt>
                  <dd>Reserved from {wallet.name} on approval</dd>
                </>
              )}
              <dt className="font-semibold">Narration</dt>
              <dd>{payment.narration}</dd>
            </dl>
          )
        }
        confirmLabel="Approve payment"
        tone="danger"
        onConfirm={() =>
          wallet
            ? approveWalletPaymentAction({ walletId: wallet.walletId, id: payment!.paymentId })
            : approvePlatformPaymentAction({ paymentId: payment!.paymentId })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
      <ConfirmActionDialog
        open={deciding?.kind === "reject"}
        onClose={() => setDeciding(null)}
        question={`Reject this ${noun}?`}
        effect={
          wallet
            ? "Nothing is reserved from the wallet's budget. The payment can't be edited; propose it again if it is still due."
            : "Nothing is taken from the float. The payment can't be edited; propose it again if it is still due."
        }
        confirmLabel="Reject payment"
        tone="danger"
        reason={{
          label: "Reason",
          placeholder: "e.g. The account number was wrong",
          maxLength: 200,
        }}
        onConfirm={({ reason }) =>
          wallet
            ? rejectWalletPaymentAction({
                walletId: wallet.walletId,
                id: payment!.paymentId,
                reason: reason ?? "",
              })
            : rejectPlatformPaymentAction({ paymentId: payment!.paymentId, reason: reason ?? "" })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
    </>
  );
}
