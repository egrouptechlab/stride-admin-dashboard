/** The steps every finance export shares: the permission, every page of a list, and the CSV reply. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";

export const EXPORT_PAGE_SIZE = 100;
export const MAX_EXPORT_ROWS = 10_000;

export type ExportColumn<T> = { label: string; value: (row: T) => unknown };

export type PageRead<T> =
  { success: true; records: T[]; totalRecords: number } | { success: false; message: string };

export type Gathered<T> = { success: true; rows: T[] } | { success: false; error: string };

/** The list's own view permission, and the report export permission, both required. */
export async function mayExport(views: readonly string[]): Promise<boolean> {
  const session = await requireSession();
  return (
    hasAnyPermission(session.grants, views) && hasPermission(session.grants, PERMISSIONS.reportView)
  );
}

export const refusal = (noun: string): ExportResult => ({
  success: false,
  error: `You can't export ${noun}`,
});

/** Reads every page of a list at the export page size, refusing when the rows pass the cap. */
export async function everyRow<T>(
  noun: string,
  readPage: (page: number) => Promise<PageRead<T>>
): Promise<Gathered<T>> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const read = await readPage(page);
    if (!read.success) return { success: false, error: read.message };
    if (read.totalRecords > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.totalRecords} ${noun} match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...read.records);
    if (read.records.length === 0 || rows.length >= read.totalRecords)
      return { success: true, rows };
  }
}

export function csvReply<T>(
  name: string,
  columns: ExportColumn<T>[],
  gathered: Gathered<T>
): ExportResult {
  if (!gathered.success) return { success: false, error: gathered.error };
  return {
    success: true,
    filename: `${name}-${eatToday()}.csv`,
    content: toCsv(columns, gathered.rows),
  };
}
