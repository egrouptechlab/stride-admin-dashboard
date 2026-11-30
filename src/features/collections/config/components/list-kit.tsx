"use client";
import { useMemo, useState, type ReactNode } from "react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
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
}) {
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>(initialFilters);
  const shown = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (!needle || !search || search.text(row).toLowerCase().includes(needle)) &&
        filters.every((filter) => !chosen[filter.id] || filter.value(row) === chosen[filter.id])
    );
  }, [rows, term, chosen, filters, search]);
  const sorted = useClientSort(shown, columns);
  const paging = useClientPaging(sorted.rows);
  const filtered = Boolean(term.trim() || Object.values(chosen).some(Boolean));

  return (
    <div className="flex flex-col gap-4">
      {(search || filters.length > 0 || actions) && (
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
          actions={actions}
        />
      )}
      {note && <p className="-mt-1 text-note text-psp-muted">{note}</p>}
      {/* The table on a plain white card: the page's header already names it. */}
      <section aria-label={label} className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          columns={columns}
          rows={paging.pageRows}
          {...sorted.sorting}
          getRowId={getRowId}
          label={label}
          filtered={filtered}
          onRowOpen={onRowOpen}
          rowOpenLabel={rowOpenLabel}
          rowActions={rowActions}
          openButton={Boolean(onRowOpen)}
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
