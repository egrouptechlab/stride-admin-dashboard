"use server";
/** The Payouts overview's live figures for another period: read-only. */
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { readLivePayouts, type LivePayouts } from "./live";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function loadLivePayoutsAction(period: {
  fromDay: string;
  toDay: string;
}): Promise<{ success: boolean; message: string; data: LivePayouts | null }> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView))
    return { success: false, message: "You can't view payouts", data: null };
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
    return { success: true, message: "OK", data: await readLivePayouts(fromDay, toDay) };
  } catch {
    return { success: false, message: "Could not reach payout-service. Try again.", data: null };
  }
}
