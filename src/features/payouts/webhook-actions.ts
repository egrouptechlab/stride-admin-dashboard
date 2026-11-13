"use server";
/**
 * Payout webhook actions (PAY-10). Every read and write checks its server-side grant before using
 * the BFF; resend calls carry the opaque service version and an idempotency key.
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
import { PAYOUT_WEBHOOK_SORT_FIELDS } from "./model";
import type { DeadPayoutWebhookSummary, PayoutWebhookListQuery, PayoutWebhookPage } from "./model";

const P = PERMISSIONS;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(
          Object.keys(PAYOUT_WEBHOOK_SORT_FIELDS) as [keyof typeof PAYOUT_WEBHOOK_SORT_FIELDS]
        ),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    status: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    eventType: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    merchantId: z.number().int().positive().optional(),
    search: z.string().max(120).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();
const key = z.uuid("Refresh the page and try again");
const resendInput = z.object({
  webhookId: z.number().int().positive(),
  version: z.string().min(1),
  idempotencyKey: key,
});
const bulkInput = z.object({
  merchantId: z.number().int().positive(),
  expectedCount: z.number().int().min(1, "Nothing to resend"),
  idempotencyKey: key,
});

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

const refresh = () => revalidatePath("/payouts/webhooks", "layout");

export async function loadPayoutWebhooksPageAction(
  query: PayoutWebhookListQuery
): Promise<{ success: boolean; message: string; data: PayoutWebhookPage | null }> {
  if (!(await can(P.payoutView)))
    return { success: false, message: "You can't view payout webhooks", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    return {
      success: true,
      message: "OK",
      data: await (await withSessionApi(createPayoutsApi)).payoutWebhooks(parsed.data),
    };
  } catch {
    return { success: false, message: "Could not load payout webhooks. Try again.", data: null };
  }
}

export async function loadDeadPayoutWebhooksAction(merchantId: number): Promise<{
  success: boolean;
  message: string;
  data: DeadPayoutWebhookSummary | null;
}> {
  if (!(await can(P.payoutWebhookBulkResend)))
    return {
      success: false,
      message: "Only a payout approver resends webhooks in bulk",
      data: null,
    };
  if (!Number.isSafeInteger(merchantId) || merchantId < 1)
    return { success: false, message: "Invalid merchant", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).deadPayoutWebhooks(merchantId);
    return data
      ? { success: true, message: "OK", data }
      : { success: false, message: "Merchant not found", data: null };
  } catch {
    return {
      success: false,
      message: "Could not count the dead payout webhooks. Try again.",
      data: null,
    };
  }
}

export async function resendPayoutWebhookAction(input: unknown): Promise<ActionResult> {
  if (!(await can(P.payoutWebhookResend)))
    return actionResult(403, "You can't resend payout webhooks");
  const parsed = resendInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).resendPayoutWebhook(value.webhookId, value.version, value.idempotencyKey);
    if (reply.success || reply.errorCode === "STALE_VERSION") refresh();
    const result = apiActionResult(reply, {});
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not resend the payout webhook. Try again.");
  }
}

export async function resendDeadPayoutWebhooksAction(input: unknown): Promise<ActionResult> {
  if (!(await can(P.payoutWebhookBulkResend)))
    return actionResult(403, "Only a payout approver resends webhooks in bulk");
  const parsed = bulkInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Nothing to resend");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).resendDeadPayoutWebhooks(value.merchantId, value.expectedCount, value.idempotencyKey);
    if (reply.success) refresh();
    return apiActionResult(reply, {});
  } catch {
    return actionResult(500, "Could not resend the payout webhooks. Try again.");
  }
}
