"use server";
/**
 * Payout reads (spec PAY-01; contract → Payouts). Each checks the session and `psp.payout.view`,
 * and validates its input, before any API call; the BFF checks again.
 */
import { z } from "zod";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createPayoutsApi } from "./api";
import {
  DESTINATION_TYPE_LABELS,
  ORIGIN_LABELS,
  PAYOUT_SORT_FIELDS,
  PURPOSE_LABELS,
  RAIL_LABELS,
  type PayoutDetail,
  type PayoutListQuery,
  type PayoutPage,
} from "./model";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.number().int().positive().optional();
const oneOf = <T extends Record<string, string>>(labels: T) =>
  z.enum(["", ...Object.keys(labels)] as [string, ...string[]]).optional();

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(Object.keys(PAYOUT_SORT_FIELDS) as [keyof typeof PAYOUT_SORT_FIELDS]),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    status: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    merchantId: id,
    rail: oneOf(RAIL_LABELS),
    destinationType: oneOf(DESTINATION_TYPE_LABELS),
    originSystem: oneOf(ORIGIN_LABELS),
    purpose: oneOf(PURPOSE_LABELS),
    providerId: id,
    batchId: id,
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    failureCode: z
      .string()
      .regex(/^[A-Z0-9_]{1,40}$/)
      .optional(),
    search: z.string().max(120).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

const refused = { success: false, message: "You can't view payouts", data: null } as const;

async function canView() {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.payoutView);
}

export async function loadPayoutsPageAction(query: PayoutListQuery): Promise<{
  success: boolean;
  message: string;
  data: PayoutPage | null;
}> {
  if (!(await canView())) return refused;
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (
      await withSessionApi(createPayoutsApi)
    ).payouts(parsed.data as PayoutListQuery);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load payouts. Try again.", data: null };
  }
}

/** One payout; `data: null` with success when it doesn't exist. */
export async function loadPayoutAction(publicId: string): Promise<{
  success: boolean;
  message: string;
  data: PayoutDetail | null;
}> {
  if (!(await canView())) return refused;
  if (!/^[0-9a-f-]{8,40}$/i.test(publicId))
    return { success: true, message: "Not found", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).payout(publicId);
    return { success: true, message: data ? "OK" : "Not found", data };
  } catch {
    return { success: false, message: "Could not load the payout. Try again.", data: null };
  }
}
