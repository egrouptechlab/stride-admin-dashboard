"use server";
/**
 * The caller's own payouts or collections matching the list's filters, as CSV: every page, not
 * just the one on screen (mirrors `payouts/service/export-actions.ts`; no dedicated export route
 * exists on either service, so this re-reads the same list a page at a time).
 */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { sessionCan } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday, formatDateTime } from "@/lib/time";
import { STATUS_LOOKS, readServiceTime } from "@/features/collections/service/model";
import { PAYOUT_STATUS_LOOKS } from "@/features/payouts/service/model";
import { listMerchantCollections, listMerchantPayouts } from "./api";
import {
  readMerchantPayoutQuery,
  readMerchantReceiptQuery,
  type MerchantPayoutRow,
  type MerchantReceiptRow,
} from "./model";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : null;
};

/** The browser's filters are untrusted: read them the way the list reads its URL. */
function paramsOf(input: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries((input ?? {}) as Record<string, unknown>)
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)])
  );
}

const payoutColumns: { label: string; value: (row: MerchantPayoutRow) => unknown }[] = [
  { label: "Payout ID", value: (row) => row.payoutId },
  { label: "Reference", value: (row) => row.merchantTransactionId },
  { label: "Status", value: (row) => statusLook(PAYOUT_STATUS_LOOKS, row.status).label },
  { label: "Destination", value: (row) => row.destinationAccount },
  { label: "Receiver", value: (row) => row.verifiedName ?? row.recipientName },
  { label: "Paid from", value: (row) => row.payoutAccountName },
  { label: "Provider", value: (row) => row.providerName },
  { label: "Amount", value: (row) => row.amount },
  { label: "Currency", value: (row) => row.currency },
  { label: "Customer charges", value: (row) => row.customerCharges },
  { label: "Merchant charges", value: (row) => row.merchantCharges },
  { label: "Submitted", value: (row) => time(row.submittedAt ?? row.createdAt) },
  { label: "Completed", value: (row) => time(row.completedAt) },
  { label: "Result", value: (row) => row.statusDescription },
];

const receiptColumns: { label: string; value: (row: MerchantReceiptRow) => unknown }[] = [
  { label: "Public ID", value: (row) => row.publicId },
  { label: "Reference", value: (row) => row.merchantBillRef ?? row.referenceCode },
  { label: "Provider transaction ID", value: (row) => row.providerTransactionId },
  { label: "Payer", value: (row) => row.payerName },
  { label: "Payer phone", value: (row) => row.payerMsisdnMasked },
  { label: "Status", value: (row) => statusLook(STATUS_LOOKS.receipts, row.status).label },
  { label: "Amount", value: (row) => row.amount },
  { label: "Total charges", value: (row) => row.totalCharges },
  { label: "Net amount", value: (row) => row.netAmount },
  { label: "Currency", value: (row) => row.currencyCode },
  { label: "Provider", value: (row) => row.providerName },
  { label: "Paybill", value: (row) => row.collectionAccountName },
  { label: "Shortcode", value: (row) => row.shortcode },
  { label: "Allocation method", value: (row) => row.allocationMethod },
  { label: "Received", value: (row) => time(row.receivedAt) },
  { label: "Recorded", value: (row) => time(row.createdAt) },
  { label: "Allocated", value: (row) => time(row.allocatedAt) },
];

/** The merchant's own payouts matching the Payouts tab's filters, as CSV. */
export async function exportMerchantPayoutsAction(input: unknown): Promise<ExportResult> {
  if (!(await sessionCan(PERMISSIONS.merchantPayoutView)))
    return { success: false, error: "You can't export payouts" };

  const filters = readMerchantPayoutQuery(paramsOf(input));
  const rows: MerchantPayoutRow[] = [];
  for (let page = 1; ; page++) {
    const read = await listMerchantPayouts({ ...filters, page, size: EXPORT_PAGE_SIZE });
    if (!read.ok) return { success: false, error: read.error.message };
    if (read.data.totalElements > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.data.totalElements} payouts match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...read.data.content);
    if (read.data.content.length === 0 || rows.length >= read.data.totalElements) break;
  }

  return {
    success: true,
    filename: `payouts-${eatToday()}.csv`,
    content: toCsv(payoutColumns, rows),
  };
}

/** The merchant's own received payments matching the Collections tab's filters, as CSV. */
export async function exportMerchantCollectionsAction(input: unknown): Promise<ExportResult> {
  if (!(await sessionCan(PERMISSIONS.merchantCollectionView)))
    return { success: false, error: "You can't export collections" };

  const filters = readMerchantReceiptQuery(paramsOf(input));
  const rows: MerchantReceiptRow[] = [];
  for (let page = 1; ; page++) {
    const read = await listMerchantCollections({ ...filters, page, size: EXPORT_PAGE_SIZE });
    if (!read.ok) return { success: false, error: read.error.message };
    if (read.data.totalRecords > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.data.totalRecords} payments match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...read.data.records);
    if (read.data.records.length === 0 || rows.length >= read.data.totalRecords) break;
  }

  return {
    success: true,
    filename: `collections-${eatToday()}.csv`,
    content: toCsv(receiptColumns, rows),
  };
}
