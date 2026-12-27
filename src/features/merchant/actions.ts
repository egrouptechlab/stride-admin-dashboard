"use server";
/**
 * The merchant portal's own write: initiate a payout, straight through (no approval step).
 * finance-service holds the total on the caller's own balance, quotes it against payout-service,
 * and forwards it there; its answer is this payout's `payoutId` and starting `status`.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import type { ServiceRead } from "@/features/collections/service/api";
import { customRangeProblem, OVERVIEW_PRESETS, type OverviewPreset, type OverviewSelection } from "@/lib/day-range";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession, sessionCan } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import {
  validateDestination,
  type DestinationInput,
  type PlatformDestinationType,
} from "@/features/finance/platform-payments";
import {
  getMerchantActivity,
  requestMerchantCollectionPush,
  searchMerchantCollectionsByPhone,
  submitMerchantPayout,
} from "./api";
import {
  MERCHANT_RECEIPT_STATUSES,
  type MerchantActivity,
  type MerchantCollectionPushResult,
  type MerchantPayoutSubmitResult,
  type MerchantReceiptPage,
} from "./model";

type Reply<T> = { success: true; data: T } | { success: false; message: string };

const MAX_REFERENCE = 150;
const MAX_SERVICE_CODE = 50;
/** Matches finance's own MAX_BANK_ACCOUNT_NAME: payout-service truncates a longer name silently. */
const MAX_RECIPIENT_NAME = 100;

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
  serviceCode: text(MAX_SERVICE_CODE),
  reference: text(MAX_REFERENCE),
  /** Who the money goes to, whatever the destination type; payout-service's own recipientName. */
  recipientName: text(MAX_RECIPIENT_NAME),
  destinationType: z.enum(["MPESA", "BANK", "PAYBILL", "TILL", "IM_ACCOUNT"]),
  phoneNumber: optionalText,
  bankCode: optionalText,
  bankAccountNumber: optionalText,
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
 * `method` plus a flat `recipientIdentifier`/`bankCode`/`accountReference`, never from a
 * `destinationType` of its own (that's an output of the finished payout, not an input).
 * `recipientName` is sent alongside these, the same for every type (see `initiateInput`).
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
      return { recipientIdentifier: destination.bankAccountNumber };
    case "BANK":
      return { bankCode: destination.bankCode, recipientIdentifier: destination.bankAccountNumber };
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
    // BANK/IM_ACCOUNT's own name check (validateDestination) reads the same recipientName every
    // other type sends unvalidated.
    bankAccountName: value.recipientName,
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
  if (!checked.ok) {
    // validateDestination keys a bad bank/I&M name "bankAccountName"; the form's own field (and
    // every other type's) is "recipientName" - keep the error on the field the user actually sees.
    const { bankAccountName, ...rest } = checked.fieldErrors;
    return invalid(bankAccountName ? { ...rest, recipientName: bankAccountName } : rest);
  }

  const result = await submitMerchantPayout({
    merchantTransactionId: value.merchantTransactionId,
    serviceCode: value.serviceCode,
    reference: value.reference,
    recipientName: value.recipientName,
    method: METHOD_OF[value.destinationType],
    ...destinationFields(destination),
    payoutAccountIdentifier: value.payoutAccountIdentifier,
    amount: Number(whole),
    currency: value.currency,
  });
  if (result.ok) revalidatePath("/merchant/payouts");
  return reply(result, (data) => `Payout ${data.status === "SUCCESS" ? "sent" : "submitted"}.`);
}

const MSISDN_PATTERN = /^[\d +()-]{1,20}$/;
const SHORTCODE_PATTERN = /^[A-Za-z0-9]{1,30}$/;

/**
 * No `merchantBillRef`: collection-service always generates the reference code it shows the
 * payer, so the merchant is never asked to type one and risk a value Daraja's AccountReference
 * rejects.
 */
const collectionPushInput = z.strictObject({
  merchantTransactionId: z.uuid(),
  msisdn: text(20).regex(MSISDN_PATTERN, "Phone numbers are digits"),
  serviceCode: text(MAX_SERVICE_CODE),
  amount: z.string(),
  shortcode: optionalText,
  description: optionalText,
});

function pushReply(
  result: Awaited<ReturnType<typeof requestMerchantCollectionPush>>,
  success: (data: MerchantCollectionPushResult) => string
): ActionResult {
  if (result.ok) return actionResult(200, success(result.data));
  return actionResult(
    result.status,
    result.code ? `${result.message} (${result.code})` : result.message
  );
}

/**
 * Requests an M-Pesa STK push for the signed-in merchant's own paybill: today's only available
 * provider, so `paymentMode` is always `STK_PUSH` and never a user choice. Gated on
 * `merchantPayoutCreate`: the only existing "initiate a money-moving action" permission, since
 * there is no dedicated collections-create code in the real permission catalog yet.
 */
export async function requestMerchantCollectionPushAction(input: unknown): Promise<ActionResult> {
  if (!(await sessionCan(PERMISSIONS.merchantPayoutCreate)))
    return actionResult(403, "You can't request a payment push");
  const parsed = collectionPushInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;

  const typed = value.amount.trim();
  const whole = parseWholeAmount(typed, { min: BigInt(1) });
  const amountProblem = !typed
    ? "Required"
    : whole === null
      ? parseWholeAmount(typed) === "0"
        ? "Enter an amount of at least 1"
        : "Whole amounts only, e.g. 1,500"
      : whole.length > 15
        ? "Too large"
        : null;
  if (amountProblem || whole === null) return invalid({ amount: amountProblem ?? "Check this field" });

  const shortcode = value.shortcode ?? "";
  if (shortcode && !SHORTCODE_PATTERN.test(shortcode))
    return invalid({ shortcode: "1-30 letters or digits" });

  const result = await requestMerchantCollectionPush({
    merchantTransactionId: value.merchantTransactionId,
    serviceCode: value.serviceCode,
    msisdn: value.msisdn,
    amount: Number(whole),
    currency: "KES",
    paymentMode: "STK_PUSH",
    ...(shortcode ? { shortcode } : {}),
    ...(value.description ? { description: value.description } : {}),
  });
  if (result.ok) revalidatePath("/merchant/collections");
  return pushReply(result, () => "Push sent.");
}

const searchInput = z.object({
  msisdn: z.string().trim().min(1).regex(/^[\d +()-]{1,20}$/, "Phone numbers are digits"),
  status: z.union([z.literal(""), z.enum(MERCHANT_RECEIPT_STATUSES)]),
  providerTransactionId: z.string().trim().max(100),
  page: z.number().int().min(1).max(100_000),
  size: z.number().int().min(1).max(100),
});

const denied = (status: number, message: string): ServiceRead<MerchantReceiptPage> => ({
  ok: false,
  error: { endpoint: "searchMerchantCollectionsAction", status, message, body: null },
});

/**
 * The caller's own received payments matching a payer's phone number (the Collections tab's
 * mobile-number filter): posted here rather than read from the URL, since rule 2 keeps a phone
 * search out of the page's own URL. The BFF/service answer's status and message are passed
 * through unchanged.
 */
export async function searchMerchantCollectionsAction(
  input: unknown
): Promise<ServiceRead<MerchantReceiptPage>> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantCollectionView))
    return denied(403, "You can't view collections");
  const parsed = searchInput.safeParse(input);
  if (!parsed.success)
    return denied(422, parsed.error.issues[0]?.message ?? "Check the phone number");
  const { msisdn, ...query } = parsed.data;
  return searchMerchantCollectionsByPhone(msisdn, query);
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The Overview tab's activity for a preset (today, 3, 7, 30 or 90 days) or a custom range of
 * days: gated on the same permission the tab itself requires.
 */
export async function loadMerchantActivityAction(input: unknown): Promise<Reply<MerchantActivity>> {
  if (!(await sessionCan(PERMISSIONS.merchantDashboardView)))
    return { success: false, message: "You can't view this workspace" };
  const given = (input ?? {}) as { preset?: unknown; fromDay?: unknown; toDay?: unknown };
  if (!OVERVIEW_PRESETS.includes(given.preset as OverviewPreset))
    return { success: false, message: "Choose a period" };
  let selection: OverviewSelection;
  if (given.preset === "custom") {
    if (
      typeof given.fromDay !== "string" ||
      typeof given.toDay !== "string" ||
      !DAY_PATTERN.test(given.fromDay) ||
      !DAY_PATTERN.test(given.toDay)
    )
      return { success: false, message: "Choose a start and an end day" };
    const range = { fromDay: given.fromDay, toDay: given.toDay };
    const problem = customRangeProblem(range);
    if (problem) return { success: false, message: problem };
    selection = { preset: "custom", ...range };
  } else selection = { preset: given.preset as Exclude<OverviewPreset, "custom"> };
  try {
    return { success: true, data: await getMerchantActivity(selection) };
  } catch {
    return { success: false, message: "Could not load the activity. Try again." };
  }
}
