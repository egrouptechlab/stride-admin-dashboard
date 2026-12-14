"use server";
/** The staff accounts matching the register's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { cleanListQuery } from "@/lib/api/list";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday, formatDateTime } from "@/lib/time";
import { staffApi } from "./api";
import {
  CHANNEL_LOOKS,
  STAFF_SORT_FIELDS,
  STAFF_STATUS_LOOKS,
  type StaffListQuery,
  type StaffView,
} from "./model";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

/** The browser's filters, made safe the way the list's own query is. */
function readStaffQuery(input: StaffListQuery): StaffListQuery {
  const clean = cleanListQuery(
    {
      sort: input.sort,
      search: input.search,
      filters: { status: input.status, fromDay: input.fromDay, toDay: input.toDay },
    },
    { sort: Object.keys(STAFF_SORT_FIELDS), filters: ["status", "fromDay", "toDay"] }
  );
  const filters = clean.filters ?? {};
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  const day = (value: unknown) =>
    typeof value === "string" && DAY.test(value) ? value : undefined;
  return {
    sort: clean.sort,
    search: clean.search,
    status: text(filters.status),
    fromDay: day(filters.fromDay),
    toDay: day(filters.toDay),
  };
}

const columns: { label: string; value: (row: StaffView) => unknown }[] = [
  { label: "Name", value: (row) => row.name },
  { label: "Username", value: (row) => row.username },
  { label: "Email", value: (row) => row.email ?? "" },
  { label: "Phone", value: (row) => row.phoneMasked ?? "" },
  { label: "Roles", value: (row) => row.roles.map((role) => role.name).join(", ") },
  { label: "Back office", value: (row) => statusLook(CHANNEL_LOOKS, row.backOffice).label },
  { label: "Account", value: (row) => statusLook(STAFF_STATUS_LOOKS, row.status).label },
  { label: "Locked", value: (row) => (row.locked === null ? "" : row.locked ? "Yes" : "No") },
  {
    label: "Password change due",
    value: (row) =>
      row.passwordChangeRequired === null ? "" : row.passwordChangeRequired ? "Yes" : "No",
  },
  { label: "Created", value: (row) => formatDateTime(row.createdAt) },
  { label: "Created by", value: (row) => row.createdBy?.name ?? "" },
  { label: "Last changed", value: (row) => formatDateTime(row.updatedAt) },
];

export async function exportStaffAction(query: StaffListQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.staffManage) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export users" };

  const filters = readStaffQuery(query);
  const rows: StaffView[] = [];
  try {
    for (let page = 1; ; page++) {
      const read = await staffApi.list({ ...filters, page, pageSize: EXPORT_PAGE_SIZE });
      if (read.totalItems > MAX_EXPORT_ROWS)
        return {
          success: false,
          error: `${read.totalItems} users match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
        };
      rows.push(...read.items);
      if (read.items.length === 0 || rows.length >= read.totalItems) break;
    }
  } catch {
    return { success: false, error: "Could not export users. Try again." };
  }

  return {
    success: true,
    filename: `users-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
