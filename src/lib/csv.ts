/** Quotes a CSV cell and neutralises spreadsheet formulas (a leading =, +, -, @, tab or newline). */
export function csvCell(value: unknown): string {
  const text =
    value === null || value === undefined
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return '"' + (/^[=+\-@\t\r\n]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
}

/** A CSV document (CRLF line ends) with a header row of labels and one line per row. */
export function toCsv<T>(
  columns: { label: string; value: (row: T) => unknown }[],
  rows: readonly T[]
) {
  return [
    columns.map((column) => csvCell(column.label)).join(","),
    ...rows.map((row) => columns.map((column) => csvCell(column.value(row))).join(",")),
  ].join("\r\n");
}
