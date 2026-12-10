"use server";
/** The payout requests matching the list's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday, formatDateTime } from "@/lib/time";
import { payoutLookupApi } from "./api";
import {
  DESTINATION_LABELS,
  PAYOUT_STATUS_LOOKS,
  PAYOUT_TYPE_LABELS,
  readPayoutQuery,
  type PayoutQuery,
  type PayoutRow,
} from "./model";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const label = (labels: Record<string, string>, value: string | null) =>
  value ? (labels[value] ?? value) : null;

const columns: { label: string; value: (row: PayoutRow) => unknown }[] = [
  { label: "Payout ID", value: (row) => row.payoutId },
  { label: "Status", value: (row) => statusLook(PAYOUT_STATUS_LOOKS, row.status).label },
  { label: "Type", value: (row) => label(PAYOUT_TYPE_LABELS, row.payoutType) },
  { label: "Paid to", value: (row) => label(DESTINATION_LABELS, row.destinationType) },
  { label: "Merchant transaction ID", value: (row) => row.merchantTransactionId },
  { label: "Merchant", value: (row) => row.merchantTradingName },
  { label: "Merchant code", value: (row) => row.merchantCode },
  { label: "Recipient", value: (row) => row.recipientName },
  { label: "Recipient number", value: (row) => row.recipient },
  { label: "Paybill account", value: (row) => row.merchantBillRef },
  { label: "Provider", value: (row) => row.providerName },
  { label: "Source account", value: (row) => row.payoutAccountIdentifier },
  { label: "Amount", value: (row) => row.amount },
  { label: "Currency", value: (row) => row.currency },
  { label: "Customer charges", value: (row) => row.customerCharges },
  { label: "Merchant charges", value: (row) => row.merchantCharges },
  { label: "Created", value: (row) => row.createdAt && formatDateTime(row.createdAt) },
  { label: "Completed", value: (row) => row.completedAt && formatDateTime(row.completedAt) },
  { label: "Result", value: (row) => row.resultDescription },
];

export async function exportPayoutsAction(query: PayoutQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.payoutView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export payouts" };

  // The browser's filters are untrusted: read them the way the list reads its URL.
  const params = Object.fromEntries(
    Object.entries(query ?? {})
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)])
  );
  const filters = readPayoutQuery(params);

  const api = await payoutLookupApi();
  const rows: PayoutRow[] = [];
  for (let page = 1; ; page++) {
    const read = await api.list({ ...filters, page, size: EXPORT_PAGE_SIZE });
    if (!read.ok) return { success: false, error: read.error.message };
    if (read.data.total > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.data.total} payouts match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...read.data.records);
    if (read.data.records.length === 0 || rows.length >= read.data.total) break;
  }

  return {
    success: true,
    filename: `payouts-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
