"use server";
/** The collections dashboard (spec COL-08; contract → Collections dashboard): read-only. */
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createCollectionsApi } from "./api";
import type { CollectionsDashboard } from "./model";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function loadDashboardAction(period: {
  fromDay: string;
  toDay: string;
}): Promise<{ success: boolean; message: string; data: CollectionsDashboard | null }> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView))
    return { success: false, message: "You can't view the collections dashboard", data: null };
  const { fromDay, toDay } = period ?? {};
  if (
    typeof fromDay !== "string" ||
    typeof toDay !== "string" ||
    !DAY.test(fromDay) ||
    !DAY.test(toDay) ||
    toDay < fromDay
  )
    return { success: false, message: "Choose a period: first day, then last day", data: null };
  try {
    const data = await (await withSessionApi(createCollectionsApi)).dashboard(fromDay, toDay);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load the dashboard. Try again.", data: null };
  }
}
