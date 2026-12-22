"use client";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownToLine,
  Banknote,
  ExternalLink,
  Inbox,
  Undo2,
  UserCheck,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, withSortValues, type SortValues } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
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
import { Status, paymentHref } from "./parts";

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
    cell: (row) => <span className="font-mono text-note">#{row.id}</span>,
  },
  {
    id: "reason",
    header: "Reason · account number",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{reasonLabel(row.reasonCode)}</span>
        <span className="font-mono text-note text-psp-body">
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
        <span className="font-mono text-note">{row.receipt}</span>
        <span className="text-note text-psp-body">{row.paybill.shortcode}</span>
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
          <span className="text-note text-psp-body">{row.takenBy.name}</span>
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

/** Sorts the rows on screen; the API pages the list in its own order and takes no sort. */
const SORT_VALUES: SortValues<SuspenseCase> = {
  amount: (row) => Number(row.amount),
  // A closed case shows no deadline, so it sorts last.
  sla: (row) => (RESOLVABLE.has(row.status) ? dateSortValue(row.slaDeadlineAt) : null),
  created: (row) => dateSortValue(row.createdAt),
};

const TABS = ["OPEN", "IN_REVIEW", "REVERSAL_PENDING", "CLOSED"] as const;

/**
 * COL-04 suspense queue: money that couldn't be matched, oldest first, by status. Cases past their
 * SLA deadline (from the BFF) are flagged; the overdue tile filters to just those.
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
  const sortable = withSortValues(SORT_VALUES, columns);
  const { rows, sorting } = useClientSort(page.items, sortable);
  const totals = page.totals ?? {};
  return (
    <RegisterLayout
      stats={[
        {
          icon: Inbox,
          value: totals.OPEN ?? 0,
          label: "Open",
          tone: "warning",
          active: query.status === "OPEN" && !query.overdue,
        },
        {
          icon: UserCheck,
          value: totals.IN_REVIEW ?? 0,
          label: "In review",
          tone: "warning",
          active: query.status === "IN_REVIEW",
        },
        {
          icon: Undo2,
          value: totals.REVERSAL_PENDING ?? 0,
          label: "Reversal pending",
          tone: "warning",
          active: query.status === "REVERSAL_PENDING",
        },
        {
          icon: AlertTriangle,
          value: page.overdueOpen ?? 0,
          label: "Past the SLA",
          tone: "danger",
          active: Boolean(query.overdue),
        },
      ]}
      money={{
        filtered: Boolean(
          query.status ||
          query.reasonCode ||
          query.paybillId ||
          query.search ||
          query.fromDay ||
          query.overdue
        ),
        items: [
          {
            icon: Banknote,
            label: "Held in suspense",
            sums: page.money.held,
            noun: "cases",
            tone: "warning",
            ...(page.rawCases > 0 && {
              note: `${page.rawCases} on raw messages with cents not included`,
            }),
          },
        ],
      }}
      tabs={
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedFilter
            label="Case status"
            value={query.overdue ? "OVERDUE" : (query.status ?? "")}
            onChange={(value) =>
              value === "OVERDUE"
                ? list.filter({ overdue: true, status: undefined })
                : list.filter({ status: value || undefined, overdue: undefined })
            }
            options={[
              ...TABS.map((status) => ({
                value: status,
                label: SUSPENSE_STATUS_LOOKS[status].label,
              })),
              ...(page.overdueOpen ? [{ value: "OVERDUE", label: "Past the SLA" }] : []),
              { value: "", label: "All" },
            ]}
          />
        </div>
      }
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search suspense cases",
          placeholder: "Receipt or account number",
        },
        filters: (
          <>
            <FilterSelect
              label="Reason"
              value={query.reasonCode ?? ""}
              onChange={(value) => list.filter({ reasonCode: value || undefined })}
            >
              <option value="">Any reason</option>
              {Object.entries(SUSPENSE_REASONS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Paybill"
              value={query.paybillId ?? ""}
              onChange={(value) =>
                list.filter({
                  paybillId: value ? Number(value) : undefined,
                })
              }
            >
              <option value="">All paybills</option>
              {paybills.map((paybill) => (
                <option key={paybill.id} value={paybill.id}>
                  {paybill.shortcode} · {paybill.name}
                </option>
              ))}
            </FilterSelect>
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
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Suspense cases"
          columns={sortable}
          {...sorting}
          rows={rows}
          getRowId={(row) => row.id}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(
            query.reasonCode || query.paybillId || query.search || query.fromDay || query.overdue
          )}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(suspenseHref(row.id))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={`Case ${row.id}`}
              actions={[
                {
                  label: "Open case",
                  icon: ExternalLink,
                  onSelect: () => router.push(suspenseHref(row.id)),
                },
                {
                  label: "Open the payment",
                  icon: ArrowDownToLine,
                  disabled: !row.receivedPayment,
                  onSelect: () =>
                    row.receivedPayment && router.push(paymentHref(row.receivedPayment.publicId)),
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
          hint="Open a case to work it"
        />
      }
    />
  );
}
