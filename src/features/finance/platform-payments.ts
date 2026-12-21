/**
 * A platform payment as finance-service holds it, and the words the portal shows for its statuses,
 * destinations and refusals. Client-safe: nothing here reads the session or calls a service.
 */
import { payoutAccountIdOf } from "./float";
import type { StatusTone } from "@/components/ui/status-badge";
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

export const PLATFORM_STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  PENDING_APPROVAL: "warning",
  REJECTED: "neutral",
  REQUESTED: "info",
  HELD: "info",
  REFUSED: "danger",
  FAILED: "danger",
  SUCCEEDED: "success",
};

export const DESTINATION_TYPE_LABELS: Record<PlatformDestinationType, string> = {
  MPESA: "M-Pesa number",
  BANK: "Bank",
  IM_ACCOUNT: "I&M account",
  PAYBILL: "Paybill",
  TILL: "Till",
};

export const MAX_PLATFORM_REFERENCE = 150;
export const MAX_PAYEE_NAME = 100;
export const MAX_NARRATION = 200;
/** I&M truncates the bank narration at this length (`ImBankPaymentFactory.MAX_NARRATION`). */
export const MAX_INVOICE_REFERENCE = 50;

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

/** The destination in full, with its kind: the list and the approval both need to show where the money goes. */
export function destinationText(payment: PlatformPayment): string {
  if (payment.destinationType === "MPESA") return `M-Pesa ${payment.phoneNumber ?? ""}`;
  if (payment.destinationType === "IM_ACCOUNT") return `I&M ${payment.bankAccountNumber ?? ""}`;
  if (payment.destinationType === "TILL") return `Till ${payment.shortCode ?? ""}`;
  if (payment.destinationType === "PAYBILL")
    return `Paybill ${payment.shortCode ?? ""} · ${payment.accountReference ?? ""}`;
  return `Bank ${payment.bankCode ?? ""} · ${payment.bankAccountNumber ?? ""}`;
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
const BANK_CODE = /^\d{1,4}$/;
const BANK_ACCOUNT_NUMBER = /^\S{1,20}$/;
/** Finance's limit on what a paybill payment pays into. */
export const MAX_ACCOUNT_REFERENCE = 40;
/** Payout's limit on a bank or I&M account number (`ImBankMethodHandler`'s `ACCOUNT_NUMBER`). */
export const MAX_BANK_ACCOUNT_NUMBER = 20;
/** I&M truncates a longer recipient name rather than refuse it; stop that silently happening. */
export const MAX_BANK_ACCOUNT_NAME = 100;
/** I&M's own bank code: a "Bank" payment to it is refused, since `im_account` is its own-bank path. */
export const IM_OWN_BANK_CODE = "57";
/** PesaLink refuses at this amount (`ImBankMethodHandler.PESALINK_LIMIT`); `im_account` has no ceiling. */
export const PESALINK_LIMIT = BigInt(1_000_000);

/** Finance's format rules, checked first so a typo never costs a round trip. */
export function validateDestination(
  destination: DestinationInput,
  /** The amount in whole units, to catch a "Bank" payment PesaLink would refuse outright. */
  amountWhole?: string | null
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
  const number = destination.bankAccountNumber.trim();
  if (!number) fieldErrors.bankAccountNumber = "Required";
  else if (!BANK_ACCOUNT_NUMBER.test(number))
    fieldErrors.bankAccountNumber = `At most ${MAX_BANK_ACCOUNT_NUMBER} characters, no spaces`;
  const name = destination.bankAccountName.trim();
  if (!name) fieldErrors.bankAccountName = "Required";
  else if (name.length > MAX_BANK_ACCOUNT_NAME)
    fieldErrors.bankAccountName = `At most ${MAX_BANK_ACCOUNT_NAME} characters`;
  if (destination.type === "BANK") {
    const code = destination.bankCode.trim();
    if (!code) fieldErrors.bankCode = "Required";
    else if (!BANK_CODE.test(code)) fieldErrors.bankCode = "A numeric bank code of up to 4 digits";
    else if (Number(code) === Number(IM_OWN_BANK_CODE))
      fieldErrors.bankCode = 'I&M\'s own code: choose "I&M account" instead of Bank';
    if (amountWhole && BigInt(amountWhole) >= PESALINK_LIMIT)
      fieldErrors.amount = "PesaLink payments must be under KES 1,000,000";
  }
  return Object.keys(fieldErrors).length === 0 ? { ok: true } : { ok: false, fieldErrors };
}

/**
 * What the viewer may do with a payment waiting for approval: the proposer never approves their
 * own (Finance refuses it too, as SAME_ACTOR), so the approve button is left out for them.
 */
export function platformDecision(
  payment: PlatformPayment,
  selfId: number,
  can: { approve: boolean; reject: boolean }
): { approve: boolean; reject: boolean } {
  return {
    approve: can.approve && payment.proposedBy !== selfId,
    reject: can.reject,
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

/** What a source's provider is called in the portal: Safaricom's B2C shortcode, or I&M's bank. */
export function providerLabel(providerCode: string): string {
  if (providerCode === "SAF_KE") return "Safaricom";
  if (providerCode === "IM_KE") return "I&M Bank";
  return providerCode;
}

/**
 * What a source can pay, by provider: Safaricom's B2C sends to M-Pesa numbers only; I&M also sends
 * to banks, I&M accounts, paybills and tills. Anything else is refused by Payout at the quote.
 */
export function destinationsFor(providerCode: string): PlatformDestinationType[] {
  if (providerCode === "SAF_KE") return ["MPESA", "PAYBILL", "TILL"];
  if (providerCode === "IM_KE") return ["MPESA", "BANK", "IM_ACCOUNT", "PAYBILL", "TILL"];
  return [];
}

/** What a failed lookup tells the page: the service's status and why, never just "unavailable". */
type LookupError = {
  endpoint: string;
  status: number | null;
  message: string;
  body: string | null;
};

type FloatAccountInput = Parameters<typeof platformFloatOptions>[0][number];
type SourceInput = Parameters<typeof platformFloatOptions>[1][number] & {
  accountStatus: string;
  assignmentStatus: string;
};

/** Why initiation is off, in words and with each failed lookup or missing match named. */
export type ProposalUnavailable = {
  tone: "danger" | "warning";
  message: string;
  details: string[];
};

export const PROPOSAL_UNAVAILABLE_MESSAGE = "Payment initiation unavailable.";

/** The service's own words from its body (`message`, then `errors`), else the transport's. */
function lookupReason(error: LookupError): string {
  const status = error.status === null ? "no answer" : `HTTP ${error.status}`;
  let words = error.message;
  if (error.body) {
    try {
      const parsed: unknown = JSON.parse(error.body);
      if (parsed && typeof parsed === "object") {
        const { message, errors } = parsed as { message?: unknown; errors?: unknown };
        if (typeof message === "string" && message.trim()) words = message;
        else if (typeof errors === "string" && errors.trim()) words = errors;
      }
    } catch {
      // Not JSON: keep the transport's words.
    }
  }
  return `${error.endpoint} — ${status}: ${words}`;
}

/**
 * The floats a payment can be drawn from and, when there are none, why: which lookup failed
 * (Finance's float report or Payout's system accounts) with the service's answer, or, when both
 * answered, what didn't match.
 */
export function proposalAvailability(
  float: { ok: true; floatAccounts: FloatAccountInput[] } | { ok: false; error: LookupError },
  sources: { ok: true; data: SourceInput[] } | { ok: false; error: LookupError }
): { floats: PlatformFloat[]; unavailable?: ProposalUnavailable } {
  if (!float.ok || !sources.ok) {
    const details: string[] = [];
    if (!float.ok) details.push(`Finance float report failed: ${lookupReason(float.error)}`);
    if (!sources.ok) details.push(`Payout system accounts failed: ${lookupReason(sources.error)}`);
    return {
      floats: [],
      unavailable: { tone: "danger", message: PROPOSAL_UNAVAILABLE_MESSAGE, details },
    };
  }
  const active = sources.data.filter(
    (source) => source.accountStatus === "ACTIVE" && source.assignmentStatus === "ACTIVE"
  );
  const floats = platformFloatOptions(float.floatAccounts, active);
  if (floats.length > 0) return { floats };

  const kesFloatIds = float.floatAccounts
    .filter(({ account }) => account.currency === "KES")
    .map(({ account }) => payoutAccountIdOf(account))
    .filter((id): id is number => id !== null);
  const details: string[] = [];
  if (kesFloatIds.length === 0)
    details.push("Finance has no KES payout float linked to a Payout account.");
  if (sources.data.length === 0)
    details.push("Payout's system merchant has no payout accounts assigned.");
  else if (active.length === 0)
    details.push(
      `None of Payout's system accounts (${sources.data.map((s) => s.payoutAccountId).join(", ")}) has both the account and its assignment ACTIVE.`
    );
  if (details.length === 0)
    details.push(
      `Finance's KES payout floats (payout account ${kesFloatIds.join(", ")}) don't match Payout's active system accounts (${active.map((s) => s.payoutAccountId).join(", ")}).`
    );
  return {
    floats: [],
    unavailable: { tone: "warning", message: PROPOSAL_UNAVAILABLE_MESSAGE, details },
  };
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
