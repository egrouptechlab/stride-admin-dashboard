"use server";
/**
 * Revenue and costs (spec FIN-08; contract → Revenue and costs): ledger viewers read the report;
 * exporting it as CSV needs `psp.report.view` (brief 04 → Exports). Both are read-only.
 */
import { z } from "zod";
import type { ExportResult } from "@/components/ui/export-button";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createFinanceApi } from "./api";
import {
  MAX_DAYS,
  isRevenuePeriod,
  revenueCsv,
  type RevenueQuery,
  type RevenueReport,
} from "./revenue";

type Read<T> = Promise<{ success: boolean; message: string; data: T | null }>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const periodInput = z
  .object({ fromDay: day, toDay: day })
  .strict()
  .refine((value) => isRevenuePeriod(value.fromDay, value.toDay));
const BAD_PERIOD = `Choose a period: first day, then last day, at most ${MAX_DAYS} days`;

export async function loadRevenueAction(query: RevenueQuery): Read<RevenueReport> {
  const { grants } = await requireSession();
  if (!hasPermission(grants, PERMISSIONS.ledgerView))
    return { success: false, message: "You can't view the ledger", data: null };
  const parsed = periodInput.safeParse(query);
  if (!parsed.success) return { success: false, message: BAD_PERIOD, data: null };
  try {
    const data = await (await withSessionApi(createFinanceApi)).revenue(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load revenue and costs. Try again.", data: null };
  }
}

/** The report's three tables as CSV, built from the BFF's rows for the period shown. */
export async function exportRevenueAction(query: RevenueQuery): Promise<ExportResult> {
  const { grants } = await requireSession();
  if (
    !hasPermission(grants, PERMISSIONS.ledgerView) ||
    !hasPermission(grants, PERMISSIONS.reportView)
  )
    return { success: false, error: "You can't export reports" };
  const parsed = periodInput.safeParse(query);
  if (!parsed.success) return { success: false, error: BAD_PERIOD };
  try {
    const report = await (await withSessionApi(createFinanceApi)).revenue(parsed.data);
    return {
      success: true,
      filename: `revenue-and-costs-${parsed.data.fromDay}-to-${parsed.data.toDay}.csv`,
      content: revenueCsv(report),
    };
  } catch {
    return { success: false, error: "Could not export revenue and costs. Try again." };
  }
}
