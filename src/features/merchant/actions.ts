"use server";
/**
 * The merchant portal's own write: initiate a payout, straight through (no approval step).
 * finance-service holds the total on the caller's own balance, quotes it against payout-service,
 * and forwards it there; its answer is this payout's `payoutId` and starting `status`.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { sessionCan } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import {
  validateDestination,
  type DestinationInput,
  type PlatformDestinationType,
} from "@/features/finance/platform-payments";
import { submitMerchantPayout } from "./api";
import type { MerchantPayoutSubmitResult } from "./model";

const MAX_REFERENCE = 150;

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = z.string().trim().max(100).optional();

const METHOD_OF: Record<PlatformDestinationType, string> = {
  MPESA: "mpesa",
  TILL: "mpesa_till",
  PAYBILL: "mpesa_paybill",
  IM_ACCOUNT: "im_account",
  BANK: "pesalink",
};

const initiateInput = z.strictObject({
  merchantTransactionId: z.uuid(),
  reference: text(MAX_REFERENCE),
  destinationType: z.enum(["MPESA", "BANK", "PAYBILL", "TILL", "IM_ACCOUNT"]),
  phoneNumber: optionalText,
  bankCode: optionalText,
  bankAccountNumber: optionalText,
  bankAccountName: optionalText,
  shortCode: optionalText,
  accountReference: optionalText,
  payoutAccountIdentifier: text(40),
  amount: z.string(),
  currency: z.literal("KES"),
});

const invalid = (fieldErrors: Record<string, string>) =>
  actionResult(422, "Check the highlighted fields", undefined, fieldErrors);

/**
 * The body fields that name where the money goes: payout-service reads the destination from
 * `method` plus a flat `recipientIdentifier`/`recipientName`/`bankCode`/`accountReference`, never
 * from a `destinationType` of its own (that's an output of the finished payout, not an input).
 */
function destinationFields(destination: DestinationInput): Record<string, unknown> {
  switch (destination.type) {
    case "MPESA":
      return { recipientIdentifier: destination.phoneNumber };
    case "TILL":
      return { recipientIdentifier: destination.shortCode };
    case "PAYBILL":
      return {
        recipientIdentifier: destination.shortCode,
        accountReference: destination.accountReference.trim(),
      };
    case "IM_ACCOUNT":
      return {
        recipientIdentifier: destination.bankAccountNumber,
        recipientName: destination.bankAccountName,
      };
    case "BANK":
      return {
        bankCode: destination.bankCode,
        recipientIdentifier: destination.bankAccountNumber,
        recipientName: destination.bankAccountName,
      };
  }
}

function reply(
  result: Awaited<ReturnType<typeof submitMerchantPayout>>,
  success: (data: MerchantPayoutSubmitResult) => string
): ActionResult {
  if (result.ok) return actionResult(200, success(result.data));
  return actionResult(
    result.status,
    result.code ? `${result.message} (${result.code})` : result.message
  );
}

export async function initiateMerchantPayoutAction(input: unknown): Promise<ActionResult> {
  if (!(await sessionCan(PERMISSIONS.merchantPayoutCreate)))
    return actionResult(403, "You can't initiate payouts");
  const parsed = initiateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;

  const typed = value.amount.trim();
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

  const result = await submitMerchantPayout({
    merchantTransactionId: value.merchantTransactionId,
    reference: value.reference,
    method: METHOD_OF[value.destinationType],
    ...destinationFields(destination),
    payoutAccountIdentifier: value.payoutAccountIdentifier,
    amount: Number(whole),
    currency: value.currency,
  });
  if (result.ok) revalidatePath("/merchant/payouts");
  return reply(result, (data) => `Payout ${data.status === "SUCCESS" ? "sent" : "submitted"}.`);
}
