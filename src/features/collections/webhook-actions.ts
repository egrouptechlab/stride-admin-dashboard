"use server";
/**
 * Merchant webhook actions (spec COL-05; contract → Merchant webhooks). Each checks the session and
 * its permission, then its input, before any API call. A resend keeps the webhook's idempotency key
 * and payload, so the merchant can de-duplicate.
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
import { WEBHOOK_SORT_FIELDS } from "./model";
import { createCollectionsApi } from "./api";
import type { WebhookListQuery, WebhookPage } from "./model";

const P = PERMISSIONS;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(Object.keys(WEBHOOK_SORT_FIELDS) as [keyof typeof WEBHOOK_SORT_FIELDS]),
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
  updatedAt: z.string().min(1),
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

const refresh = () => revalidatePath("/collections/webhooks", "layout");

export async function loadWebhooksPageAction(
  query: WebhookListQuery
): Promise<{ success: boolean; message: string; data: WebhookPage | null }> {
  if (!(await can(P.collectionView)))
    return { success: false, message: "You can't view merchant webhooks", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    return {
      success: true,
      message: "OK",
      data: await (await withSessionApi(createCollectionsApi)).webhooks(parsed.data),
    };
  } catch {
    return { success: false, message: "Could not load webhooks. Try again.", data: null };
  }
}

/** For the bulk confirmation: how many DEAD webhooks would go, and to which URL. */
export async function loadDeadSummaryAction(merchantId: number): Promise<{
  success: boolean;
  message: string;
  data: { count: number; webhookUrl: string | null } | null;
}> {
  if (!(await can(P.webhookBulkResend)))
    return { success: false, message: "Only a collections supervisor resends in bulk", data: null };
  if (!Number.isSafeInteger(merchantId) || merchantId < 1)
    return { success: false, message: "Invalid merchant", data: null };
  try {
    const data = await (await withSessionApi(createCollectionsApi)).deadWebhooks(merchantId);
    return data
      ? { success: true, message: "OK", data }
      : { success: false, message: "Merchant not found", data: null };
  } catch {
    return { success: false, message: "Could not count the dead webhooks. Try again.", data: null };
  }
}

export async function resendWebhookAction(input: unknown): Promise<ActionResult> {
  if (!(await can(P.webhookResend))) return actionResult(403, "You can't resend webhooks");
  const parsed = resendInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createCollectionsApi)
    ).resendWebhook(value.webhookId, value.updatedAt, value.idempotencyKey);
    if (reply.success) refresh();
    return apiActionResult(reply, {});
  } catch {
    return actionResult(500, "Could not resend the webhook. Try again.");
  }
}

export async function resendDeadWebhooksAction(input: unknown): Promise<ActionResult> {
  if (!(await can(P.webhookBulkResend)))
    return actionResult(403, "Only a collections supervisor resends in bulk");
  const parsed = bulkInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Nothing to resend");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createCollectionsApi)
    ).resendDeadWebhooks(value.merchantId, value.expectedCount, value.idempotencyKey);
    if (reply.success) refresh();
    return apiActionResult(reply, {});
  } catch {
    return actionResult(500, "Could not resend the webhooks. Try again.");
  }
}
