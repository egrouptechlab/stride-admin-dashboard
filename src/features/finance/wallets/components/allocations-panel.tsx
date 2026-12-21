"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { StateMessage } from "@/components/ui/state-message";
import { StatusBadge } from "@/components/ui/status-badge";
import { showTime } from "@/features/collections/service/components/parts";
import { formatMoney } from "@/lib/money";
import { approveAllocationAction, rejectAllocationAction } from "../actions";
import {
  ALLOCATION_KINDS,
  ALLOCATION_STATUS,
  allocationDecision,
  walletTabHref,
  type Wallet,
  type WalletAllocation,
  type WalletPage,
} from "../model";

export type AllocationFilters = {
  kind?: string;
  status?: string;
  page: number;
  pageSize: PageSize;
};

/**
 * A wallet's allocations and returns, newest first, a page at a time. Filters and paging live in the
 * address, so one still waiting for approval can always be found. An allocation waits for a second person:
 * approving restates the amount it adds to the budget, rejecting needs a reason, and the proposer
 * sees why they can't approve their own. A return is recorded already approved.
 */
export function AllocationsPanel({
  wallet,
  data,
  filters,
  selfId,
  can,
}: {
  wallet: Pick<Wallet, "walletId" | "displayName" | "currency" | "status">;
  data: WalletPage<WalletAllocation>;
  filters: AllocationFilters;
  selfId: number;
  can: { approve: boolean; reject: boolean };
}) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<{
    allocation: WalletAllocation;
    kind: "approve" | "reject";
  } | null>(null);
  const allocation = deciding?.allocation;
  const filtered = Boolean(filters.kind || filters.status);
  const go = (next: Partial<AllocationFilters>) =>
    router.push(walletTabHref(wallet.walletId, "allocations", { ...filters, page: 1, ...next }));
  // A size change also asks for page 1: carry the new size into that navigation.
  const nextSize = useRef<PageSize | null>(null);
  const done = (message: string) => {
    toast.success(message);
    setDeciding(null);
    router.refresh();
  };
  const columns: DataColumn<WalletAllocation>[] = [
    {
      id: "when",
      header: "Proposed",
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>
          <StatusBadge tone={(ALLOCATION_STATUS[row.status] ?? { tone: "neutral" }).tone}>
            {ALLOCATION_STATUS[row.status]?.label ?? row.status}
          </StatusBadge>
        </span>
      ),
    },
    { id: "kind", header: "Type", cell: (row) => ALLOCATION_KINDS[row.kind] ?? row.kind },
    {
      id: "amount",
      header: "Amount",
      className: "text-right",
      cell: (row) => (
        <span className="figures whitespace-nowrap font-semibold">
          {row.kind === "RETURN" ? "−" : ""}
          {formatMoney(row.amount, row.currency)}
        </span>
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
          <span className="font-mono text-note text-psp-muted">{row.reference}</span>
        </span>
      ),
    },
    {
      id: "by",
      header: "Proposed by",
      cell: (row) =>
        row.proposedBy === selfId ? "You" : row.proposedBy === null ? "—" : `#${row.proposedBy}`,
    },
    {
      id: "decided",
      header: "Decided",
      cell: (row) => {
        if (row.status === "PENDING_APPROVAL")
          return allocationDecision(row, selfId, { approve: false, reject: false }).own ? (
            <span className="text-note text-psp-muted">
              You made this; another person must decide.
            </span>
          ) : (
            "—"
          );
        const by = row.approvedBy ?? row.rejectedBy;
        return (
          <span className="flex flex-col">
            <span>{by === null ? "—" : by === selfId ? "You" : `#${by}`}</span>
            {row.decidedAt && (
              <span className="whitespace-nowrap text-note text-psp-muted">
                {showTime(row.decidedAt)}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: "actions",
      header: "Actions",
      className: "text-right",
      cell: (row) => {
        const decision = allocationDecision(row, selfId, can);
        const actions: RowAction[] = [
          ...(decision.approve
            ? [
                {
                  label: "Approve",
                  icon: Check,
                  onSelect: () => setDeciding({ allocation: row, kind: "approve" }),
                },
              ]
            : []),
          ...(decision.reject
            ? [
                {
                  label: "Reject",
                  icon: X,
                  destructive: true,
                  onSelect: () => setDeciding({ allocation: row, kind: "reject" }),
                },
              ]
            : []),
        ];
        return (
          <RowActions
            label={`allocation of ${formatMoney(row.amount, row.currency)}`}
            actions={actions}
          />
        );
      },
    },
  ];

  return (
    <>
      <ListToolbar
        filters={
          <>
            <FilterSelect
              label="Type"
              value={filters.kind}
              onChange={(value) => go({ kind: value || undefined })}
            >
              <option value="">Any type</option>
              {Object.entries(ALLOCATION_KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Status"
              value={filters.status}
              onChange={(value) => go({ status: value || undefined })}
            >
              <option value="">Any status</option>
              {Object.entries(ALLOCATION_STATUS).map(([value, look]) => (
                <option key={value} value={value}>
                  {look.label}
                </option>
              ))}
            </FilterSelect>
          </>
        }
      />
      {data.totalRecords === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage
            title={filtered ? "No allocations match these filters." : "No allocations yet."}
            body={
              filtered
                ? "Clear the filters to see every allocation and return."
                : "Allocations and returns appear here. A new wallet holds no budget until one is approved."
            }
          />
        </section>
      ) : (
        <section
          aria-label="Allocations and returns"
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <DataTable
            columns={columns}
            rows={data.records}
            getRowId={(row) => row.allocationId}
            label="Allocations and returns"
            framed={false}
            look="modern"
          />
          <div className="border-t border-psp-divider px-5">
            <Pagination
              layout="centered"
              page={filters.page}
              pageSize={filters.pageSize}
              totalItems={data.totalRecords}
              onPageChange={(page) => {
                go({ page, pageSize: nextSize.current ?? filters.pageSize });
                nextSize.current = null;
              }}
              onPageSizeChange={(pageSize) => {
                nextSize.current = pageSize;
              }}
              hint="Newest first"
            />
          </div>
        </section>
      )}

      {/* The dialogs stay mounted when the list changes: a refusal (409) refreshes the list while
          the dialog still shows what Finance said. */}
      <ConfirmActionDialog
        open={deciding?.kind === "approve"}
        onClose={() => setDeciding(null)}
        question={`Approve this allocation to ${wallet.displayName}?`}
        effect={
          allocation && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-left">
              <dt className="font-semibold">Adds to budget</dt>
              <dd>{formatMoney(allocation.amount, allocation.currency)}</dd>
              <dt className="font-semibold">Reason</dt>
              <dd>{allocation.reason}</dd>
            </dl>
          )
        }
        confirmLabel="Approve allocation"
        onConfirm={() =>
          approveAllocationAction({ walletId: wallet.walletId, id: allocation!.allocationId })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
      <ConfirmActionDialog
        open={deciding?.kind === "reject"}
        onClose={() => setDeciding(null)}
        question="Reject this allocation?"
        effect="Nothing is added to the budget. The allocation can't be edited; propose it again if it is still due."
        confirmLabel="Reject allocation"
        tone="danger"
        reason={{ label: "Reason", placeholder: "e.g. Not this quarter", maxLength: 200 }}
        onConfirm={({ reason }) =>
          rejectAllocationAction({
            walletId: wallet.walletId,
            id: allocation!.allocationId,
            reason: reason ?? "",
          })
        }
        onDone={done}
        onStale={() => router.refresh()}
      />
    </>
  );
}
