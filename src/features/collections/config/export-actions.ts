"use server";
/** The merchants matching the register's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { toCsv } from "@/lib/csv";
import { PERMISSIONS, type PermissionCode } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday, formatDateTime } from "@/lib/time";
import { readServiceTime } from "../service/model";
import { configApi } from "./api";
import {
  IDENTITY_STATUS_LOOKS,
  type ConfigMerchant,
  type ConfigService,
  type MerchantQuery,
} from "./model";
import { merchantQuerySchema } from "./schemas";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;

const VIEW: Record<ConfigService, PermissionCode> = {
  collection: PERMISSIONS.collectionView,
  payout: PERMISSIONS.payoutView,
};

const time = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : null;
};

const columns: { label: string; value: (merchant: ConfigMerchant) => unknown }[] = [
  { label: "Merchant", value: (merchant) => merchant.tradingName },
  { label: "Email", value: (merchant) => merchant.email },
  { label: "Merchant code", value: (merchant) => merchant.merchantCode },
  { label: "Industry (MCC)", value: (merchant) => merchant.industryMcc },
  { label: "Country", value: (merchant) => merchant.countryName },
  {
    label: "Identity status",
    value: (merchant) => statusLook(IDENTITY_STATUS_LOOKS, merchant.identityStatus).label,
  },
  { label: "Created", value: (merchant) => time(merchant.createdAt) },
  { label: "Last updated", value: (merchant) => time(merchant.updatedAt) },
];

/** The merchant register's filters, as CSV, one row per merchant, every page: refused above the row cap. */
export async function exportMerchantsAction(
  service: ConfigService,
  query: MerchantQuery
): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, VIEW[service]) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export merchant lists" };

  // The browser's filters are untrusted: read them the way the register does.
  const filters = merchantQuerySchema.parse(query);

  const api = await configApi(service);
  const merchants: ConfigMerchant[] = [];
  for (let page = 1; ; page++) {
    const read = await api.merchants({ ...filters, page }, EXPORT_PAGE_SIZE);
    if (!read.ok) return { success: false, error: read.error.message };
    if (read.data.totalRecords > MAX_EXPORT_ROWS)
      return {
        success: false,
        error: `${read.data.totalRecords} merchants match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
      };
    merchants.push(...read.data.records);
    if (read.data.records.length === 0 || merchants.length >= read.data.totalRecords) break;
  }

  return {
    success: true,
    filename: `merchants-${service}-${eatToday()}.csv`,
    content: toCsv(columns, merchants),
  };
}
