import { Fragment, useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { ariaSort, SortHeader } from "./sort-header";
import type { SortState, SortValue } from "./sorting";
import { RowActions } from "./row-actions";
import { TableState, type TableEmpty } from "./table-state";

export interface DataColumn<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** The value this column sorts by; with `onSortChange` it makes the header sortable. */
  sortValue?: (row: T) => SortValue;
  className?: string;
  /**
   * Keeps this column on screen while a wide table scrolls sideways (md and up), so the row
   * stays identifiable. Use on the first column of a table without row checkboxes.
   */
  pinned?: boolean;
  /** Starts hidden in a table with a "Columns" menu (`useColumnChoice`); the user can show it. */
  optional?: boolean;
}
export interface DataTableProps<T> {
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  getRowId: (row: T) => string | number;
  label: string;
  loading?: boolean;
  error?: string;
  filtered?: boolean;
  onRetry?: () => void;
  rowActions?: (row: T) => ReactNode;
  /** What an empty, unfiltered table means here; the generic words otherwise. */
  empty?: TableEmpty;
  /** Makes each row open its record; the ⋮ menu's "Open" keeps this keyboard-reachable. */
  onRowOpen?: (row: T) => void;
  /** Accessible name for a row's open button, e.g. "Open Faith Wanjiku". */
  rowOpenLabel?: (row: T) => string;
  /**
   * Adds a ⋮ menu with "Open" when the table has no `rowActions` (default). Pass false to leave
   * the row clickable with no menu; with `rowActions`, that menu is used instead.
   */
  openButton?: boolean;
  /** Draws its own card border; pass false inside a TableCard. */
  framed?: boolean;
  /** Detail shown in a full-width row under a record, e.g. an opened audit entry. */
  renderExpanded?: (row: T) => ReactNode;
  /** The active sort. The table only shows it; the caller sorts `rows`. */
  sort?: SortState;
  onSortChange?: (sort: SortState | undefined) => void;
  /**
   * "modern": a tinted header row, roomier rows and an "Actions" column pinned to the
   * right edge while the table scrolls sideways.
   */
  look?: "classic" | "modern";
  /** Checked rows' ids. With `onSelectionChange` it adds a checkbox column. */
  selectedIds?: ReadonlySet<string | number>;
  /** Receives the new set of checked ids; the header box checks or clears the shown rows. */
  onSelectionChange?: (ids: Set<string | number>) => void;
  /** Names a row for its checkbox, e.g. "Grace Wanjiru". */
  rowLabel?: (row: T) => string;
}

/** A checkbox that can show the "some rows checked" state. */
function SelectBox({
  checked,
  indeterminate = false,
  label,
  onChange,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 cursor-pointer rounded accent-primary"
    />
  );
}

/** Clicks on a row's own controls (menus, links, buttons) must not also open it. */
const fromControl = (event: MouseEvent) =>
  (event.target as HTMLElement).closest("button, a, input, select, textarea, [role='menuitem']");

export function DataTable<T>({
  columns,
  rows,
  getRowId,
  label,
  loading,
  error,
  filtered,
  onRetry,
  rowActions: givenActions,
  onRowOpen,
  rowOpenLabel = () => "Open record",
  openButton = true,
  framed = true,
  renderExpanded,
  sort,
  onSortChange,
  look = "classic",
  selectedIds,
  onSelectionChange,
  rowLabel,
  empty,
}: DataTableProps<T>) {
  const selectable = Boolean(onSelectionChange);
  const chosen = selectedIds ?? new Set<string | number>();
  const shownIds = rows.map(getRowId);
  const shownChosen = shownIds.filter((id) => chosen.has(id)).length;
  const setShown = (on: boolean) => {
    const next = new Set(chosen);
    shownIds.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onSelectionChange?.(next);
  };
  const setOne = (id: string | number, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    onSelectionChange?.(next);
  };
  const modern = look === "modern";
  // Every row's actions sit behind one ⋮ menu. A table that only opens its rows gets a menu with
  // "Open" in it; the row itself stays clickable.
  const rowActions =
    givenActions ??
    (onRowOpen && openButton
      ? (row: T) => (
          <RowActions
            label={rowOpenLabel(row).replace(/^Open /, "")}
            actions={[{ label: "Open", icon: ExternalLink, onSelect: () => onRowOpen(row) }]}
          />
        )
      : undefined);
  const span = columns.length + (rowActions ? 1 : 0) + (selectable ? 1 : 0);
  return (
    // White, so the sticky action column and row hover (both white-based) match the card.
    <div className={cn("overflow-hidden", framed ? "rounded-xl surface-paper" : "bg-white")}>
      {loading || error || !rows.length ? (
        <TableState
          loading={loading}
          error={error}
          filtered={filtered}
          onRetry={onRetry}
          empty={empty}
        />
      ) : (
        <div className="overflow-x-auto" role="region" aria-label={`${label} table`} tabIndex={0}>
          {/* Under 768px each row becomes a card: the header row hides and every cell shows its
              column's name (data-label) beside its value (design system → Responsive). */}
          <table
            aria-label={label}
            className="w-full text-left text-body max-md:block md:min-w-[640px]"
          >
            <thead
              className={cn(
                "border-b border-psp-line-strong bg-psp-table-head font-semibold max-md:hidden",
                modern ? "text-body text-psp-ink-soft" : "text-note text-psp-ink-soft"
              )}
            >
              <tr>
                {selectable && (
                  <th scope="col" className="w-px py-3 pl-5 pr-1">
                    <SelectBox
                      label={`Select all shown ${label.toLowerCase()}`}
                      checked={shownIds.length > 0 && shownChosen === shownIds.length}
                      indeterminate={shownChosen > 0 && shownChosen < shownIds.length}
                      onChange={setShown}
                    />
                  </th>
                )}
                {columns.map((column) => {
                  const sortable = Boolean(column.sortValue && onSortChange);
                  return (
                    <th
                      key={column.id}
                      scope="col"
                      aria-sort={sortable ? ariaSort(sort, column.id) : undefined}
                      className={cn(
                        `whitespace-nowrap px-3.5 first:pl-5 ${modern ? "py-3.5" : "py-3"} ${column.className ?? ""}`,
                        column.pinned &&
                          "md:sticky md:left-0 md:z-[1] md:bg-psp-table-head md:shadow-[8px_0_12px_-10px_rgba(36,48,128,.25)]"
                      )}
                    >
                      {sortable ? (
                        <SortHeader id={column.id} sort={sort} onSortChange={onSortChange!}>
                          {column.header}
                        </SortHeader>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
                {rowActions &&
                  (modern ? (
                    <th
                      scope="col"
                      className="sticky right-0 bg-psp-table-head px-3.5 py-3.5 text-center shadow-[-8px_0_12px_-10px_rgba(36,48,128,.25)]"
                    >
                      Actions
                    </th>
                  ) : (
                    <th scope="col" className="px-3.5 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="max-md:block">
              {rows.map((row) => {
                const expanded = renderExpanded?.(row);
                return (
                  <Fragment key={getRowId(row)}>
                    <tr
                      onClick={
                        onRowOpen ? (event) => fromControl(event) || onRowOpen(row) : undefined
                      }
                      className={cn(
                        "group/row border-b border-psp-divider last:border-b-0 hover:bg-psp-surface",
                        "max-md:flex max-md:flex-col max-md:gap-2 max-md:px-4 max-md:py-3.5",
                        onRowOpen && "cursor-pointer"
                      )}
                    >
                      {selectable && (
                        <td className="w-px py-3 pl-5 pr-1 align-middle">
                          <SelectBox
                            label={`Select ${rowLabel?.(row) ?? "row"}`}
                            checked={chosen.has(getRowId(row))}
                            onChange={(on) => setOne(getRowId(row), on)}
                          />
                        </td>
                      )}
                      {columns.map((column) => (
                        <td
                          key={column.id}
                          data-label={typeof column.header === "string" ? column.header : undefined}
                          className={cn(
                            `px-3.5 align-middle first:pl-5 ${modern ? "py-4" : "py-3"} ${column.className ?? ""}`,
                            column.pinned &&
                              "md:sticky md:left-0 md:z-[1] md:bg-white md:shadow-[8px_0_12px_-10px_rgba(36,48,128,.25)] md:group-hover/row:bg-psp-surface",
                            "max-md:flex max-md:items-start max-md:justify-between max-md:gap-4 max-md:p-0 max-md:text-right max-md:first:pl-0",
                            "max-md:before:shrink-0 max-md:before:text-left max-md:before:text-note max-md:before:font-normal max-md:before:text-psp-muted max-md:before:content-[attr(data-label)]"
                          )}
                        >
                          {column.cell(row)}
                        </td>
                      ))}
                      {rowActions && (
                        <td
                          className={cn(
                            modern
                              ? "sticky right-0 bg-white px-3 py-2 text-center shadow-[-8px_0_12px_-10px_rgba(36,48,128,.25)] group-hover/row:bg-psp-surface"
                              : "px-3 py-2 text-right",
                            "max-md:static max-md:flex max-md:justify-end max-md:bg-transparent max-md:p-0 max-md:shadow-none"
                          )}
                        >
                          {rowActions(row)}
                        </td>
                      )}
                    </tr>
                    {expanded && (
                      <tr className="border-b border-psp-divider bg-psp-surface">
                        <td colSpan={span} className="px-5 py-4">
                          {expanded}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
