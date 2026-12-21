/**
 * What proposing a payment to a payee takes, shared by platform payments and department wallet
 * payments: Finance reads the same body for both. Not a Server Actions file: it holds the input
 * shape and the checks, and each action supplies its own permission, route and currency.
 */
import { z } from "zod";
import { parseWholeAmount } from "@/lib/money";
import {
  MAX_INVOICE_REFERENCE,
  MAX_NARRATION,
  MAX_PAYEE_NAME,
  MAX_PLATFORM_REFERENCE,
  validateDestination,
  type DestinationInput,
} from "./platform-payments";
import type { ProposePlatformPaymentBody } from "./platform-payments-api";

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = z.string().trim().max(100).optional();

/** The fields of a proposal; the caller adds `currency` (KES for platform payments, the wallet's own for a wallet). */
export const proposalShape = {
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
  narration: text(MAX_NARRATION),
  invoiceReference: z.string().trim().max(MAX_INVOICE_REFERENCE).optional(),
};

type ProposalValue = z.infer<z.ZodObject<typeof proposalShape>>;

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

export type ProposalBody =
  | { ok: true; body: Omit<ProposePlatformPaymentBody, "currency"> & { currency: string } }
  | { ok: false; fieldErrors: Record<string, string> };

/**
 * The amount and destination checked as Finance will, then the body to send. A payment moves
 * money: zero is refused here, as fractions are, before any call.
 */
export function buildProposalBody(value: ProposalValue, currency: string): ProposalBody {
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
  if (problem || whole === null)
    return { ok: false, fieldErrors: { amount: problem ?? "Check this field" } };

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
  if (!checked.ok) return { ok: false, fieldErrors: checked.fieldErrors };

  return {
    ok: true,
    body: {
      reference: value.reference,
      payeeName: value.payeeName,
      destinationType: value.destinationType,
      ...destinationFields(destination),
      payoutAccountId: value.payoutAccountId,
      payoutAccountIdentifier: value.payoutAccountIdentifier,
      amount: Number(whole),
      currency,
      narration: value.narration,
      ...(value.invoiceReference ? { invoiceReference: value.invoiceReference } : {}),
    },
  };
}
