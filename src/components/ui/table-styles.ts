/**
 * Static tables (a few rows, no paging) look like `DataTable`: the same header row, cell padding
 * and row rules. Use these rather than writing the classes again.
 */
export const TABLE = {
  table: "w-full text-left text-body",
  head: "border-b text-left border-psp-line-strong bg-psp-table-head text-note font-semibold text-psp-ink-soft",
  /** Header and body cells alike. */
  cell: "px-3.5 py-2.5 first:pl-5 last:pr-5",
  row: "border-t border-psp-divider",
} as const;
