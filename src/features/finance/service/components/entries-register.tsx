"use client";
import { useRouter } from "next/navigation";
import { Copy, FileText, Undo2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Identifier } from "@/components/ui/identifier";
import { StatusBadge } from "@/components/ui/status-badge";
import { loadEntriesAction } from "../actions";
import {
  createdByText,
  ENTRY_TYPE_LABELS,
  entryHref,
  label,
  type EntriesQuery,
  type EntryRow,
  type ReportPage,
  type ServiceError,
} from "../model";
import { Amount, ReportProblem, showTime } from "./cells";
import { RefreshAction, useReportList, useTypedFilter } from "./parts";

const columns: DataColumn<EntryRow>[] = [
  {
    id: "entry",
    header: "Entry",
    pinned: true,
    cell: (row) => (
      <span className="flex flex-col items-start gap-1">
        <span className="font-mono font-semibold text-psp-ink">JE-{row.journalEntryId}</span>
        {row.reversesEntryId !== null && (
          <StatusBadge tone="info">Reverses JE-{row.reversesEntryId}</StatusBadge>
        )}
      </span>
    ),
  },
  {
    id: "type",
    header: "Type",
    cell: (row) => <span className="text-psp-ink">{label(ENTRY_TYPE_LABELS, row.entryType)}</span>,
  },
  {
    id: "source",
    header: "Source",
    cell: (row) => (
      <span className="flex flex-col gap-0.5">
        <span className="text-note text-psp-muted">{row.sourceSystem ?? "—"}</span>
        {row.sourceReference ? <Identifier value={row.sourceReference} /> : null}
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Amount amount={row.totalAmount} currency={row.currency} strong />,
  },
  {
    id: "posted",
    header: "Posted",
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.postedAt)}</span>,
  },
  {
    id: "by",
    header: "Posted by",
    cell: (row) => <span className="text-psp-body">{createdByText(row.createdBy)}</span>,
  },
];

/**
 * The ledger's journal entries, newest first, live. A source reference finds every entry a
 * payment or payout posted; a row opens the entry with its lines.
 */
export function EntriesRegister({
  initial,
  initialError,
  initialQuery,
}: {
  initial: ReportPage<EntryRow> | null;
  initialError: ServiceError | null;
  initialQuery: EntriesQuery;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadEntriesAction);
  const { query, data } = list;
  const [reference, setReference] = useTypedFilter(query.sourceReference, (value) =>
    list.update({ sourceReference: value })
  );
  const [currency, setCurrency] = useTypedFilter(query.currency, (value) =>
    list.update({ currency: value.toUpperCase() })
  );
  const filtered = Boolean(
    query.sourceReference || query.entryType || query.currency || query.fromDay
  );

  return (
    <RegisterLayout
      banner={
        list.error ? (
          <ReportProblem error={list.error} onRetry={() => list.load(query)} />
        ) : undefined
      }
      toolbar={{
        search: {
          value: reference,
          onChange: setReference,
          label: "Find by source reference",
          placeholder: "Exact source reference",
        },
        filters: (
          <>
            <FilterSelect
              label="Entry type"
              value={query.entryType}
              onChange={(value) => list.update({ entryType: value })}
            >
              <option value="">Any type</option>
              {Object.entries(ENTRY_TYPE_LABELS).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Currency"
              value={currency}
              onChange={(value) => setCurrency(value.replace(/[^a-z]/gi, "").toUpperCase())}
              placeholder="Currency"
              maxLength={3}
              mono
              className="w-32"
            />
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              hint="posted on, East Africa Time"
              maxDays={366}
              busy={list.pending}
              onChange={(range) => list.update({ fromDay: range.from, toDay: range.to })}
            />
          </>
        ),
        actions: <RefreshAction onClick={() => list.load(query)} busy={list.pending} />,
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Journal entries"
          columns={columns}
          rows={data?.records ?? []}
          getRowId={(row) => row.journalEntryId}
          loading={list.pending && !data}
          error={!data && list.error ? "Journal entries could not be loaded." : undefined}
          filtered={filtered}
          onRetry={() => list.load(query)}
          empty={{
            title: "No journal entries yet",
            body: "Entries appear as collections and payouts post to the ledger.",
          }}
          onRowOpen={(row) => router.push(entryHref(row.journalEntryId))}
          rowOpenLabel={(row) => `Open entry JE-${row.journalEntryId}`}
          rowActions={(row) => (
            <RowActions
              label={`Entry JE-${row.journalEntryId}`}
              actions={entryActions(row, router.push)}
            />
          )}
        />
      }
      pagination={
        data && (
          <Pagination
            layout="centered"
            page={query.page}
            pageSize={query.pageSize as PageSize}
            totalItems={data.totalRecords}
            onPageChange={(page) => list.load({ ...query, page })}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint="Newest first"
          />
        )
      }
    />
  );
}

function entryActions(row: EntryRow, go: (href: string) => void): RowAction[] {
  const actions: RowAction[] = [
    { label: "Open entry", icon: FileText, onSelect: () => go(entryHref(row.journalEntryId)) },
  ];
  if (row.reversesEntryId !== null)
    actions.push({
      label: `Open JE-${row.reversesEntryId}, which it reverses`,
      icon: Undo2,
      onSelect: () => go(entryHref(row.reversesEntryId!)),
    });
  if (row.sourceReference)
    actions.push({
      label: "Copy source reference",
      icon: Copy,
      onSelect: () => void navigator.clipboard?.writeText(row.sourceReference!),
    });
  return actions;
}
