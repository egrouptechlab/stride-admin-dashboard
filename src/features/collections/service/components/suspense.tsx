"use client";
import { useCallback, useState, useTransition } from "react";
import { CircleCheck, CircleX, Undo2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { RowActions } from "@/components/data-table/row-actions";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { fieldClass } from "@/components/ui/form-styles";
import { FormBanner } from "@/components/ui/form-banner";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import {
  approveSuspenseCaseAction,
  loadSuspenseCasesPageAction,
  proposeSuspenseResolutionAction,
  rejectSuspenseCaseAction,
} from "../actions";
import {
  MAX_SERVICE_PAGE_SIZE,
  SUSPENSE_ACTIONS,
  SUSPENSE_ACTION_LABELS,
  SUSPENSE_CASE_STATUSES,
  SUSPENSE_CASE_STATUS_LOOKS,
  type SuspenseCasePage,
  type SuspenseCaseQuery,
  type SuspenseCaseRow,
} from "../model";
import { showTime } from "./parts";

/** What the proposed action resolves to, read off the row: a request, a service, or nothing. */
function proposedTarget(row: SuspenseCaseRow) {
  if (row.proposedAction === "ALLOCATE_TO_REQUEST") {
    return row.proposedMerchantTransactionReference
      ? `Request ${row.proposedMerchantTransactionReference}`
      : `Request #${row.proposedPaymentRequestId}`;
  }
  if (row.proposedAction === "ALLOCATE_TO_SERVICE") {
    return row.proposedServiceCode
      ? `${row.proposedMerchantTradingName ?? "Service"} · ${row.proposedServiceCode}`
      : `Service #${row.proposedMerchantServiceId}`;
  }
  if (row.proposedAction === "REVERSE") return "Reverse to the payer";
  return "—";
}

const columns: DataColumn<SuspenseCaseRow>[] = [
  {
    id: "receipt",
    header: "Paybill · receipt",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{row.paybillName ?? row.shortcode}</span>
        <span className="truncate text-note text-psp-body">{row.providerTransactionId}</span>
      </span>
    ),
    sortValue: (row) => textSortValue(row.providerTransactionId),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right tabular-nums",
    cell: (row) => <span className="figures">{row.amount ?? "—"}</span>,
    sortValue: (row) => (row.amount === null ? null : Number(row.amount)),
  },
  { id: "reason", header: "Reason", cell: (row) => row.reasonCode },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(SUSPENSE_CASE_STATUS_LOOKS, row.status);
      return (
        <span className="flex flex-col gap-0.5">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {row.statusDescription && (
            <span className="text-note text-psp-muted">{row.statusDescription}</span>
          )}
        </span>
      );
    },
    sortValue: (row) => row.status,
  },
  {
    id: "proposal",
    header: "Proposed",
    cell: (row) =>
      row.proposedAction ? (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{proposedTarget(row)}</span>
          <span className="truncate text-note text-psp-body">
            By #{row.proposedBy} {row.proposalNote ? `· ${row.proposalNote}` : ""}
          </span>
        </span>
      ) : (
        "—"
      ),
  },
  {
    id: "createdAt",
    header: "Opened",
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>,
    sortValue: (row) => dateSortValue(row.createdAt),
  },
];

type Dialog =
  | { kind: "propose"; row: SuspenseCaseRow }
  | { kind: "approve"; row: SuspenseCaseRow }
  | { kind: "reject"; row: SuspenseCaseRow }
  | null;

/**
 * The maker-checker queue for suspense receipts (COL-04), live from collection-service
 * (`GET /reports/suspense-cases`): a maker proposes allocating or reversing a receipt, a different
 * person approves or rejects it, newest first, server-paged.
 */
export function Suspense({
  initial,
  initialError,
  initialQuery,
  canPropose,
  canResolve,
}: {
  initial: SuspenseCasePage | null;
  initialError: string | null;
  initialQuery: SuspenseCaseQuery;
  /** backoffice.suspense.work: can propose a resolution. */
  canPropose: boolean;
  /** backoffice.suspense.resolve: can approve or reject a pending proposal. */
  canResolve: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(initialError);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);

  const load = useCallback((next: SuspenseCaseQuery) => {
    setQuery(next);
    startTransition(async () => {
      const reply = await loadSuspenseCasesPageAction(next);
      if (reply.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply.message);
    });
  }, []);
  const update = (change: Partial<SuspenseCaseQuery>) => load({ ...query, page: 1, ...change });

  const rows = data?.records ?? [];
  const sorted = useClientSort(rows, columns);

  return (
    <div className="flex flex-col gap-4">
      {notice && <FormBanner tone="success">{notice}</FormBanner>}
      <ListToolbar
        filters={
          <>
            <FilterSelect
              label="Status"
              value={query.status}
              onChange={(value) => update({ status: value })}
            >
              <option value="">Any status</option>
              {SUSPENSE_CASE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLook(SUSPENSE_CASE_STATUS_LOOKS, status).label}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Proposed by"
              placeholder="User id"
              inputMode="numeric"
              value={query.proposedBy}
              onChange={(value) => update({ proposedBy: value.replace(/\D/g, "") })}
            />
          </>
        }
        actions={
          <Button variant="outline" onClick={() => load(query)} disabled={pending}>
            Refresh
          </Button>
        }
      />

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      <section aria-label="Suspense cases" className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => String(row.caseId)}
          label="Suspense cases"
          loading={!data && pending}
          error={!data && error ? "The queue could not be loaded." : undefined}
          onRetry={() => load(query)}
          filtered={Boolean(query.status || query.proposedBy)}
          rowActions={(row) => (
            <RowActions
              label={`Suspense case for ${row.providerTransactionId}`}
              actions={[
                {
                  label: "Propose a resolution",
                  icon: Undo2,
                  disabled: !canPropose || row.status !== "OPEN",
                  onSelect: () => setDialog({ kind: "propose", row }),
                },
                {
                  label: "Approve",
                  icon: CircleCheck,
                  disabled: !canResolve || row.status !== "PENDING_APPROVAL",
                  onSelect: () => setDialog({ kind: "approve", row }),
                },
                {
                  label: "Reject",
                  icon: CircleX,
                  disabled: !canResolve || row.status !== "PENDING_APPROVAL",
                  onSelect: () => setDialog({ kind: "reject", row }),
                },
              ]}
            />
          )}
          framed={false}
          look="modern"
        />
        {data && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={
                (PAGE_SIZES as readonly number[]).includes(query.pageSize)
                  ? (query.pageSize as PageSize)
                  : 25
              }
              totalItems={data.totalRecords}
              onPageChange={(page) => load({ ...query, page })}
              onPageSizeChange={(size) =>
                update({ pageSize: Math.min(size, MAX_SERVICE_PAGE_SIZE) })
              }
            />
          </div>
        )}
      </section>

      <ProposeDialog
        open={dialog?.kind === "propose"}
        row={dialog?.kind === "propose" ? dialog.row : null}
        onClose={() => setDialog(null)}
        onDone={(message) => {
          setDialog(null);
          setNotice(message);
          load(query);
        }}
      />
      <ConfirmActionDialog
        open={dialog?.kind === "approve"}
        onClose={() => setDialog(null)}
        onStale={() => load(query)}
        question="Approve this proposal?"
        effect={
          dialog?.kind === "approve" ? (
            <>
              The receipt is {proposedTarget(dialog.row).toLowerCase()}, as proposed by #
              {dialog.row.proposedBy}.
            </>
          ) : null
        }
        confirmLabel="Approve"
        successMessage="Proposal approved"
        onConfirm={async () => {
          if (dialog?.kind !== "approve") return { success: false, message: "No case selected" };
          const reply = await approveSuspenseCaseAction(dialog.row.caseId);
          return reply.success
            ? { success: true, message: "Proposal approved" }
            : {
                success: false,
                message: reply.message,
                resultCode: reply.error?.status ?? undefined,
              };
        }}
        onDone={(message) => {
          setDialog(null);
          setNotice(message);
          load(query);
        }}
      />
      <ConfirmActionDialog
        open={dialog?.kind === "reject"}
        onClose={() => setDialog(null)}
        onStale={() => load(query)}
        question="Reject this proposal?"
        effect="The case returns to Open so a maker can propose again."
        confirmLabel="Reject"
        successMessage="Proposal rejected"
        reason={{ label: "Why", placeholder: "Shown to the next maker" }}
        onConfirm={async ({ reason }) => {
          if (dialog?.kind !== "reject") return { success: false, message: "No case selected" };
          const reply = await rejectSuspenseCaseAction({
            caseId: dialog.row.caseId,
            reason: reason ?? "",
          });
          return reply.success
            ? { success: true, message: "Proposal rejected" }
            : {
                success: false,
                message: reply.message,
                resultCode: reply.error?.status ?? undefined,
              };
        }}
        onDone={(message) => {
          setDialog(null);
          setNotice(message);
          load(query);
        }}
      />
    </div>
  );
}

/** A maker's proposal form: the action, its target (when it needs one) and an optional note. */
function ProposeDialog({
  open,
  row,
  onClose,
  onDone,
}: {
  open: boolean;
  row: SuspenseCaseRow | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [action, setAction] = useState<(typeof SUSPENSE_ACTIONS)[number]>("ALLOCATE_TO_REQUEST");
  const [paymentRequestId, setPaymentRequestId] = useState("");
  const [merchantServiceId, setMerchantServiceId] = useState("");
  const [note, setNote] = useState("");
  const submit = useActionSubmit(onDone);

  if (!open || !row) return null;

  const targetOk =
    action === "REVERSE" ||
    (action === "ALLOCATE_TO_REQUEST" && paymentRequestId.trim() !== "") ||
    (action === "ALLOCATE_TO_SERVICE" && merchantServiceId.trim() !== "");

  return (
    <ActionDialog
      open={open}
      busy={submit.busy}
      onClose={onClose}
      title="Propose a resolution"
      summary={`${row.providerTransactionId} · ${row.amount ?? "—"}`}
      description="A different person must approve this before the receipt changes, unless it's a reversal or under the approval threshold."
      error={submit.error}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!targetOk || submit.busy) return;
          void submit.run(
            proposeSuspenseResolutionAction({
              receiptPublicId: row.receiptPublicId,
              action,
              paymentRequestId:
                action === "ALLOCATE_TO_REQUEST" ? Number(paymentRequestId) : undefined,
              merchantServiceId:
                action === "ALLOCATE_TO_SERVICE" ? Number(merchantServiceId) : undefined,
              note: note.trim() || undefined,
            }).then((reply) =>
              reply.success
                ? { success: true, message: "Proposal recorded" }
                : { success: false, message: reply.message }
            ),
            "Proposal recorded"
          );
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-note font-medium text-psp-muted">Action</span>
          <select
            className={cn(fieldClass)}
            value={action}
            onChange={(event) => setAction(event.target.value as (typeof SUSPENSE_ACTIONS)[number])}
          >
            {SUSPENSE_ACTIONS.map((value) => (
              <option key={value} value={value}>
                {SUSPENSE_ACTION_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        {action === "ALLOCATE_TO_REQUEST" && (
          <label className="flex flex-col gap-1">
            <span className="text-note font-medium text-psp-muted">Payment request id</span>
            <input
              className={cn(fieldClass)}
              inputMode="numeric"
              value={paymentRequestId}
              onChange={(event) => setPaymentRequestId(event.target.value.replace(/\D/g, ""))}
              placeholder="Internal id, from the receipt's history"
            />
          </label>
        )}
        {action === "ALLOCATE_TO_SERVICE" && (
          <label className="flex flex-col gap-1">
            <span className="text-note font-medium text-psp-muted">Merchant service id</span>
            <input
              className={cn(fieldClass)}
              inputMode="numeric"
              value={merchantServiceId}
              onChange={(event) => setMerchantServiceId(event.target.value.replace(/\D/g, ""))}
              placeholder="From the merchant's services list"
            />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-note font-medium text-psp-muted">Note (optional)</span>
          <textarea
            className={cn(fieldClass, "resize-y")}
            rows={2}
            maxLength={200}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={!targetOk || submit.busy}>
            {submit.busy ? "Submitting…" : "Submit proposal"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}
