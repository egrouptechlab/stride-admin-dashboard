"use server";
/**
 * Platform payments: propose, approve and reject, through finance-service. The actor is always the
 * signed-in user (never an input); finance-service holds each payment for a second person and
 * refuses the proposer's own approval, which shows here in plain words with its code.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { requireSession, sessionCan } from "@/lib/auth/session-server";
import { COULD_NOT_SAVE, type RefundWrite } from "./refunds-api";
import {
  approvePlatformPayment,
  proposePlatformPayment,
  rejectPlatformPayment,
  platformPaymentsClient,
  type ProposePlatformPaymentBody,
} from "./platform-payments-api";
import {
  PLATFORM_PROPOSED_MESSAGE,
  PLATFORM_STATUS_LABELS,
  platformRefusalMessage,
} from "./platform-payments";
import { buildProposalBody, proposalShape } from "./platform-payment-proposal";

const proposeInput = z.strictObject({ ...proposalShape, currency: z.literal("KES") });
const approveInput = z.strictObject({ paymentId: z.uuid() });
const rejectInput = z.strictObject({
  paymentId: z.uuid(),
  reason: z.string().trim().min(3).max(200),
});

function reply<T>(result: RefundWrite<T>, success: (data: T) => string): ActionResult {
  if (result.ok) return actionResult(200, success(result.data));
  return actionResult(result.status, platformRefusalMessage(result.code, result.message));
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
    console.error("[platform-payments]", {
      kind: "unexpected",
      message: error instanceof Error ? error.message : String(error),
    });
    return actionResult(500, COULD_NOT_SAVE);
  }
}

export async function proposePlatformPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformPropose],
    "You can't propose platform payments",
    proposeInput,
    input,
    async (value, actorId) => {
      const proposal = buildProposalBody(value, value.currency);
      if (!proposal.ok)
        return actionResult(422, "Check the highlighted fields", undefined, proposal.fieldErrors);
      const result = await proposePlatformPayment(
        platformPaymentsClient(),
        actorId,
        proposal.body as ProposePlatformPaymentBody
      );
      if (result.ok) revalidatePath("/finance/platform-payments");
      return reply(result, () => PLATFORM_PROPOSED_MESSAGE);
    }
  );
}

function approvedMessage(status: string): string {
  if (status === "HELD") return "Payment sent. It completes when the provider confirms.";
  if (status === "REQUESTED") return "Payment requested. It completes when the provider confirms.";
  if (status === "REFUSED")
    return "Payout wouldn't send this payment, so nothing was taken from the float.";
  if (status === "FAILED")
    return "Payout couldn't send this payment. Nothing was taken from the float.";
  return PLATFORM_STATUS_LABELS[status] ?? status;
}

export async function approvePlatformPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove],
    "Only Finance approves platform payments",
    approveInput,
    input,
    async (value, actorId) => {
      const result = await approvePlatformPayment(
        platformPaymentsClient(),
        actorId,
        value.paymentId
      );
      if (result.ok) revalidatePath("/finance/platform-payments");
      // Payout's refusal and a failed send leave nothing for the queue to show as done: answer
      // them as a conflict so the dialog keeps the words and the queue reloads.
      if (result.ok && (result.data.status === "REFUSED" || result.data.status === "FAILED"))
        return actionResult(409, approvedMessage(result.data.status));
      return reply(result, (data) => approvedMessage(data.status));
    }
  );
}

export async function rejectPlatformPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformApprove, PERMISSIONS.platformPropose],
    "You can't decide platform payments",
    rejectInput,
    input,
    async (value, actorId) => {
      const result = await rejectPlatformPayment(
        platformPaymentsClient(),
        actorId,
        value.paymentId,
        value.reason
      );
      if (result.ok) revalidatePath("/finance/platform-payments");
      return reply(result, () => "Platform payment rejected.");
    }
  );
}
