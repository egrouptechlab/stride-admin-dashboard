"use server";
/** The merchants matching the register's filters, as CSV: every page, not just the one on screen. */
import type { ExportResult } from "@/components/ui/export-button";
import { cleanListQuery } from "@/lib/api/list";
import { toCsv } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { statusLook } from "@/lib/status";
import { eatToday } from "@/lib/time";
import { merchantsApi } from "./api";
import {
  FEATURE_NAMES,
  KYB_LOOKS,
  MERCHANT_SORT_FIELDS,
  STAGE_LOOKS,
  optionName,
  type MerchantListQuery,
  type MerchantOptions,
  type MerchantSummary,
} from "./model";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The browser's filters, made safe the way the list's own query is. */
function readMerchantQuery(input: MerchantListQuery): MerchantListQuery {
  const clean = cleanListQuery(
    {
      sort: input.sort,
      search: input.search,
      filters: {
        stage: input.stage,
        kybStatus: input.kybStatus,
        countryCode: input.countryCode,
        fromDay: input.fromDay,
        toDay: input.toDay,
      },
    },
    {
      sort: Object.keys(MERCHANT_SORT_FIELDS),
      filters: ["stage", "kybStatus", "countryCode", "fromDay", "toDay"],
    }
  );
  const filters = clean.filters ?? {};
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  const day = (value: unknown) => (typeof value === "string" && DAY.test(value) ? value : undefined);
  return {
    sort: clean.sort,
    search: clean.search,
    stage: text(filters.stage),
    kybStatus: text(filters.kybStatus),
    countryCode: text(filters.countryCode),
    fromDay: day(filters.fromDay),
    toDay: day(filters.toDay),
  };
}

const features = (row: MerchantSummary) =>
  row.features
    .map(({ feature, status }) => {
      const name = FEATURE_NAMES[feature] ?? feature;
      return status === "ACTIVE" ? name : `${name} (inactive)`;
    })
    .join(", ");

export async function exportMerchantsAction(query: MerchantListQuery): Promise<ExportResult> {
  const session = await requireSession();
  if (
    !hasPermission(session.grants, PERMISSIONS.merchantView) ||
    !hasPermission(session.grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export merchants" };

  const filters = readMerchantQuery(query);
  const rows: MerchantSummary[] = [];
  let countries: MerchantOptions["countries"];
  try {
    countries = (await merchantsApi.options()).countries;
    for (let page = 1; ; page++) {
      const read = await merchantsApi.list({ ...filters, page, pageSize: EXPORT_PAGE_SIZE });
      if (read.totalItems > MAX_EXPORT_ROWS)
        return {
          success: false,
          error: `${read.totalItems} merchants match. Narrow the filters to ${MAX_EXPORT_ROWS} or fewer to export.`,
        };
      rows.push(...read.items);
      if (read.items.length === 0 || rows.length >= read.totalItems) break;
    }
  } catch {
    return { success: false, error: "Could not export merchants. Check the filters and try again." };
  }

  const columns: { label: string; value: (row: MerchantSummary) => unknown }[] = [
    { label: "Merchant", value: (row) => row.tradingName },
    { label: "Legal name", value: (row) => row.legalName },
    { label: "Registration number", value: (row) => row.registrationNumber },
    { label: "Stage", value: (row) => statusLook(STAGE_LOOKS, row.stage).label },
    { label: "KYB", value: (row) => statusLook(KYB_LOOKS, row.kybStatus).label },
    { label: "Features", value: features },
    { label: "Country", value: (row) => optionName(countries, row.countryCode) },
    { label: "Documents", value: (row) => row.documentCount },
    { label: "Captured", value: (row) => formatDate(row.createdAt) },
  ];

  return {
    success: true,
    filename: `merchants-${eatToday()}.csv`,
    content: toCsv(columns, rows),
  };
}
