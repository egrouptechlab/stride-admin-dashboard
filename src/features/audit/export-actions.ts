"use server";
/** The audit log rows matching the list's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { cleanListQuery } from "@/lib/api/list";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday, formatDateTime } from "@/lib/time";
import { auditApi } from "./api";
import {
  actionLabel,
  actorLabel,
  AUDIT_SORT_FIELDS,
  entityLabel,
  type AuditEntryView,
  type AuditListQuery,
} from "./model";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The browser's filters, made safe the way the list's own query is. */
function readAuditQuery(input: AuditListQuery): AuditListQuery {
  const clean = cleanListQuery(
    {
      sort: input.sort,
      filters: {
        userId: input.userId,
        action: input.action,
        entityType: input.entityType,
        fromDay: input.fromDay,
        toDay: input.toDay,
      },
    },
    {
      sort: Object.keys(AUDIT_SORT_FIELDS),
      filters: ["userId", "action", "entityType", "fromDay", "toDay"],
    }
  );
  const filters = clean.filters ?? {};
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  const day = (value: unknown) =>
    typeof value === "string" && DAY.test(value) ? value : undefined;
  const userId = Number(filters.userId);
  return {
    sort: clean.sort,
    userId: Number.isSafeInteger(userId) && userId > 0 ? userId : undefined,
    action: text(filters.action),
    entityType: text(filters.entityType),
    fromDay: day(filters.fromDay),
    toDay: day(filters.toDay),
  };
}

const columns: { label: string; value: (row: AuditEntryView) => unknown }[] = [
  { label: "When", value: (row) => formatDateTime(row.createdAt) },
  { label: "Who", value: (row) => actorLabel(row) },
  { label: "Action", value: (row) => actionLabel(row.action) },
  {
    label: "Record",
    value: (row) =>
      `${entityLabel(row.entityType)}${row.entityId !== null ? ` #${row.entityId}` : ""}`,
  },
  { label: "Merchant", value: (row) => row.organisationName ?? "—" },
];

export async function exportAuditAction(query: AuditListQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.auditView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export the audit log" };

  const filters = readAuditQuery(query);
  const rows: AuditEntryView[] = [];
  try {
    for (let page = 1; ; page++) {
      const read = await auditApi.list({ ...filters, page, pageSize: EXPORT_PAGE_SIZE });
      if (read.totalItems > MAX_EXPORT_ROWS)
        return {
          success: false,
          error: `${read.totalItems} audit entries match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
        };
      rows.push(...read.items);
      if (read.items.length === 0 || rows.length >= read.totalItems) break;
    }
  } catch {
    return {
      success: false,
      error: "Could not export the audit log. Check the filters and try again.",
    };
  }

  return {
    success: true,
    filename: `audit-log-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
