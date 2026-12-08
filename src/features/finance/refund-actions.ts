"use server";
/**
 * Ops refunds: propose, approve and reject, through finance-service. The actor is always the
 * signed-in user (never an input); finance-service holds each refund for a second person and
 * refuses the proposer's own approval, which shows here in plain words with its code.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { requireSession, sessionCan } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import {
  approveRefund,
  proposeRefund,
  refundsClient,
  rejectRefund,
  COULD_NOT_SAVE,
  type RefundWrite,
} from "./refunds-api";
import { REFUND_PROPOSED_MESSAGE, REFUND_STATUS_LABELS, refundRefusalMessage } from "./refunds";

const proposeInput = z.strictObject({
  receiptId: z.uuid(),
  amount: z.string(),
  reason: z.string().trim().min(1).max(200),
});
const approveInput = z.strictObject({ refundId: z.uuid() });
const rejectInput = z.strictObject({
  refundId: z.uuid(),
  reason: z.string().trim().min(3).max(200),
});

function reply<T>(result: RefundWrite<T>, success: (data: T) => string): ActionResult {
  if (result.ok) return actionResult(200, success(result.data));
  return actionResult(result.status, refundRefusalMessage(result.code, result.message));
}

/** Permission, then the input; `run` sees parsed input and the signed-in user as the actor. */
async function guarded<S extends z.ZodType>(
  allowed: readonly string[],
  refusal: string,
  schema: S,
  input: unknown,
  run: (value: z.output<S>, actorId: number) => Promise<ActionResult>
): Promise<ActionResult> {
  if (!(await sessionCan(...allowed))) return actionResult(403, refusal);
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  try {
    const { user } = await requireSession();
    return await run(parsed.data, user.id);
  } catch (error) {
    // redirect(), notFound() and request-time bailouts are Next's to handle, not a failed save.
    unstable_rethrow(error);
    console.error("[refunds]", {
      kind: "unexpected",
      message: error instanceof Error ? error.message : String(error),
    });
    return actionResult(500, COULD_NOT_SAVE);
  }
}

export async function proposeRefundAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.refundPropose],
    "You can't propose refunds",
    proposeInput,
    input,
    async (value, actorId) => {
      const typed = value.amount.trim();
      // A refund moves money: zero is refused here, as fractions are, before any call.
      const whole = parseWholeAmount(typed, { min: BigInt(1) });
      const problem = !typed
        ? "Required"
        : whole === null
          ? parseWholeAmount(typed) === "0"
            ? "Enter an amount of at least 1"
            : "Whole amounts only, e.g. 1,500"
          : whole.length > 15
            ? "Too large"
            : null;
      if (problem || whole === null)
        return actionResult(422, "Check the highlighted fields", undefined, {
          amount: problem ?? "Check this field",
        });
      const result = await proposeRefund(refundsClient(), actorId, {
        receiptId: value.receiptId,
        amount: whole,
        reason: value.reason,
      });
      if (result.ok) {
        revalidatePath("/finance/refunds");
        revalidatePath(`/collections/payments/${value.receiptId}`);
      }
      return reply(result, () => REFUND_PROPOSED_MESSAGE);
    }
  );
}

function approvedMessage(status: string): string {
  if (status === "HELD") return "Refund sent. It completes when the provider confirms.";
  if (status === "REFUSED")
    return "Payout wouldn't send this refund, so nothing was taken from the merchant.";
  if (status === "FAILED")
    return "Payout couldn't send this refund. Nothing was taken from the merchant.";
  if (status === "REQUESTED") return "Refund requested. It completes when the provider confirms.";
  return REFUND_STATUS_LABELS[status] ?? status;
}

export async function approveRefundAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.refundApprove],
    "Only Finance approves refunds",
    approveInput,
    input,
    async (value, actorId) => {
      const result = await approveRefund(refundsClient(), actorId, value.refundId);
      if (result.ok) revalidatePath("/finance/refunds");
      // Payout's refusal and a failed send leave nothing for the queue to show as done: answer
      // them as a conflict so the dialog keeps the words and the queue reloads.
      if (result.ok && (result.data.status === "REFUSED" || result.data.status === "FAILED"))
        return actionResult(409, approvedMessage(result.data.status));
      return reply(result, (data) => approvedMessage(data.status));
    }
  );
}

export async function rejectRefundAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.refundApprove, PERMISSIONS.refundPropose],
    "You can't decide refunds",
    rejectInput,
    input,
    async (value, actorId) => {
      const result = await rejectRefund(refundsClient(), actorId, value.refundId, value.reason);
      if (result.ok) revalidatePath("/finance/refunds");
      return reply(result, () => "Refund rejected.");
    }
  );
}
