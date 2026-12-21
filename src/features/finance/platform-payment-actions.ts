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
import { parseWholeAmount } from "@/lib/money";
import { COULD_NOT_SAVE, type RefundWrite } from "./refunds-api";
import {
  approvePlatformPayment,
  proposePlatformPayment,
  rejectPlatformPayment,
  platformPaymentsClient,
  type ProposePlatformPaymentBody,
} from "./platform-payments-api";
import {
  MAX_INVOICE_REFERENCE,
  MAX_NARRATION,
  MAX_PAYEE_NAME,
  MAX_PLATFORM_REFERENCE,
  PLATFORM_PROPOSED_MESSAGE,
  PLATFORM_STATUS_LABELS,
  validateDestination,
  type DestinationInput,
  platformRefusalMessage,
} from "./platform-payments";

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = z.string().trim().max(100).optional();

const proposeInput = z.strictObject({
  reference: z.string().min(1).max(MAX_PLATFORM_REFERENCE),
  payeeName: text(MAX_PAYEE_NAME),
  destinationType: z.enum(["MPESA", "BANK", "PAYBILL", "TILL", "IM_ACCOUNT"]),
  phoneNumber: optionalText,
  bankCode: optionalText,
  bankAccountNumber: optionalText,
  bankAccountName: optionalText,
  shortCode: optionalText,
  accountReference: optionalText,
  payoutAccountId: z.number().int().positive(),
  payoutAccountIdentifier: text(40),
  amount: z.string(),
  currency: z.literal("KES"),
  narration: text(MAX_NARRATION),
  invoiceReference: z.string().trim().max(MAX_INVOICE_REFERENCE).optional(),
});
const approveInput = z.strictObject({ paymentId: z.uuid() });
const rejectInput = z.strictObject({
  paymentId: z.uuid(),
  reason: z.string().trim().min(3).max(200),
});

/** The body fields that name where the money goes, for the destination's own type only. */
function destinationFields(destination: DestinationInput): Partial<ProposePlatformPaymentBody> {
  switch (destination.type) {
    case "MPESA":
      return { phoneNumber: destination.phoneNumber };
    case "BANK":
      return {
        bankCode: destination.bankCode,
        bankAccountNumber: destination.bankAccountNumber,
        bankAccountName: destination.bankAccountName,
      };
    case "IM_ACCOUNT":
      return {
        bankAccountNumber: destination.bankAccountNumber,
        bankAccountName: destination.bankAccountName,
      };
    case "TILL":
      return { shortCode: destination.shortCode };
    case "PAYBILL":
      return {
        shortCode: destination.shortCode,
        accountReference: destination.accountReference.trim(),
      };
  }
}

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

const invalid = (fieldErrors: Record<string, string>) =>
  actionResult(422, "Check the highlighted fields", undefined, fieldErrors);

export async function proposePlatformPaymentAction(input: unknown): Promise<ActionResult> {
  return guarded(
    [PERMISSIONS.platformPropose],
    "You can't propose platform payments",
    proposeInput,
    input,
    async (value, actorId) => {
      const typed = value.amount.trim();
      // A payment moves money: zero is refused here, as fractions are, before any call.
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
      if (problem || whole === null) return invalid({ amount: problem ?? "Check this field" });

      const bankFields = {
        bankCode: value.bankCode ?? "",
        bankAccountNumber: value.bankAccountNumber ?? "",
        bankAccountName: value.bankAccountName ?? "",
      };
      const destination = {
        MPESA: { type: "MPESA", phoneNumber: value.phoneNumber ?? "" },
        BANK: { type: "BANK", ...bankFields },
        IM_ACCOUNT: {
          type: "IM_ACCOUNT",
          bankAccountNumber: bankFields.bankAccountNumber,
          bankAccountName: bankFields.bankAccountName,
        },
        TILL: { type: "TILL", shortCode: value.shortCode ?? "" },
        PAYBILL: {
          type: "PAYBILL",
          shortCode: value.shortCode ?? "",
          accountReference: value.accountReference ?? "",
        },
      }[value.destinationType] as DestinationInput;
      const checked = validateDestination(destination, whole);
      if (!checked.ok) return invalid(checked.fieldErrors);

      const body: ProposePlatformPaymentBody = {
        reference: value.reference,
        payeeName: value.payeeName,
        destinationType: value.destinationType,
        ...destinationFields(destination),
        payoutAccountId: value.payoutAccountId,
        payoutAccountIdentifier: value.payoutAccountIdentifier,
        amount: Number(whole),
        currency: value.currency,
        narration: value.narration,
        ...(value.invoiceReference ? { invoiceReference: value.invoiceReference } : {}),
      };
      const result = await proposePlatformPayment(platformPaymentsClient(), actorId, body);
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
