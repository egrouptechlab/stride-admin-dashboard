"use client";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { TableCard } from "@/components/data-table/table-card";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { filterSelectClass } from "@/components/ui/form-styles";
import { Money } from "@/components/ui/money";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { SlaBadge } from "@/components/ui/sla-badge";
import { formatDateTime } from "@/lib/time";
import { loadSuspensePageAction } from "../suspense-actions";
import {
  SUSPENSE_STATUS_LOOKS,
  type Paybill,
  type SuspenseCase,
  type SuspenseListQuery,
  type SuspensePage,
} from "../model";
import { SUSPENSE_REASONS, reasonLabel, slaSecondsOf } from "../suspense";
import { Status } from "./parts";

export const suspenseHref = (id: number) => `/collections/suspense/${id}`;
const RESOLVABLE = new Set(["OPEN", "IN_REVIEW"]);

/** The SLA countdown while a case still needs work; nothing once it's out of the queue. */
export function CaseSla({
  row,
}: {
  row: Pick<SuspenseCase, "status" | "createdAt" | "slaDeadlineAt">;
}) {
  const seconds = slaSecondsOf(row.createdAt, row.slaDeadlineAt);
  if (!RESOLVABLE.has(row.status) || seconds === null)
    return <span className="text-psp-muted">—</span>;
  return <SlaBadge createdAt={row.createdAt} slaSeconds={seconds} />;
}

const columns: DataColumn<SuspenseCase>[] = [
  {
    id: "case",
    header: "Case",
    cell: (row) => <span className="font-mono text-[13px]">#{row.id}</span>,
  },
  {
    id: "reason",
    header: "Reason · customer typed",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{reasonLabel(row.reasonCode)}</span>
        <span className="font-mono text-[12.5px] text-psp-body">
          {row.billRefRaw ? `“${row.billRefRaw}”` : "nothing typed"}
        </span>
      </span>
    ),
  },
  {
    id: "receipt",
    header: "Receipt · paybill",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px]">{row.receipt}</span>
        <span className="text-[12.5px] text-psp-body">{row.paybill.shortcode}</span>
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <span className="flex flex-col items-start gap-1">
        <Status looks={SUSPENSE_STATUS_LOOKS} value={row.status} />
        {row.takenBy && row.status === "IN_REVIEW" && (
          <span className="text-[12.5px] text-psp-body">{row.takenBy.name}</span>
        )}
      </span>
    ),
  },
  { id: "sla", header: "SLA", cell: (row) => <CaseSla row={row} /> },
  {
    id: "created",
    header: "Opened",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
];

const TABS = ["OPEN", "IN_REVIEW", "REFUND_PENDING", "CLOSED"] as const;

/**
 * COL-04 suspense queue: money that couldn't be matched, oldest first, by status. Cases past their
 * SLA deadline (from the BFF) are flagged; the count above the table links to just those.
 */
export function SuspenseQueue({
  initial,
  initialQuery,
  paybills,
}: {
  initial: SuspensePage;
  initialQuery: SuspenseListQuery;
  paybills: Paybill[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadSuspensePageAction);
  const { query } = list;
  const page = list.data as SuspensePage;
  return (
    <div className="flex flex-col gap-4">
      <SegmentedFilter
        label="Case status"
        value={query.status ?? ""}
        onChange={(status) => list.filter({ status: status || undefined, overdue: undefined })}
        options={[
          ...TABS.map((status) => ({
            value: status,
            label: SUSPENSE_STATUS_LOOKS[status].label,
            count: page.totals?.[status],
          })),
          { value: "", label: "All" },
        ]}
      />
      {page.overdueOpen > 0 && (
        <button
          type="button"
          aria-pressed={Boolean(query.overdue)}
          onClick={() =>
            list.filter({ overdue: query.overdue ? undefined : true, status: undefined })
          }
          className="flex w-fit items-center gap-2 rounded-xl border border-psp-danger-line bg-psp-danger-soft px-4 py-2.5 text-sm font-semibold text-psp-danger"
        >
          <AlertTriangle size={16} aria-hidden="true" />
          {page.overdueOpen} {page.overdueOpen === 1 ? "case is" : "cases are"} past the SLA
          deadline
          {query.overdue ? " · showing only these" : " · show only these"}
        </button>
      )}
      <TableCard
        title="Suspense queue"
        subtitle="Money that couldn't be matched to a merchant, oldest first."
        search={{
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search by receipt or what the customer typed",
        }}
        filters={
          <>
            <label>
              <span className="sr-only">Reason</span>
              <select
                value={query.reasonCode ?? ""}
                onChange={(event) => list.filter({ reasonCode: event.target.value || undefined })}
                className={filterSelectClass}
              >
                <option value="">Any reason</option>
                {Object.entries(SUSPENSE_REASONS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Paybill</span>
              <select
                value={query.paybillId ?? ""}
                onChange={(event) =>
                  list.filter({
                    paybillId: event.target.value ? Number(event.target.value) : undefined,
                  })
                }
                className={filterSelectClass}
              >
                <option value="">All paybills</option>
                {paybills.map((paybill) => (
                  <option key={paybill.id} value={paybill.id}>
                    {paybill.shortcode} · {paybill.name}
                  </option>
                ))}
              </select>
            </label>
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="opened on, East Africa Time"
              busy={list.loading}
              onChange={(range) =>
                list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
              }
            />
          </>
        }
        footer={
          <Pagination
            page={page.page}
            pageSize={page.pageSize as PageSize}
            totalItems={page.totalItems}
            onPageChange={(next) => list.filter({ page: next }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a case to work it"
          />
        }
      >
        <DataTable
          framed={false}
          look="modern"
          label="Suspense cases"
          columns={columns}
          rows={page.items}
          getRowId={(row) => row.id}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(
            query.reasonCode || query.paybillId || query.search || query.fromDay || query.overdue
          )}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(suspenseHref(row.id))}
          rowOpenLabel={(row) => `Open suspense case ${row.id}`}
        />
      </TableCard>
    </div>
  );
}
