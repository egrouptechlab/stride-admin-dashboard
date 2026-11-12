"use server";
/**
 * Suspense queue actions (spec COL-04; contract → Suspense queue). Each checks the session and its
 * permission, then its input, before any API call; sends the form's idempotency key and the case's
 * version; and passes the services' refusals through as "plain words (code)". The BFF and the
 * collection service enforce every rule again.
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
import { SUSPENSE_SORT_FIELDS } from "./model";
import { createCollectionsApi, type SuspenseAction } from "./api";
import type { AllocationOption, SuspenseListQuery, SuspensePage } from "./model";

const P = PERMISSIONS;
const text = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters")
  .max(255, "Use at most 255 characters");
const base = {
  caseId: z.number().int().positive(),
  updatedAt: z.string().min(1),
  idempotencyKey: z.uuid("Refresh the page and try again"),
};
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(Object.keys(SUSPENSE_SORT_FIELDS) as [keyof typeof SUSPENSE_SORT_FIELDS]),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    status: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    reasonCode: z
      .string()
      .regex(/^[A-Z_]{0,40}$/)
      .optional(),
    paybillId: z.number().int().positive().optional(),
    overdue: z.boolean().optional(),
    search: z.string().max(120).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

async function can(code: string) {
  const session = await requireSession();
  return hasPermission(session.grants, code);
}

export async function loadSuspensePageAction(query: SuspenseListQuery): Promise<{
  success: boolean;
  message: string;
  data: SuspensePage | null;
}> {
  if (!(await can(P.collectionView)))
    return { success: false, message: "You can't view the suspense queue", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createCollectionsApi)).suspenseCases(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load the suspense queue. Try again.", data: null };
  }
}

export async function loadAllocationOptionsAction(
  caseId: number,
  search: string
): Promise<{ success: boolean; message: string; data: AllocationOption[] | null }> {
  if (!(await can(P.suspenseResolve)))
    return { success: false, message: "Only a collections supervisor allocates", data: null };
  if (!Number.isSafeInteger(caseId) || caseId < 1 || typeof search !== "string")
    return { success: false, message: "Invalid case", data: null };
  try {
    const api = await withSessionApi(createCollectionsApi);
    return {
      success: true,
      message: "OK",
      data: await api.allocationOptions(caseId, search.slice(0, 80)),
    };
  } catch {
    return { success: false, message: "Could not load merchant services. Try again.", data: null };
  }
}

/** Sends one case write and refreshes the queue and the case on success. */
async function act(
  code: string,
  refusal: string,
  schema: z.ZodType<{ caseId: number; updatedAt: string; idempotencyKey: string }>,
  input: unknown,
  action: SuspenseAction,
  body: (value: never) => Record<string, unknown>,
  fields: Record<string, string>
): Promise<ActionResult> {
  if (!(await can(code))) return actionResult(403, refusal);
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createCollectionsApi)
    ).actOnCase(
      value.caseId,
      action,
      { ...body(value as never), updated_at: value.updatedAt },
      value.idempotencyKey
    );
    if (reply.success) {
      revalidatePath("/collections/suspense");
      revalidatePath(`/collections/suspense/${value.caseId}`);
    }
    return apiActionResult(reply, fields);
  } catch {
    return actionResult(500, "Could not save this change. Try again.");
  }
}

const noteInput = z.object({ ...base, note: text });
const reasonInput = z.object({ ...base, reason: text });
const allocateInput = z.object({
  ...base,
  note: text,
  merchantServiceId: z.number({ error: "Choose a merchant service" }).int().positive(),
});

/** Agent: OPEN → IN_REVIEW, with a note of what they're doing. */
export async function takeCaseAction(input: unknown) {
  return act(
    P.suspenseWork,
    "You can't take suspense cases",
    noteInput,
    input,
    "take",
    (value: z.infer<typeof noteInput>) => ({ note: value.note }),
    { note: "note" }
  );
}

/** Supervisor: the payment goes to an eligible merchant service and the case closes. */
export async function allocateCaseAction(input: unknown) {
  return act(
    P.suspenseResolve,
    "Only a collections supervisor allocates",
    allocateInput,
    input,
    "allocate",
    (value: z.infer<typeof allocateInput>) => ({
      merchant_service_id: value.merchantServiceId,
      note: value.note,
    }),
    { note: "note", merchant_service_id: "merchantServiceId" }
  );
}

/** Supervisor: a refund payout to the customer; the case waits for it. */
export async function refundCaseAction(input: unknown) {
  return act(
    P.suspenseResolve,
    "Only a collections supervisor refunds",
    noteInput,
    input,
    "refund",
    (value: z.infer<typeof noteInput>) => ({ note: value.note }),
    { note: "note" }
  );
}

/** Supervisor: closes the case without moving the money, with a reason. */
export async function writeOffCaseAction(input: unknown) {
  return act(
    P.suspenseResolve,
    "Only a collections supervisor writes off",
    reasonInput,
    input,
    "write-off",
    (value: z.infer<typeof reasonInput>) => ({ reason: value.reason }),
    { reason: "reason" }
  );
}
