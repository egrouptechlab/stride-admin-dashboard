"use server";
/**
 * Recording float funding and withdrawals through finance-service. The actor is always the
 * signed-in user (never an input). Finance posts the entry at once, with no second approver, so
 * the dialog confirms the amount first and the provider reference keeps a resubmit from posting twice.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { requireSession, sessionCan } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import { COULD_NOT_SAVE } from "./refunds-api";
import {
  floatClient,
  recordFloatMovement,
  recordSettlement,
  type FloatMovement,
} from "./float-api";
import { FLOAT_MOVEMENTS, SETTLEMENT, floatRefusalMessage, MAX_FLOAT_REFERENCE } from "./float";

const input = z.strictObject({
  movement: z.enum(["funding", "withdrawal"]),
  reference: z.string().trim().min(1).max(MAX_FLOAT_REFERENCE),
  payoutAccountId: z.number().int().positive(),
  amount: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export async function recordFloatMovementAction(raw: unknown): Promise<ActionResult> {
  if (!(await sessionCan(PERMISSIONS.floatFund)))
    return actionResult(403, "You can't record float movements");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;
  const typed = value.amount.trim();
  // Money moves: zero is refused here, as fractions are, before any call.
  const whole = parseWholeAmount(typed, { min: BigInt(1) });
  const problem = !typed
    ? "Required"
    : whole === null
      ? parseWholeAmount(typed) === "0"
        ? "Enter an amount of at least 1"
        : "Whole amounts only, e.g. 1,500"
      : whole.length > 13
        ? "Too large"
        : null;
  if (problem || whole === null)
    return actionResult(422, "Check the highlighted fields", undefined, {
      amount: problem ?? "Check this field",
    });
  try {
    const { user } = await requireSession();
    const result = await recordFloatMovement(
      floatClient(),
      user.id,
      value.movement as FloatMovement,
      {
        reference: value.reference,
        payoutAccountId: value.payoutAccountId,
        amount: whole,
        currency: value.currency,
      }
    );
    if (!result.ok)
      return actionResult(result.status, floatRefusalMessage(result.code, result.message));
    revalidatePath("/finance/float");
    revalidatePath("/finance/accounts");
    return actionResult(200, FLOAT_MOVEMENTS[value.movement].done);
  } catch (error) {
    // redirect(), notFound() and request-time bailouts are Next's to handle, not a failed save.
    unstable_rethrow(error);
    console.error("[float]", {
      kind: "unexpected",
      message: error instanceof Error ? error.message : String(error),
    });
    return actionResult(500, COULD_NOT_SAVE);
  }
}

const settlementInput = z.strictObject({
  reference: z.string().trim().min(1).max(MAX_FLOAT_REFERENCE),
  collectionAccountId: z.number().int().positive(),
  amount: z.string(),
  providerFee: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  destination: z.enum(["BANK", "PAYOUT_FLOAT"]),
  bankAccountRef: z.string().trim().max(60),
  payoutAccountId: z.number().int().nonnegative(),
});

/** An amount field's problem in words, or null when it parses; `min` is the smallest allowed. */
function amountProblem(
  text: string,
  min: bigint
): { whole: string | null; problem: string | null } {
  const typed = text.trim();
  const whole = parseWholeAmount(typed, { min });
  if (whole !== null) return { whole, problem: whole.length > 13 ? "Too large" : null };
  if (!typed) return { whole: null, problem: min > BigInt(0) ? "Required" : null };
  return {
    whole: null,
    problem:
      parseWholeAmount(typed) === "0"
        ? "Enter an amount of at least 1"
        : "Whole amounts only, e.g. 1,500",
  };
}

export async function recordSettlementAction(raw: unknown): Promise<ActionResult> {
  if (!(await sessionCan(PERMISSIONS.floatFund)))
    return actionResult(403, "You can't record settlements");
  const parsed = settlementInput.safeParse(raw);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;
  const amount = amountProblem(value.amount, BigInt(1));
  const fee = amountProblem(value.providerFee, BigInt(0));
  const errors: Record<string, string> = {};
  if (amount.problem || amount.whole === null) errors.amount = amount.problem ?? "Check this field";
  // An empty fee means none; anything typed must be a whole amount, zero included.
  if (value.providerFee.trim() && (fee.problem || fee.whole === null))
    errors.providerFee = fee.problem ?? "Check this field";
  if (value.destination === "BANK" && !value.bankAccountRef) errors.bankAccountRef = "Required";
  if (value.destination === "PAYOUT_FLOAT" && value.payoutAccountId === 0)
    errors.payoutAccountId = "Choose the float it went to";
  if (Object.keys(errors).length)
    return actionResult(422, "Check the highlighted fields", undefined, errors);
  try {
    const { user } = await requireSession();
    const common = {
      reference: value.reference,
      collectionAccountId: value.collectionAccountId,
      amount: amount.whole as string,
      ...(value.providerFee.trim() && fee.whole !== null ? { providerFee: fee.whole } : {}),
      currency: value.currency,
    };
    const result = await recordSettlement(
      floatClient(),
      user.id,
      value.destination === "BANK"
        ? { ...common, destination: "BANK", bankAccountRef: value.bankAccountRef }
        : { ...common, destination: "PAYOUT_FLOAT", payoutAccountId: value.payoutAccountId }
    );
    if (!result.ok)
      return actionResult(result.status, floatRefusalMessage(result.code, result.message));
    revalidatePath("/finance/float");
    revalidatePath("/finance/accounts");
    return actionResult(200, SETTLEMENT.done);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[float]", {
      kind: "unexpected",
      message: error instanceof Error ? error.message : String(error),
    });
    return actionResult(500, COULD_NOT_SAVE);
  }
}
