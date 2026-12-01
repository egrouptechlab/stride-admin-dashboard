"use client";
import { useState, type ReactNode } from "react";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import type { TableEmpty } from "@/components/data-table/table-state";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination } from "@/components/data-table/pagination";
import { useClientPaging } from "@/components/data-table/use-client-paging";
import { useClientSort } from "@/components/data-table/use-client-sort";

/** A select above the list that narrows it by one field. */
export interface LocalFilter<T> {
  id: string;
  /** Accessible name and the "any" option, e.g. "Status" → "Any status". */
  label: string;
  options: readonly { value: string; label: string }[];
  value: (row: T) => string;
}

/**
 * A configuration list laid out like Payment requests: the toolbar (search, filter selects, the
 * main action), then the table on a plain white card with sortable columns, a ⋮ menu per row and
 * pagination underneath. Reference sets are small and read whole, so search, filters, sorting and
 * paging run in the browser.
 */
export function LocalList<T>({
  label,
  rows,
  columns,
  getRowId,
  search,
  filters = [],
  actions,
  onRowOpen,
  rowOpenLabel,
  rowActions,
  initialFilters = {},
  note,
  empty,
}: {
  /** Names the table, e.g. "Charge types". */
  label: string;
  rows: readonly T[];
  columns: readonly DataColumn<T>[];
  getRowId: (row: T) => string | number;
  search?: { label: string; placeholder: string; text: (row: T) => string };
  filters?: readonly LocalFilter<T>[];
  /** The list's main action, right of the filters (e.g. "Add a charge type"). */
  actions?: ReactNode;
  onRowOpen?: (row: T) => void;
  rowOpenLabel?: (row: T) => string;
  rowActions?: (row: T) => ReactNode;
  /** Filter values to start with, by filter id (e.g. from a link's query). */
  initialFilters?: Record<string, string>;
  /** A short line between the toolbar and the table: how to read it. */
  note?: ReactNode;
  /** What an empty list means here, e.g. "No services" / "Add one before the merchant can collect". */
  empty?: TableEmpty;
}) {
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>(initialFilters);
  // Reference sets are small: filter on every render. (Callers pass `search` and `filters`
  // inline, so a memo keyed on them would never hit.)
  const needle = term.trim().toLowerCase();
  const shown = rows.filter(
    (row) =>
      (!needle || !search || search.text(row).toLowerCase().includes(needle)) &&
      filters.every((filter) => !chosen[filter.id] || filter.value(row) === chosen[filter.id])
  );
  const choice = useColumnChoice(label, columns);
  const sorted = useClientSort(shown, columns);
  const paging = useClientPaging(sorted.rows);
  const filtered = Boolean(term.trim() || Object.values(chosen).some(Boolean));

  return (
    <div className="flex flex-col gap-4">
      {(search || filters.length > 0 || actions || choice.menu) && (
        <ListToolbar
          search={
            search && {
              value: term,
              onChange: (value) => {
                setTerm(value);
                paging.resetPage();
              },
              label: search.label,
              placeholder: search.placeholder,
            }
          }
          filters={filters.map((filter) => (
            <FilterSelect
              key={filter.id}
              label={filter.label}
              value={chosen[filter.id] ?? ""}
              onChange={(value) => {
                setChosen({ ...chosen, [filter.id]: value });
                paging.resetPage();
              }}
            >
              <option value="">Any {filter.label.toLowerCase()}</option>
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </FilterSelect>
          ))}
          actions={
            (actions || choice.menu) && (
              <>
                {choice.menu}
                {actions}
              </>
            )
          }
        />
      )}
      {note && <div className="-mt-1 text-note text-psp-muted">{note}</div>}
      {/* Tells screen-reader users what a search or filter left, without moving focus. */}
      <p aria-live="polite" className="sr-only">
        {filtered ? `${shown.length} of ${rows.length} ${label.toLowerCase()} shown` : ""}
      </p>
      {/* The table on a plain white card: the page's header already names it. */}
      <section aria-label={label} className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          columns={choice.visible}
          rows={paging.pageRows}
          {...sorted.sorting}
          getRowId={getRowId}
          label={label}
          filtered={filtered}
          onRowOpen={onRowOpen}
          rowOpenLabel={rowOpenLabel}
          rowActions={rowActions}
          openButton={Boolean(onRowOpen)}
          empty={empty}
          framed={false}
          look="modern"
        />
        {shown.length > 10 && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination {...paging.pager} />
          </div>
        )}
      </section>
    </div>
  );
}

/** The distinct values of a field as filter options, labelled by `label`. */
export function optionsOf<T>(
  rows: readonly T[],
  value: (row: T) => string,
  label: (value: string) => string = (text) => text
): { value: string; label: string }[] {
  return [...new Set(rows.map(value).filter(Boolean))]
    .sort()
    .map((item) => ({ value: item, label: label(item) }));
}
