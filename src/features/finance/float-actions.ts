"use server";
/**
 * FIN-07 float funding and sweeps (contract → Float funding and sweeps). One person in Finance
 * (`psp.float.fund`) records each transfer; the permission is checked before calling the BFF, and
 * each submission sends one idempotency key, so a double click posts once.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionResult, apiActionResult, type ActionResult } from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import { floatAmountProblem } from "./float";
import { createFloatApi } from "./float-api";

const FLOAT_PATH = "/finance/float";
const id = z.number().int().positive().refine(Number.isSafeInteger);
const text = z.string().max(1000);
const idempotencyKey = z.string().min(8).max(200);

async function canFund() {
  const { grants } = await requireSession();
  return hasPermission(grants, PERMISSIONS.floatFund);
}

/** The shared amount and text rules, as field errors (empty when fine). */
function problems(value: { amount: string; description: string; reference?: string }) {
  const errors: Record<string, string> = {};
  const amount = floatAmountProblem(value.amount);
  if (amount) errors.amount = amount;
  const description = value.description.trim();
  if (description.length < 3 || description.length > 255)
    errors.description = "Describe it in 3 to 255 characters";
  if (value.reference !== undefined) {
    const reference = value.reference.trim();
    if (reference.length < 3 || reference.length > 80)
      errors.reference = "Give the transfer reference, 3 to 80 characters";
  }
  return errors;
}
const refusedInput = (errors: Record<string, string>) =>
  actionResult(422, "Check the highlighted fields", undefined, errors);
const FIELDS = {
  amount: "amount",
  description: "description",
  reference: "reference",
  float_account_id: "floatAccountId",
  clearing_account_id: "clearingAccountId",
};

const fundInput = z
  .object({ floatAccountId: id, amount: text, reference: text, description: text, idempotencyKey })
  .strict();

/** Records money put into a funding account's float: Dr PAYOUT_FLOAT, Cr FLOAT_FUNDING. */
export async function fundFloatAction(input: unknown): Promise<ActionResult> {
  if (!(await canFund())) return actionResult(403, "Only Finance records float funding");
  const parsed = fundInput.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the funding and try again");
  const value = parsed.data;
  const errors = problems(value);
  if (Object.keys(errors).length) return refusedInput(errors);
  try {
    const reply = await (
      await withSessionApi(createFloatApi)
    ).fund(
      {
        float_account_id: value.floatAccountId,
        amount: parseWholeAmount(value.amount)!,
        reference: value.reference.trim(),
        description: value.description.trim(),
      },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath(FLOAT_PATH, "page");
    return apiActionResult(reply, FIELDS);
  } catch {
    return actionResult(500, "Could not record the funding. Try again.");
  }
}

const sweepInput = z
  .object({
    clearingAccountId: id,
    amount: text,
    reference: text,
    description: text,
    idempotencyKey,
  })
  .strict();

/** Starts a sweep from a paybill: Dr FLOAT_IN_TRANSIT, Cr its COLLECTION_CLEARING. */
export async function startSweepAction(input: unknown): Promise<ActionResult> {
  if (!(await canFund())) return actionResult(403, "Only Finance records sweeps");
  const parsed = sweepInput.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the sweep and try again");
  const value = parsed.data;
  const errors = problems(value);
  if (Object.keys(errors).length) return refusedInput(errors);
  try {
    const reply = await (
      await withSessionApi(createFloatApi)
    ).startSweep(
      {
        clearing_account_id: value.clearingAccountId,
        amount: parseWholeAmount(value.amount)!,
        reference: value.reference.trim(),
        description: value.description.trim(),
      },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath(FLOAT_PATH, "page");
    return apiActionResult(reply, FIELDS);
  } catch {
    return actionResult(500, "Could not start the sweep. Try again.");
  }
}

const completeInput = z
  .object({ sweepId: id, floatAccountId: id, amount: text, description: text, idempotencyKey })
  .strict();

/** Completes a sweep with what arrived: Dr PAYOUT_FLOAT, Cr FLOAT_IN_TRANSIT. */
export async function completeSweepAction(input: unknown): Promise<ActionResult> {
  if (!(await canFund())) return actionResult(403, "Only Finance records sweeps");
  const parsed = completeInput.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check the sweep and try again");
  const value = parsed.data;
  const errors = problems(value);
  if (Object.keys(errors).length) return refusedInput(errors);
  try {
    const reply = await (
      await withSessionApi(createFloatApi)
    ).completeSweep(
      value.sweepId,
      {
        float_account_id: value.floatAccountId,
        amount: parseWholeAmount(value.amount)!,
        description: value.description.trim(),
      },
      value.idempotencyKey
    );
    if (reply.success || reply.errorCode === "SWEEP_COMPLETED") revalidatePath(FLOAT_PATH, "page");
    return apiActionResult(reply, FIELDS);
  } catch {
    return actionResult(500, "Could not complete the sweep. Try again.");
  }
}
