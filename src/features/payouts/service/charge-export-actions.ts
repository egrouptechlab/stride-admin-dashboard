"use server";
/** The payout charges matching the report's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday } from "@/lib/time";
import { formatAmount } from "@/features/collections/service/model";
import { payoutLookupApi } from "./api";
import {
  PAID_BY_LABELS,
  PAYOUT_STATUS_LOOKS,
  readChargeQuery,
  showPayoutTime,
  type ChargeQuery,
  type PayoutChargeRow,
} from "./model";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const amount = (value: string | null) => (value === null ? null : formatAmount(value));
const paidBy = (row: PayoutChargeRow) =>
  row.paidBy ? (PAID_BY_LABELS[row.paidBy] ?? row.paidBy) : null;

/** The charge table's columns, in its order. */
const columns: { label: string; value: (row: PayoutChargeRow) => unknown }[] = [
  { label: "Payout ID", value: (row) => row.payoutPublicId },
  { label: "Merchant transaction ID", value: (row) => row.merchantTransactionReference },
  { label: "Merchant", value: (row) => row.merchantTradingName },
  { label: "Merchant code", value: (row) => row.merchantCode },
  { label: "Charge type", value: (row) => row.chargeTypeName ?? row.chargeTypeCode },
  { label: "Fee plan", value: (row) => row.feePlanName ?? row.feePlanCode },
  { label: "Ledger account", value: (row) => row.ledgerAccountCode },
  { label: "Paid by", value: (row) => paidBy(row) },
  { label: "Paid to", value: (row) => row.payeeRef },
  { label: "Charged on", value: (row) => amount(row.baseAmount) },
  { label: "Currency", value: (row) => row.currency },
  { label: "Charge", value: (row) => amount(row.amount) },
  {
    label: "Payout status",
    value: (row) =>
      row.payoutStatus ? statusLook(PAYOUT_STATUS_LOOKS, row.payoutStatus).label : null,
  },
  { label: "Created", value: (row) => (row.createdAt ? showPayoutTime(row.createdAt) : null) },
];

export async function exportPayoutChargesAction(query: ChargeQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.payoutView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export payout charges" };

  // The browser's filters are untrusted: read them the way the report reads its URL.
  const params = Object.fromEntries(
    Object.entries(query ?? {})
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)])
  );
  const filters = readChargeQuery(params);

  const api = await payoutLookupApi();
  const rows: PayoutChargeRow[] = [];
  for (let page = 1; ; page++) {
    const read = await api.charges({ ...filters, page, size: EXPORT_PAGE_SIZE });
    if (!read.ok) return { success: false, error: read.error.message };
    const { total, records } = read.data.page;
    if (total > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${total} charges match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    rows.push(...records);
    if (records.length === 0 || rows.length >= total) break;
  }

  return {
    success: true,
    filename: `payout-charges-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
