"use server";
/** The payouts made matching the report's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { formatAmount } from "@/features/collections/service/model";
import { payoutLookupApi } from "./api";
import {
  DESTINATION_LABELS,
  PAYOUT_TYPE_LABELS,
  readPayoutQuery,
  showPayoutTime,
  type PayoutQuery,
  type PayoutRow,
} from "./model";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const label = (labels: Record<string, string>, value: string | null) =>
  value ? (labels[value] ?? value) : null;
const amount = (value: string | null) => (value === null ? null : formatAmount(value));
const time = (value: string | null) => (value ? showPayoutTime(value) : null);

/** The made table's columns, in its order. */
const columns: { label: string; value: (row: PayoutRow) => unknown }[] = [
  { label: "Payout ID", value: (row) => row.payoutId },
  { label: "Merchant transaction ID", value: (row) => row.merchantTransactionId },
  {
    label: "Merchant",
    value: (row) =>
      row.merchantTradingName ?? (row.merchantId ? `Merchant ${row.merchantId}` : null),
  },
  { label: "Merchant code", value: (row) => row.merchantCode },
  { label: "Recipient", value: (row) => row.recipientName },
  { label: "Recipient number", value: (row) => row.recipient },
  { label: "Paid to", value: (row) => label(DESTINATION_LABELS, row.destinationType) },
  { label: "Account reference", value: (row) => row.merchantBillRef },
  { label: "Type", value: (row) => label(PAYOUT_TYPE_LABELS, row.payoutType) },
  { label: "Currency", value: (row) => row.currency },
  { label: "Amount", value: (row) => amount(row.amount) },
  { label: "Customer charges", value: (row) => amount(row.customerCharges) },
  { label: "Merchant charges", value: (row) => amount(row.merchantCharges) },
  { label: "Source account", value: (row) => row.payoutAccountIdentifier },
  { label: "Source account name", value: (row) => row.payoutAccountName },
  { label: "Provider", value: (row) => row.providerName ?? row.providerCode },
  { label: "Provider request ID", value: (row) => row.providerRequestId },
  { label: "Provider transaction ID", value: (row) => row.providerTransactionId },
  { label: "Created", value: (row) => time(row.createdAt) },
  { label: "Submitted", value: (row) => time(row.submittedAt) },
  { label: "Completed", value: (row) => time(row.completedAt) },
  { label: "Last updated", value: (row) => time(row.updatedAt) },
];

export async function exportPayoutsMadeAction(query: PayoutQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.payoutView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export payouts made" };

  // The browser's filters are untrusted: read them the way the report reads its URL.
  const params = Object.fromEntries(
    Object.entries(query ?? {})
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)])
  );
  const filters = { ...readPayoutQuery(params), status: "SUCCESS" };

  const api = await payoutLookupApi();
  const rows: PayoutRow[] = [];
  for (let page = 1; ; page++) {
    const read = await api.made({ ...filters, page, size: EXPORT_PAGE_SIZE });
    if (!read.ok) return { success: false, error: read.error.message };
    const { total, records } = read.data.page;
    if (total > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${total} payouts made match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...records);
    if (records.length === 0 || rows.length >= total) break;
  }

  return {
    success: true,
    filename: `payouts-made-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
