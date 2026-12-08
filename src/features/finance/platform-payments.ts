/**
 * A platform payment as finance-service holds it, and the words the portal shows for its statuses,
 * destinations and refusals. Client-safe: nothing here reads the session or calls a service.
 */
import { payoutAccountIdOf } from "./float";
import { REFUND_STATUS_LABELS } from "./refunds";

export type PlatformDestinationType = "MPESA" | "BANK" | "PAYBILL" | "TILL" | "IM_ACCOUNT";

export type PlatformPayment = {
  paymentId: string;
  reference: string;
  payeeName: string;
  destinationType: PlatformDestinationType;
  phoneNumber: string | null;
  bankCode: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  shortCode: string | null;
  accountReference: string | null;
  payoutAccountId: number;
  payoutAccountIdentifier: string | null;
  /** A decimal string; whole units. */
  amount: string;
  currency: string;
  narration: string;
  invoiceReference: string | null;
  status: string;
  proposedBy: number | null;
  approvedBy: number | null;
  rejectedBy: number | null;
  rejectionReason: string | null;
  failureCode: string | null;
  createdAt: string;
};

export const PLATFORM_PAYMENT_STATUSES = [
  "PENDING_APPROVAL",
  "REJECTED",
  "REQUESTED",
  "REFUSED",
  "HELD",
  "SUCCEEDED",
  "FAILED",
] as const;

/** The refund words where a status means the same; a payment to a payee is "Paid", not "Refunded". */
export const PLATFORM_STATUS_LABELS: Readonly<Record<string, string>> = {
  ...REFUND_STATUS_LABELS,
  SUCCEEDED: "Paid",
};

export const MAX_PLATFORM_REFERENCE = 150;
export const MAX_PAYEE_NAME = 100;
export const MAX_NARRATION = 200;
export const MAX_INVOICE_REFERENCE = 100;

/** What the portal says once a payment is proposed; the propose action and its dialog share it. */
export const PLATFORM_PROPOSED_MESSAGE =
  "Platform payment proposed. Another person in Finance must approve it.";

const REFUSALS: Readonly<Record<string, string>> = {
  SAME_ACTOR: "You proposed this payment; another person must approve it.",
  PLATFORM_PAYMENT_NOT_PENDING: "This payment was already approved or rejected. Refresh to see it.",
  CONFLICTING_REPLAY:
    "A different payment was already proposed with this reference. Close this and start again.",
  INSUFFICIENT_FLOAT:
    "The payout float doesn't have enough free to cover this payment and the provider's fee.",
  INSUFFICIENT_PLATFORM_FUNDS: "Stride's own money doesn't cover this.",
  QUOTE_REFUSED: "The provider wouldn't quote this payment.",
  PAYOUT_UNAVAILABLE: "Payout didn't answer. Try again shortly.",
  ACTOR_REQUIRED: "Finance didn't receive who you are.",
};

/** A refusal in plain words followed by its code; an unknown code keeps the service's message. */
export function platformRefusalMessage(code: string | undefined, fallback: string): string {
  const words = code ? REFUSALS[code] : undefined;
  if (words) return `${words} (${code})`;
  return code ? `${fallback} (${code})` : fallback;
}

const hidden = (text: string, keep: number) =>
  `${"•".repeat(Math.max(text.length - keep, 0))}${text.slice(-keep)}`;

/** The destination for a list: a phone, till or paybill number's last 3 digits, a bank account's last 4. */
export function maskDestination(payment: PlatformPayment): string {
  if (payment.destinationType === "MPESA") return `M-Pesa ${hidden(payment.phoneNumber ?? "", 3)}`;
  if (payment.destinationType === "IM_ACCOUNT")
    return `I&M ${hidden(payment.bankAccountNumber ?? "", 4)}`;
  if (payment.destinationType === "TILL") return `Till ${hidden(payment.shortCode ?? "", 3)}`;
  if (payment.destinationType === "PAYBILL")
    return `Paybill ${hidden(payment.shortCode ?? "", 3)} · ${payment.accountReference ?? ""}`;
  return `Bank ${payment.bankCode ?? ""} ${hidden(payment.bankAccountNumber ?? "", 4)}`;
}

/** The whole destination, for the approval: what Finance will pay. */
export function destinationLines(payment: PlatformPayment): [string, string][] {
  if (payment.destinationType === "MPESA") return [["M-Pesa number", payment.phoneNumber ?? ""]];
  if (payment.destinationType === "IM_ACCOUNT")
    return [
      ["I&M account number", payment.bankAccountNumber ?? ""],
      ["Account name", payment.bankAccountName ?? ""],
    ];
  if (payment.destinationType === "TILL") return [["Till number", payment.shortCode ?? ""]];
  if (payment.destinationType === "PAYBILL")
    return [
      ["Paybill number", payment.shortCode ?? ""],
      ["Account reference", payment.accountReference ?? ""],
    ];
  return [
    ["Bank code", payment.bankCode ?? ""],
    ["Account number", payment.bankAccountNumber ?? ""],
    ["Account name", payment.bankAccountName ?? ""],
  ];
}

export type DestinationInput =
  | { type: "MPESA"; phoneNumber: string }
  | { type: "BANK"; bankCode: string; bankAccountNumber: string; bankAccountName: string }
  | { type: "IM_ACCOUNT"; bankAccountNumber: string; bankAccountName: string }
  | { type: "TILL"; shortCode: string }
  | { type: "PAYBILL"; shortCode: string; accountReference: string };

const MPESA_NUMBER = /^254[71]\d{8}$/;
const SHORT_CODE = /^\d{4,10}$/;
/** Finance's limit on what a paybill payment pays into. */
export const MAX_ACCOUNT_REFERENCE = 40;

/** Finance's format rules, checked first so a typo never costs a round trip. */
export function validateDestination(
  destination: DestinationInput
): { ok: true } | { ok: false; fieldErrors: Record<string, string> } {
  if (destination.type === "MPESA")
    return MPESA_NUMBER.test(destination.phoneNumber)
      ? { ok: true }
      : { ok: false, fieldErrors: { phoneNumber: "Use the format 2547XXXXXXXX or 2541XXXXXXXX" } };
  if (destination.type === "TILL" || destination.type === "PAYBILL") {
    const fieldErrors: Record<string, string> = {};
    if (!SHORT_CODE.test(destination.shortCode))
      fieldErrors.shortCode = `Enter the ${destination.type === "TILL" ? "till" : "paybill"} number, digits only`;
    if (destination.type === "PAYBILL") {
      const reference = destination.accountReference.trim();
      if (!reference) fieldErrors.accountReference = "Required";
      else if (reference.length > MAX_ACCOUNT_REFERENCE)
        fieldErrors.accountReference = `At most ${MAX_ACCOUNT_REFERENCE} characters`;
    }
    return Object.keys(fieldErrors).length === 0 ? { ok: true } : { ok: false, fieldErrors };
  }
  const fieldErrors: Record<string, string> = {};
  const fields: Record<string, string> = {
    bankAccountNumber: destination.bankAccountNumber,
    bankAccountName: destination.bankAccountName,
    ...(destination.type === "BANK" ? { bankCode: destination.bankCode } : {}),
  };
  for (const [key, text] of Object.entries(fields)) if (!text.trim()) fieldErrors[key] = "Required";
  return Object.keys(fieldErrors).length === 0 ? { ok: true } : { ok: false, fieldErrors };
}

/**
 * What the viewer may do with a payment waiting for approval: the proposer never approves their
 * own (Finance refuses it too, as SAME_ACTOR), so they see why instead of the button.
 */
export function platformDecision(
  payment: PlatformPayment,
  selfId: number,
  can: { approve: boolean; reject: boolean }
): { approve: boolean; reject: boolean; note: string | null } {
  const proposer = payment.proposedBy === selfId;
  return {
    approve: can.approve && !proposer,
    reject: can.reject,
    note: can.approve && proposer ? "You proposed this; another person must approve it." : null,
  };
}

/** A payout float a payment can be drawn from. */
export type PlatformFloat = {
  payoutAccountId: number;
  name: string;
  balance: string;
  currency: string;
  /** The source's own number (its shortcode or account number), which Payout resolves it by. */
  identifier: string;
  /** Payout's provider code for the source: it decides which destinations it can pay. */
  providerCode: string;
};

/**
 * What a source can pay, by provider: Safaricom's B2C sends to M-Pesa numbers only; I&M also sends
 * to banks, I&M accounts, paybills and tills. Anything else is refused by Payout at the quote.
 */
export function destinationsFor(providerCode: string): PlatformDestinationType[] {
  if (providerCode === "SAF_KE") return ["MPESA"];
  if (providerCode === "IM_KE") return ["MPESA", "BANK", "IM_ACCOUNT", "PAYBILL", "TILL"];
  return [];
}

/**
 * The KES payout floats from the float position that are also sources of the system merchant at
 * Payout (`sources`), each by its payout account id (payments are KES only).
 */
export function platformFloatOptions(
  floatAccounts: {
    account: {
      accountType: string;
      ownerRef: string | null;
      accountName: string;
      currency: string;
      balance: string;
    };
  }[],
  sources: { payoutAccountId: number; identifier: string; providerCode: string }[]
): PlatformFloat[] {
  return floatAccounts.flatMap(({ account }) => {
    const payoutAccountId = payoutAccountIdOf(account);
    const source = sources.find((candidate) => candidate.payoutAccountId === payoutAccountId);
    return payoutAccountId === null || account.currency !== "KES" || !source
      ? []
      : [
          {
            payoutAccountId,
            name: account.accountName,
            balance: account.balance,
            currency: account.currency,
            identifier: source.identifier,
            providerCode: source.providerCode,
          },
        ];
  });
}
