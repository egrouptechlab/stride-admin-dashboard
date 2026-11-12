"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, Download } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { Identifier } from "@/components/ui/identifier";
import { Money } from "@/components/ui/money";
import { FieldGrid } from "@/components/ui/record-parts";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { Card, MerchantName, Status } from "@/features/collections/components/parts";
import { cancelBatchAction } from "../batch-actions";
import {
  BATCH_LOOKS,
  PRINCIPAL_LABELS,
  labelOf,
  rowErrorsCsv,
  type BatchDetail,
  type BatchRowError,
} from "../model";

const errorColumns: DataColumn<BatchRowError>[] = [
  { id: "row", header: "Row", className: "text-right", cell: (row) => row.row },
  {
    id: "field",
    header: "Column",
    cell: (row) => <span className="font-mono text-[13px]">{row.field}</span>,
  },
  {
    id: "code",
    header: "Problem",
    cell: (row) => <span className="font-mono text-[12.5px]">{row.code}</span>,
  },
  { id: "message", header: "What to fix", cell: (row) => row.message },
];

/** A download of the BFF's row errors, built in the browser from its result, never from the file. */
function downloadErrors(batch: BatchDetail) {
  const blob = new Blob([rowErrorsCsv(batch.validation.errors)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${batch.clientBatchReference}-errors.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * One bulk file (PAY-02): what was uploaded, how its payouts are going, every invalid row with the
 * field and the reason, and a cancel before processing.
 */
export function BatchDetailView({
  batch,
  canOpenMerchant,
  canCancel,
}: {
  batch: BatchDetail;
  /** psp.merchant.view: the merchant name links to its profile. */
  canOpenMerchant: boolean;
  /** psp.payout.upload; the BFF checks again. */
  canCancel: boolean;
}) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState("");
  const { summary, validation } = batch;
  const rejected = batch.status === "REJECTED";
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Batch"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-payouts)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-payouts) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-mono text-[13px] text-psp-body">{batch.clientBatchReference}</p>
          <p className="font-heading text-[26px] font-bold text-psp-ink">
            <Money amount={batch.totalAmount} currency={batch.currency} />
          </p>
          <p className="text-[13.5px] text-psp-body">
            {batch.merchantName} · {batch.itemCount} {batch.itemCount === 1 ? "payout" : "payouts"}{" "}
            · uploaded by {batch.createdBy.name}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Status looks={BATCH_LOOKS} value={batch.status} />
          {canCancel && batch.canCancel && (
            <Button variant="destructive" size="sm" onClick={() => setCancelling(true)}>
              <Ban aria-hidden="true" />
              Cancel batch
            </Button>
          )}
        </div>
      </section>

      <FormBanner tone="success">{notice}</FormBanner>

      {rejected && batch.rejectedBy === "VALIDATION" && (
        <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger">
          {validation.invalidRows} of {validation.rows} rows{" "}
          {validation.invalidRows === 1 ? "is" : "are"} invalid, so nothing was created. Fix the
          rows below and upload the file again.
        </p>
      )}
      {rejected && batch.rejectedBy === "APPROVER" && (
        <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger">
          Rejected by an approver. Its payouts were cancelled and their holds released.
        </p>
      )}
      {batch.status === "PENDING_APPROVAL" && (
        <p
          role="status"
          className="rounded-xl bg-psp-warning-soft px-4 py-3 text-sm text-psp-warning"
        >
          Waiting in the approval queue for a second person. The funds are held meanwhile.
        </p>
      )}

      <Card title="Batch">
        <FieldGrid
          fields={[
            ["Batch id", <Identifier key="id" value={batch.publicId} />],
            [
              "Merchant",
              <MerchantName
                key="m"
                id={batch.merchantId}
                name={batch.merchantName}
                canOpen={canOpenMerchant}
              />,
            ],
            ["Reference", <Identifier key="r" value={batch.clientBatchReference} />],
            ["File", batch.fileName ?? "Sent through the API"],
            [
              "Uploaded by",
              `${batch.createdBy.name} (${labelOf(PRINCIPAL_LABELS, batch.createdBy.type)})`,
            ],
            ["Uploaded", formatDateTime(batch.createdAt)],
            ["Completed", batch.completedAt ? formatDateTime(batch.completedAt) : "—"],
            ["Currency", batch.currency],
          ]}
        />
      </Card>

      <Card
        title="Progress"
        note={
          rejected ? undefined : (
            <Link
              href={`/payouts/list?batch=${encodeURIComponent(String(batch.publicId))}`}
              className="font-semibold text-primary underline-offset-2 hover:underline"
            >
              Open its payouts
            </Link>
          )
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["Paid", summary.succeeded, "text-psp-success"],
              ["Failed or cancelled", summary.failed, "text-psp-danger"],
              ["Pending", summary.pending, "text-psp-body"],
            ] as const
          ).map(([label, figure, ink]) => (
            <div
              key={label}
              className="card-shade rounded-[14px] border border-psp-line bg-white p-4"
            >
              <p className="text-[12.5px] text-psp-faint">{label}</p>
              <p className={`font-heading text-[24px] font-bold tabular-nums ${ink}`}>
                {figure.count}
              </p>
              <p className="text-[13px] text-psp-body">
                {formatMoney(figure.amount, batch.currency)}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Row checks"
        note={
          validation.errors.length > 0 ? (
            <Button variant="outline" size="sm" onClick={() => downloadErrors(batch)}>
              <Download aria-hidden="true" />
              Download the errors
            </Button>
          ) : (
            `${validation.rows} rows, all valid`
          )
        }
      >
        {validation.errors.length ? (
          <DataTable
            look="modern"
            label="Invalid rows"
            columns={errorColumns}
            rows={validation.errors}
            getRowId={(row) => `${row.row}-${row.field}-${row.code}`}
          />
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
            Every row passed validation. Row numbers count from the first payout under the header.
          </p>
        )}
      </Card>

      <ConfirmActionDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        onStale={router.refresh}
        tone="danger"
        title={`Cancel batch ${batch.clientBatchReference}?`}
        effect={`Its ${batch.itemCount} payouts (${formatMoney(batch.totalAmount, batch.currency)}) are cancelled and the funds held for ${batch.merchantName} are released. This can't be undone.`}
        confirmLabel="Cancel batch"
        successMessage="Batch cancelled"
        reason={{ label: "Why is it cancelled?", placeholder: "e.g. Wrong week's file" }}
        onConfirm={({ reason, idempotencyKey }) =>
          cancelBatchAction({
            publicId: batch.publicId,
            reason: reason ?? "",
            updatedAt: batch.updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setCancelling(false);
          setNotice(message);
          router.refresh();
        }}
      />
    </div>
  );
}
