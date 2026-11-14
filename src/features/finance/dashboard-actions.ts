"use server";
/** The finance dashboard (spec FIN-09; contract → Finance dashboard): read-only, `psp.ledger.view`. */
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import type { FinanceDashboard } from "./dashboard";
import { createFinanceDashboardApi } from "./dashboard-api";
import { isRevenuePeriod } from "./revenue";

export async function loadFinanceDashboardAction(period: {
  fromDay: string;
  toDay: string;
}): Promise<{ success: boolean; message: string; data: FinanceDashboard | null }> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView))
    return { success: false, message: "You can't view the finance dashboard", data: null };
  const { fromDay, toDay } = period ?? {};
  // The revenue figures are FIN-08's, so the period follows its rule: 1 to 366 EAT days.
  if (typeof fromDay !== "string" || typeof toDay !== "string" || !isRevenuePeriod(fromDay, toDay))
    return { success: false, message: "Choose a period of 1 to 366 days", data: null };
  try {
    const data = await (await withSessionApi(createFinanceDashboardApi)).dashboard(fromDay, toDay);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load the dashboard. Try again.", data: null };
  }
}
