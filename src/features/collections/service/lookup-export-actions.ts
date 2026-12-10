"use server";
/** The payment requests or received payments matching the list's filters, as CSV: every page. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday, formatDateTime } from "@/lib/time";
import { lookupApi } from "./api";
import {
  accountLabel,
  formatAmount,
  PAYMENT_MODE_LABELS,
  readServiceTime,
  rowTime,
  STATUS_LOOKS,
  type LookupQuery,
  type LookupRow,
  type LookupSource,
} from "./model";
import { loadLookupPage } from "./report";
import { lookupQuerySchema } from "./schemas";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const FILE_NAMES: Record<LookupSource, string> = {
  requests: "payment-requests",
  receipts: "received-payments",
};

const time = (item: LookupRow) => {
  const instant = readServiceTime(rowTime(item));
  return instant ? formatDateTime(instant) : null;
};

const payer = (item: LookupRow) =>
  [item.source === "receipts" ? item.row.payerFirstName : null, item.row.payerMsisdn]
    .filter(Boolean)
    .join(" · ") || null;

const merchant = (item: LookupRow) => item.row.merchantTradingName ?? item.row.merchantCode;

const common = [
  { label: "Public ID", value: (item: LookupRow) => item.row.publicId },
  {
    label: "Status",
    value: (item: LookupRow) => statusLook(STATUS_LOOKS[item.source], item.row.status).label,
  },
  { label: "Amount", value: (item: LookupRow) => formatAmount(item.row.amount) },
  { label: "Merchant", value: merchant },
  { label: "Payer", value: payer },
];

const requestColumns = [
  ...common,
  {
    label: "Reference code",
    value: (item: LookupRow) => (item.source === "requests" ? item.row.referenceCode : null),
  },
  {
    label: "Merchant reference",
    value: (item: LookupRow) =>
      item.source === "requests" ? item.row.merchantTransactionReference : null,
  },
  {
    label: "Collected via",
    value: (item: LookupRow) => {
      if (item.source !== "requests") return null;
      const mode = item.row.paymentMode
        ? (PAYMENT_MODE_LABELS[item.row.paymentMode] ?? item.row.paymentMode)
        : null;
      return accountLabel(item.row.collectionAccountName) ?? item.row.providerName ?? mode;
    },
  },
  {
    label: "Description",
    value: (item: LookupRow) => (item.source === "requests" ? item.row.description : null),
  },
  { label: "Created", value: time },
  {
    label: "Result",
    value: (item: LookupRow) => (item.source === "requests" ? item.row.resultDescription : null),
  },
];

const receiptColumns = [
  ...common,
  {
    label: "Transaction",
    value: (item: LookupRow) =>
      item.source === "receipts" ? item.row.providerTransactionId : null,
  },
  {
    label: "Bill reference",
    value: (item: LookupRow) => (item.source === "receipts" ? item.row.merchantBillRef : null),
  },
  {
    label: "Payment request",
    value: (item: LookupRow) =>
      item.source === "receipts" ? item.row.paymentRequestPublicId : null,
  },
  { label: "Received", value: time },
  {
    label: "Status note",
    value: (item: LookupRow) => (item.source === "receipts" ? item.row.statusDescription : null),
  },
];

/** The list's filters, as CSV, one row per match, every page: refused above the row cap. */
export async function exportLookupAction(query: LookupQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.collectionView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export collection lookups" };

  // The browser's filters are untrusted: check them the way the list action does.
  const parsed = lookupQuerySchema.safeParse(query);
  if (!parsed.success) return { success: false, error: "Check the filters" };
  const filters = parsed.data;

  const api = await lookupApi();
  const rows: LookupRow[] = [];
  for (let page = 1; ; page++) {
    const read = await loadLookupPage(api, { ...filters, page, pageSize: EXPORT_PAGE_SIZE });
    if (!read.ok) return { success: false, error: read.error.message };
    if (read.data.total > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.data.total} rows match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...read.data.rows);
    if (read.data.rows.length === 0 || rows.length >= read.data.total) break;
  }

  const columns = filters.source === "requests" ? requestColumns : receiptColumns;
  return {
    success: true,
    filename: `${FILE_NAMES[filters.source]}-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
