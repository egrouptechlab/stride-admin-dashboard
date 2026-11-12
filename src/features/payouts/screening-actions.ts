"use server";
/**
 * Screening review (spec PAY-05; contract → Screening review). Reading needs `psp.payout.view`;
 * closing a result needs `psp.screening.review` and a note (decided 2026-11-12). The BFF refuses the
 * payout's maker (four eyes) and a result already closed.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createPayoutsApi } from "./api";
import type { ScreeningPage, ScreeningQuery } from "./model";

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    state: z.enum(["OPEN", "CLOSED"]),
    screeningType: z
      .string()
      .regex(/^[A-Z_]{0,30}$/)
      .optional(),
  })
  .strict();

export async function loadScreeningPageAction(query: ScreeningQuery): Promise<{
  success: boolean;
  message: string;
  data: ScreeningPage | null;
}> {
  if (!(await can(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).screening(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load screening results. Try again.", data: null };
  }
}

const reviewInput = z
  .object({
    id: z.number().int().positive(),
    outcome: z.enum(["FALSE_POSITIVE", "CONFIRMED_HIT"]),
    note: z
      .string()
      .trim()
      .min(3, "Say why (3 to 255 characters)")
      .max(255, "Say why (3 to 255 characters)"),
    idempotencyKey: z.string().min(8),
  })
  .strict();

/** Close one screening result as a false positive or a confirmed hit. */
export async function reviewScreeningAction(input: unknown): Promise<ActionResult> {
  if (!(await can(PERMISSIONS.screeningReview)))
    return actionResult(403, "Only a payout approver closes screening results");
  const parsed = reviewInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the review");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).review(value.id, { outcome: value.outcome, note: value.note }, value.idempotencyKey);
    if (reply.success) revalidatePath("/payouts", "layout");
    return apiActionResult(reply, { note: "note" });
  } catch {
    return actionResult(500, "Could not save the review. Try again.");
  }
}
