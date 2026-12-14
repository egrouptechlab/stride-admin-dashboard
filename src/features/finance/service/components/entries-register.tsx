"use client";
import { useCallback, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookText,
  Copy,
  FileText,
  ListChecks,
  Undo2,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { dateSortValue, sortRows, type SortState } from "@/components/data-table/sorting";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { eatToday } from "@/lib/time";
import { formatCount } from "@/features/collections/service/model";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { Identifier } from "@/components/ui/identifier";
import { ExportButton } from "@/components/ui/export-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { loadEntriesAction, loadEntryTotalsAction } from "../actions";
import { exportEntriesAction } from "../export-actions";
import {
  ENTRY_TYPE_LABELS,
  createdByText,
  entryHref,
  label,
  MAX_PERIOD_DAYS,
  type EntriesQuery,
  type EntryRow,
  type EntryTotals,
  type EntryTotalsQuery,
  type ReportPage,
  type ServiceError,
} from "../model";
import { Amount, EntryLink, Plain, ReportProblem, TimeCell } from "./cells";
import { journalTotalsTile } from "./figures";
import { FinanceList, useReportList, useTypedFilter } from "./parts";

const totalsQuery = (query: EntriesQuery): EntryTotalsQuery => ({
  fromDay: query.fromDay,
  toDay: query.toDay,
  sourceReference: query.sourceReference,
  entryType: query.entryType,
  currency: query.currency,
});

/**
 * Collection and payout journal totals, across every entry the filters match (not just the page
 * shown). Reloaded whenever a filter changes; a page or page-size change alone leaves it be.
 */
function useEntryTotals(initial: EntryTotals | null, initialError: ServiceError | null) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<ServiceError | string | null>(initialError);
  const [pending, startTransition] = useTransition();
  const latest = useRef(0);
  const load = useCallback((query: EntryTotalsQuery) => {
    const ticket = ++latest.current;
    startTransition(async () => {
      const reply = await loadEntryTotalsAction(query).catch(() => null);
      if (ticket !== latest.current) return;
      if (reply?.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply ? (reply.error ?? reply.message) : "Could not load. Try again.");
    });
  }, []);
  return { data, error, pending, load };
}

const columns: DataColumn<EntryRow>[] = [
  {
    id: "entry",
    header: "Journal entry",
    pinned: true,
    cell: (row) => <EntryLink id={row.journalEntryId} />,
  },
  {
    id: "type",
    header: "Entry type",
    cell: (row) => (
      <div className="flex flex-col gap-1">
        <StatusBadge>{label(ENTRY_TYPE_LABELS, row.entryType)}</StatusBadge>
        {row.reversesEntryId !== null && (
          <span className="whitespace-nowrap text-note text-psp-muted">
            Reverses <EntryLink id={row.reversesEntryId} />
          </span>
        )}
      </div>
    ),
  },
  {
    id: "system",
    header: "Source system",
    cell: (row) => <Plain value={row.sourceSystem} />,
  },
  {
    id: "reference",
    header: "Source reference",
    cell: (row) =>
      row.sourceReference ? <Identifier value={row.sourceReference} /> : <Plain value={null} />,
  },
  {
    id: "currency",
    header: "Currency",
    cell: (row) => <Plain value={row.currency} mono />,
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Amount amount={row.totalAmount} currency={row.currency} strong />,
  },
  {
    id: "description",
    header: "Description",
    cell: (row) => <Plain value={row.description} />,
  },
  {
    id: "createdBy",
    header: "Posted by",
    cell: (row) => <Plain value={createdByText(row.createdBy)} />,
  },
  {
    id: "postingKey",
    header: "Posting key",
    cell: (row) =>
      row.postingKey ? <Identifier value={row.postingKey} /> : <Plain value={null} />,
  },
  {
    id: "posted",
    header: "Posted",
    sortValue: (row) => dateSortValue(row.postedAt),
    cell: (row) => <TimeCell value={row.postedAt} />,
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
  initialTotals,
  initialTotalsError,
  canExport,
}: {
  initial: ReportPage<EntryRow> | null;
  initialError: ServiceError | null;
  initialQuery: EntriesQuery;
  initialTotals: EntryTotals | null;
  initialTotalsError: ServiceError | null;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadEntriesAction);
  const { query, data } = list;
  const totals = useEntryTotals(initialTotals, initialTotalsError);
  const [reference, setReference] = useTypedFilter(query.sourceReference, (value) => {
    list.update({ sourceReference: value });
    totals.load(totalsQuery({ ...query, sourceReference: value }));
  });
  const [today] = useState(() => eatToday());
  const [sort, setSort] = useState<SortState>();
  const filtered = Boolean(
    query.sourceReference || query.entryType || query.currency || query.fromDay
  );
  const rows = data?.records;
  // Sorts only the rows on this page: the service always returns them newest first.
  const sortedRows = sortRows(rows ?? [], sort, columns.find((c) => c.id === sort?.by)?.sortValue);
  const collections = journalTotalsTile(totals.data?.collections, "All matching entries");
  const payouts = journalTotalsTile(totals.data?.payouts, "All matching entries");

  return (
    <FinanceList
      label="Journal entries"
      busy={list.pending}
      period={
        <ListPeriodBar
          range={{ fromDay: query.fromDay, toDay: query.toDay }}
          today={today}
          onChange={(range) => {
            list.update(range);
            totals.load(totalsQuery({ ...query, ...range }));
          }}
          onRefresh={() => {
            list.load(query);
            totals.load(totalsQuery(query));
          }}
          busy={list.pending}
          all="All entries"
          caption="Live from the ledger · EAT days, by when the entry was posted"
          hint="posted on, East Africa Time"
          maxDays={MAX_PERIOD_DAYS}
        />
      }
      figures={[
        {
          id: "entries",
          icon: BookText,
          hue: "blue",
          label: filtered ? "Matching entries" : "Journal entries",
          value: data ? formatCount(data.totalRecords) : "—",
          note: "All matching pages",
        },
        {
          id: "collections",
          icon: ArrowDownLeft,
          hue: "blue",
          label: "Collection journal total",
          ...collections,
          value: <span className="whitespace-pre-line text-heading">{collections.value}</span>,
        },
        {
          id: "payouts",
          icon: ArrowUpRight,
          hue: "violet",
          label: "Payout journal total",
          ...payouts,
          value: <span className="whitespace-pre-line text-heading">{payouts.value}</span>,
        },
        {
          id: "shown",
          icon: ListChecks,
          hue: "teal",
          label: "On this page",
          value: rows ? formatCount(rows.length) : "—",
          note: "Entries shown",
        },
      ]}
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
          <FilterSelect
            label="Entry type"
            value={query.entryType}
            onChange={(value) => {
              list.update({ entryType: value });
              totals.load(totalsQuery({ ...query, entryType: value }));
            }}
          >
            <option value="">Any type</option>
            {Object.entries(ENTRY_TYPE_LABELS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </FilterSelect>
        ),
        actions: (
          <ExportButton
            exportAction={() => exportEntriesAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Journal entries"
          columns={columns}
          rows={sortedRows}
          getRowId={(row) => row.journalEntryId}
          loading={list.pending && !data}
          error={!data && list.error ? "Journal entries could not be loaded." : undefined}
          filtered={filtered}
          onRetry={() => list.load(query)}
          sort={sort}
          onSortChange={setSort}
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
