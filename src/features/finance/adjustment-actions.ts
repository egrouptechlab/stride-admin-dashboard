"use server";
/**
 * FIN-06 adjustments and reversals (contract → Adjustments and reversals). Adjustments are
 * maker-checker: preparing saves one, and only another person's approval posts it. Reversals post
 * at once. Every write checks the permission before calling the BFF and sends one idempotency key
 * per submission, so a double click posts once.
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
import {
  MAX_LINES,
  adjustmentBody,
  adjustmentProblems,
  type AdjustmentPage,
  type AdjustmentQuery,
  type EntryQuery,
  type EntryRow,
} from "./adjustments";
import { createAdjustmentsApi } from "./adjustments-api";
import { createFinanceApi } from "./api";
import { entryHref, type LedgerAccount, type Page } from "./model";

type Read<T> = Promise<{ success: boolean; message: string; data: T | null }>;

const ADJUSTMENTS_PATH = "/finance/adjustments";
const idempotencyKey = z.string().min(8).max(200);
const id = z.number().int().positive().refine(Number.isSafeInteger);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reason = z.string().trim().min(3).max(255);

async function canAdjust() {
  const { grants } = await requireSession();
  return hasPermission(grants, PERMISSIONS.ledgerAdjust);
}
async function canRead() {
  const { grants } = await requireSession();
  return hasPermission(grants, PERMISSIONS.ledgerView);
}
const refusedRead = { success: false, message: "You can't view the ledger", data: null } as const;

/** The BFF names fields as the editor does (`lines.N.debit` …), so its refusals land on them. */
const EDITOR_FIELDS: Record<string, string> = Object.fromEntries(
  [
    "currency",
    "description",
    "source_reference",
    "lines",
    ...Array.from({ length: MAX_LINES }, (_, index) =>
      ["account_id", "debit", "credit"].map((field) => `lines.${index}.${field}`)
    ).flat(),
  ].map((field) => [field, field])
);

const prepareInput = z
  .object({
    draft: z
      .object({
        currency: z.string().max(3),
        description: z.string().max(1000),
        source_reference: z.string().max(1000),
        lines: z
          .array(
            z
              .object({
                accountId: id.nullable(),
                debit: z.string().max(40),
                credit: z.string().max(40),
              })
              .strict()
          )
          .max(MAX_LINES + 1),
      })
      .strict(),
    idempotencyKey,
  })
  .strict();

/** Saves the adjustment waiting for another person in Finance; nothing is posted yet. */
export async function prepareAdjustmentAction(input: unknown): Promise<ActionResult> {
  if (!(await canAdjust())) return actionResult(403, "Only Finance prepares adjustments");
  const parsed = prepareInput.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the adjustment and try again");
  const { draft } = parsed.data;
  const problems = adjustmentProblems(draft);
  if (Object.keys(problems).length)
    return actionResult(422, "Check the highlighted fields", undefined, problems);
  try {
    const reply = await (
      await withSessionApi(createAdjustmentsApi)
    ).prepare(adjustmentBody(draft)!, parsed.data.idempotencyKey);
    if (reply.success) revalidatePath(ADJUSTMENTS_PATH, "layout");
    return apiActionResult(reply, EDITOR_FIELDS);
  } catch {
    return actionResult(500, "Could not save the adjustment. Try again.");
  }
}

const decideInput = z
  .object({
    adjustmentId: id,
    decision: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().max(1000).optional(),
    updatedAt: z.string().min(1).max(40),
    idempotencyKey,
  })
  .strict();

/** Approve (posts the entry) or reject (with a reason). Nobody decides their own; the BFF refuses. */
export async function decideAdjustmentAction(input: unknown): Promise<ActionResult> {
  if (!(await canAdjust())) return actionResult(403, "Only Finance approves adjustments");
  const parsed = decideInput.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the decision and try again");
  const value = parsed.data;
  const why = value.reason?.trim() ?? "";
  if (value.decision === "REJECTED" && (why.length < 3 || why.length > 255))
    return actionResult(422, "Give a reason", undefined, {
      reason: "Give a reason of 3 to 255 characters",
    });
  try {
    const reply = await (
      await withSessionApi(createAdjustmentsApi)
    ).decide(
      value.adjustmentId,
      {
        decision: value.decision,
        ...(value.decision === "REJECTED" ? { reason: why } : {}),
        updated_at: value.updatedAt,
      },
      value.idempotencyKey
    );
    if (reply.success || reply.errorCode === "STALE_VERSION")
      revalidatePath(ADJUSTMENTS_PATH, "layout");
    const result = apiActionResult(reply, { reason: "reason" });
    return reply.errorCode === "STALE_VERSION"
      ? { ...result, message: `${result.message} (STALE_VERSION)` }
      : result;
  } catch {
    return actionResult(500, "Could not record the decision. Try again.");
  }
}

const reverseInput = z.object({ entryId: id, reason, idempotencyKey }).strict();

/** Posts the entry's mirror image; the result's id is the reversal entry. */
export async function reverseEntryAction(input: unknown): Promise<ActionResult> {
  if (!(await canAdjust())) return actionResult(403, "Only Finance reverses entries");
  const parsed = reverseInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason of 3 to 255 characters");
  const value = parsed.data;
  try {
    const { reply, reversal } = await (
      await withSessionApi(createAdjustmentsApi)
    ).reverse(value.entryId, value.reason, value.idempotencyKey);
    if (!reversal) return apiActionResult(reply, { reason: "reason" });
    revalidatePath(entryHref(value.entryId), "page");
    revalidatePath(ADJUSTMENTS_PATH, "layout");
    return actionResult(reply.resultCode, `Reversed by LE-${reversal.id}`, reversal.id);
  } catch {
    return actionResult(500, "Could not reverse the entry. Try again.");
  }
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    status: z.enum(["PENDING_APPROVAL", "POSTED", "REJECTED"]).optional(),
    fromDay: day.optional(),
    toDay: day.optional(),
  })
  .strict();

export async function loadAdjustmentsPageAction(query: AdjustmentQuery): Read<AdjustmentPage> {
  if (!(await canRead())) return refusedRead;
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createAdjustmentsApi)).adjustments(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load adjustments. Try again.", data: null };
  }
}

export async function loadReversalsPageAction(query: EntryQuery): Read<Page<EntryRow>> {
  if (!(await canRead())) return refusedRead;
  const parsed = listQuery.omit({ status: true }).safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createAdjustmentsApi)).reversals(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return { success: false, message: "Could not load reversals. Try again.", data: null };
  }
}

const accountsQuery = z
  .object({ currency: z.string().regex(/^[A-Z]{3}$/), search: z.string().max(120).optional() })
  .strict();

/** The editor's account picker: ACTIVE accounts in the entry's currency, by name (first 100). */
export async function loadAdjustmentAccountsAction(query: {
  currency: string;
  search?: string;
}): Read<LedgerAccount[]> {
  if (!(await canRead())) return refusedRead;
  const parsed = accountsQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Choose a currency", data: null };
  try {
    const page = await (
      await withSessionApi(createFinanceApi)
    ).accounts({
      currency: parsed.data.currency,
      status: "ACTIVE",
      search: parsed.data.search?.trim() || undefined,
      pageSize: 100,
    });
    return { success: true, message: "OK", data: page.items };
  } catch {
    return { success: false, message: "Could not load ledger accounts. Try again.", data: null };
  }
}
