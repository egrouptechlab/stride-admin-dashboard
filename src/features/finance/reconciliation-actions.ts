"use server";
/** Reconciliation reads (spec FIN-04; contract → Reconciliation): read-only, ledger viewers. */
import { z } from "zod";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createFinanceApi } from "./api";
import {
  RECONCILIATION_CHECKS,
  type BreakPage,
  type BreakQuery,
  type ReconciliationQuery,
  type ReconciliationSummary,
} from "./reconciliation";

type Read<T> = Promise<{ success: boolean; message: string; data: T | null }>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const period = { fromDay: day, toDay: day };
const ordered = (value: { fromDay: string; toDay: string }) => value.toDay >= value.fromDay;
const summaryQuery = z.object(period).strict().refine(ordered);
const breakQuery = z
  .object({
    ...period,
    check: z.enum(RECONCILIATION_CHECKS),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .strict()
  .refine(ordered);

const refused = { success: false, message: "You can't view the ledger", data: null } as const;
const badPeriod = {
  success: false,
  message: "Choose a period: first day, then last day",
  data: null,
} as const;

async function canView() {
  const { grants } = await requireSession();
  return hasPermission(grants, PERMISSIONS.ledgerView);
}

export async function loadReconciliationAction(
  query: ReconciliationQuery
): Read<ReconciliationSummary> {
  if (!(await canView())) return refused;
  const parsed = summaryQuery.safeParse(query);
  if (!parsed.success) return badPeriod;
  try {
    const data = await (await withSessionApi(createFinanceApi)).reconciliation(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not run the checks. Try again.", data: null };
  }
}

export async function loadBreaksAction(query: BreakQuery): Read<BreakPage> {
  if (!(await canView())) return refused;
  const parsed = breakQuery.safeParse(query);
  if (!parsed.success) return badPeriod;
  try {
    const data = await (await withSessionApi(createFinanceApi)).breaks(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load the breaks. Try again.", data: null };
  }
}
