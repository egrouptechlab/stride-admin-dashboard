"use server";
/**
 * Payouts needing attention (spec PAY-04; contract → Payouts needing attention). Reading needs
 * `psp.payout.view`; status queries and retries need `psp.payout.status_query`, the version the
 * operator saw and an idempotency key. The BFF refuses a retry while an attempt is live.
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
import type { AttentionPage, AttentionQuery } from "./model";

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    reason: z.enum(["", "UNKNOWN", "STUCK", "RETRYABLE"]).optional(),
    providerId: z.number().int().positive().optional(),
  })
  .strict();

export async function loadAttentionPageAction(query: AttentionQuery): Promise<{
  success: boolean;
  message: string;
  data: AttentionPage | null;
}> {
  if (!(await can(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).attention(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load these payouts. Try again.", data: null };
  }
}

const actInput = z
  .object({
    publicId: z.string().regex(/^[0-9a-f-]{8,40}$/i),
    updatedAt: z.string().min(1),
    idempotencyKey: z.string().min(8),
  })
  .strict();

async function act(action: "status-query" | "retry", input: unknown): Promise<ActionResult> {
  if (!(await can(PERMISSIONS.payoutStatusQuery)))
    return actionResult(403, "Only the payout team runs status queries and retries");
  const parsed = actInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).act(action, value.publicId, { updated_at: value.updatedAt }, value.idempotencyKey);
    if (reply.success) revalidatePath("/payouts", "layout");
    return apiActionResult(reply, {});
  } catch {
    return actionResult(500, "Could not reach the payout service. Try again.");
  }
}

/** Ask the provider about the live attempt now. */
export async function statusQueryAction(input: unknown): Promise<ActionResult> {
  return act("status-query", input);
}

/** Send a payout again after a non-final failure (never while an attempt is live). */
export async function retryPayoutAction(input: unknown): Promise<ActionResult> {
  return act("retry", input);
}
