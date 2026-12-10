"use server";
/** The service charges matching the report's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday, formatDateTime } from "@/lib/time";
import { lookupApi } from "./api";
import {
  formatAmount,
  PAID_BY_LABELS,
  readServiceTime,
  REQUEST_STATUS_LOOKS,
  toChargeReportParams,
  type ChargeReportQuery,
  type ChargeReportRow,
} from "./model";
import { chargeReportQuerySchema } from "./schemas";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const columns: { label: string; value: (row: ChargeReportRow) => unknown }[] = [
  { label: "Payment request", value: (row) => row.paymentRequestPublicId },
  { label: "Merchant transaction reference", value: (row) => row.merchantTransactionReference },
  {
    label: "Request status",
    value: (row) => statusLook(REQUEST_STATUS_LOOKS, row.requestStatus).label,
  },
  { label: "Merchant", value: (row) => row.merchantTradingName ?? row.merchantCode },
  { label: "Merchant code", value: (row) => row.merchantCode },
  { label: "Service code", value: (row) => row.serviceCode },
  { label: "Charge", value: (row) => row.chargeTypeName ?? row.chargeTypeCode },
  { label: "Fee plan", value: (row) => row.feePlanCode },
  { label: "Ledger account", value: (row) => row.ledgerAccountCode },
  {
    label: "Paid by",
    value: (row) => (row.paidBy ? (PAID_BY_LABELS[row.paidBy] ?? row.paidBy) : null),
  },
  { label: "Currency", value: (row) => row.currencyCode },
  { label: "Base amount", value: (row) => formatAmount(row.baseAmount) },
  { label: "Charge amount", value: (row) => formatAmount(row.amount) },
  {
    label: "Created",
    value: (row) => {
      const instant = readServiceTime(row.createdAt);
      return instant ? formatDateTime(instant) : null;
    },
  },
];

/** The charge report's filters, as CSV, one row per charge, every page: refused above the row cap. */
export async function exportChargeReportAction(query: ChargeReportQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.collectionView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export collection reports" };

  // The browser's filters are untrusted: check them the way the report action does.
  const parsed = chargeReportQuerySchema.safeParse(query);
  if (!parsed.success) return { success: false, error: "Check the filters" };
  const filters = parsed.data;

  const api = await lookupApi();
  const rows: ChargeReportRow[] = [];
  for (let page = 1; ; page++) {
    const read = await api.chargeReport(
      toChargeReportParams({ ...filters, page, pageSize: EXPORT_PAGE_SIZE })
    );
    if (!read.ok) return { success: false, error: read.error.message };
    if (read.data.totalRecords > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.data.totalRecords} charges match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...read.data.records);
    if (read.data.records.length === 0 || rows.length >= read.data.totalRecords) break;
  }

  return {
    success: true,
    filename: `collection-charges-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
