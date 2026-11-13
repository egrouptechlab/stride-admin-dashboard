"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CircleCheck,
  CircleX,
  ExternalLink,
  FileSpreadsheet,
  Hourglass,
  Upload,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadBatchesPageAction } from "../batch-actions";
import {
  BATCH_LOOKS,
  BATCH_SORT_FIELDS,
  batchHref,
  type BatchListQuery,
  type BatchPage,
  type BatchSummary,
  type PayoutOptions,
} from "../model";
import { UploadBatchDialog } from "./upload-batch-dialog";

const IN_PROGRESS = [
  "RECEIVED",
  "VALIDATING",
  "VALIDATED",
  "PENDING_APPROVAL",
  "APPROVED",
  "PROCESSING",
];

const columns: DataColumn<BatchSummary>[] = [
  {
    id: "batch",
    header: "Batch · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px] font-semibold">{row.clientBatchReference}</span>
        <span className="text-[12.5px] text-psp-body">{row.merchantName}</span>
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(BATCH_LOOKS, row.status);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
  },
  {
    id: "file",
    header: "File · by",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[12.5px]">{row.fileName ?? "API"}</span>
        <span className="text-[12.5px] whitespace-nowrap text-psp-body">{row.createdBy.name}</span>
      </span>
    ),
  },
  {
    id: "items",
    header: "Payouts",
    className: "text-right",
    cell: (row) => row.itemCount,
  },
  {
    id: "total",
    header: "Total",
    className: "text-right",
    cell: (row) => (
      <Money amount={row.totalAmount} currency={row.currency} className="font-semibold" />
    ),
  },
  {
    id: "progress",
    header: "Paid · failed · pending",
    cell: (row) => (
      <span className="whitespace-nowrap tabular-nums">
        <span className="text-psp-success">{row.summary.succeeded.count}</span> ·{" "}
        <span className="text-psp-danger">{row.summary.failed.count}</span> ·{" "}
        <span className="text-psp-body">{row.summary.pending.count}</span>
      </span>
    ),
  },
  {
    id: "created",
    header: "Uploaded",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
];

const sum = (totals: Record<string, number>, keys?: readonly string[]) =>
  Object.entries(totals)
    .filter(([key]) => !keys || keys.includes(key))
    .reduce((total, [, count]) => total + count, 0);

/** PAY-02: every bulk file, newest first, with an upload for the payout team. */
export function BatchesRegister({
  initial,
  initialQuery,
  options,
  canUpload,
}: {
  initial: BatchPage;
  initialQuery: BatchListQuery;
  options: PayoutOptions;
  /** psp.payout.upload; the BFF checks again. */
  canUpload: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadBatchesPageAction);
  const { query } = list;
  const page = list.data as BatchPage;
  const totals = page.totals ?? {};
  const [uploading, setUploading] = useState(false);
  return (
    <>
      <RegisterLayout
        stats={[
          { icon: FileSpreadsheet, value: sum(totals), label: "Bulk files" },
          {
            icon: Hourglass,
            value: sum(totals, IN_PROGRESS),
            label: "In progress",
            tone: "warning",
          },
          {
            icon: CircleCheck,
            value: sum(totals, ["COMPLETED", "PARTIALLY_COMPLETED"]),
            label: "Completed",
            tone: "success",
          },
          {
            icon: CircleX,
            value: sum(totals, ["REJECTED", "CANCELLED"]),
            label: "Rejected or cancelled",
            tone: "danger",
          },
        ]}
        money={{
          filtered: Boolean(query.status || query.merchantId || query.search || query.fromDay),
          items: [
            {
              icon: Banknote,
              label: "Value in these files",
              sums: page.money.total,
              noun: "files",
            },
          ],
        }}
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search bulk files",
            placeholder: "Search by batch reference or file name",
          },
          filters: (
            <>
              <label>
                <span className="sr-only">Status</span>
                <select
                  className={toolbarSelectClass}
                  value={query.status ?? ""}
                  onChange={(event) => list.filter({ status: event.target.value || undefined })}
                >
                  <option value="">Any status</option>
                  {Object.entries(BATCH_LOOKS).map(([value, look]) => (
                    <option key={value} value={value}>
                      {look.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Merchant</span>
                <select
                  className={toolbarSelectClass}
                  value={query.merchantId ?? ""}
                  onChange={(event) =>
                    list.filter({
                      merchantId: event.target.value ? Number(event.target.value) : undefined,
                    })
                  }
                >
                  <option value="">All merchants</option>
                  {options.merchants.map((merchant) => (
                    <option key={merchant.id} value={merchant.id}>
                      {merchant.name}
                    </option>
                  ))}
                </select>
              </label>
              <DateRangePicker
                compact
                clearable
                value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
                hint="uploaded on, East Africa Time"
                busy={list.loading}
                onChange={(range) =>
                  list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
                }
              />
            </>
          ),
          actions: canUpload && (
            <Button
              variant="accent"
              size="lg"
              className="h-11 px-4"
              onClick={() => setUploading(true)}
            >
              <Upload aria-hidden="true" />
              Upload a file
            </Button>
          ),
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Bulk payout files"
            columns={serverSortable(columns, Object.keys(BATCH_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => row.publicId}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(query.status || query.merchantId || query.search || query.fromDay)}
            onRetry={list.refresh}
            onRowOpen={(row) => router.push(batchHref(row.publicId))}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={row.clientBatchReference}
                actions={[
                  {
                    label: "Open batch",
                    icon: ExternalLink,
                    onSelect: () => router.push(batchHref(row.publicId)),
                  },
                ]}
              />
            )}
          />
        }
        pagination={
          <Pagination
            layout="centered"
            page={page.page}
            pageSize={page.pageSize as PageSize}
            totalItems={page.totalItems}
            onPageChange={(next) => list.filter({ page: next }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a batch to see each row's result"
          />
        }
      />
      <UploadBatchDialog
        open={uploading}
        onClose={() => setUploading(false)}
        merchants={options.uploadMerchants}
      />
    </>
  );
}
