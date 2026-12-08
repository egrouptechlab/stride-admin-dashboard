"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookText, Copy, FileText, Layers3, ListChecks, Undo2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { eatToday } from "@/lib/time";
import { formatCount } from "@/features/collections/service/model";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { Identifier } from "@/components/ui/identifier";
import { StatusBadge } from "@/components/ui/status-badge";
import { loadEntriesAction } from "../actions";
import {
  createdByText,
  ENTRY_TYPE_LABELS,
  entryHref,
  label,
  MAX_PERIOD_DAYS,
  type EntriesQuery,
  type EntryRow,
  type ReportPage,
  type ServiceError,
} from "../model";
import { Amount, Plain, ReportProblem, TimeCell } from "./cells";
import { FinanceList, useReportList, useTypedFilter } from "./parts";

/** One value to a cell; the posting key and reversal wait in the Columns menu. */
const columns: DataColumn<EntryRow>[] = [
  {
    id: "entry",
    header: "Entry",
    pinned: true,
    cell: (row) => (
      <span className="whitespace-nowrap font-mono font-semibold text-psp-ink">
        JE-{row.journalEntryId}
      </span>
    ),
  },
  {
    id: "type",
    header: "Type",
    cell: (row) => <StatusBadge>{label(ENTRY_TYPE_LABELS, row.entryType)}</StatusBadge>,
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
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Amount amount={row.totalAmount} currency={row.currency} strong />,
  },
  {
    id: "reverses",
    header: "Reverses",
    optional: true,
    cell: (row) =>
      row.reversesEntryId !== null ? (
        <StatusBadge tone="info">JE-{row.reversesEntryId}</StatusBadge>
      ) : (
        <Plain value={null} />
      ),
  },
  {
    id: "postingKey",
    header: "Posting key",
    optional: true,
    cell: (row) => <Plain value={row.postingKey} mono />,
  },
  {
    id: "by",
    header: "Posted by",
    cell: (row) => <Plain value={createdByText(row.createdBy)} />,
  },
  {
    id: "posted",
    header: "Posted",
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
  const [today] = useState(() => eatToday());
  const choice = useColumnChoice("finance-entries", columns);
  const filtered = Boolean(
    query.sourceReference || query.entryType || query.currency || query.fromDay
  );
  const rows = data?.records;
  const sources = rows
    ? new Set(rows.flatMap((row) => (row.sourceSystem ? [row.sourceSystem] : [])))
    : null;
  const reversals = rows?.filter((row) => row.reversesEntryId !== null).length;

  return (
    <FinanceList
      label="Journal entries"
      busy={list.pending}
      period={
        <ListPeriodBar
          range={{ fromDay: query.fromDay, toDay: query.toDay }}
          today={today}
          onChange={(range) => list.update(range)}
          onRefresh={() => list.load(query)}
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
          id: "shown",
          icon: ListChecks,
          hue: "teal",
          label: "On this page",
          value: rows ? formatCount(rows.length) : "—",
          note: "Entries shown",
        },
        {
          id: "sources",
          icon: Layers3,
          hue: "violet",
          label: "Sources",
          value: sources ? formatCount(sources.size) : "—",
          note: "Known on this page",
        },
        {
          id: "reversals",
          icon: Undo2,
          hue: "amber",
          label: "Reversals",
          value: reversals === undefined ? "—" : formatCount(reversals),
          note: "This page",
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
          </>
        ),
        actions: choice.menu,
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Journal entries"
          columns={choice.visible}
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
