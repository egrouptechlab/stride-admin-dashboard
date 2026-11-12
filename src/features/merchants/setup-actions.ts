"use server";
/**
 * Server Actions for collection and payout setup, merchant users and API keys (spec ONB-07 to
 * ONB-10; contract → Onboarding setup and access). Each re-checks the session and its permission
 * before any API call, refuses what the portal can check on the field, and sends the form's
 * idempotency key and, for edits, the version it was based on. The BFF enforces every rule again.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import { eatDayToUtcRange } from "@/lib/time";
import {
  API_CLIENT_ROLE_CODES,
  MERCHANT_ROLE_CODES,
  TOKEN_TTL_MAX,
  TOKEN_TTL_MIN,
  isCidr,
  isHttpsUrl,
  isMcc,
  isMerchantCode,
  isServiceCode,
} from "./rules";
import { createMerchantSetupApi, secretReplySchema, type SetupWriteReply } from "./setup-api";

const api = () => withSessionApi(createMerchantSetupApi);
const P = PERMISSIONS;
const id = z.coerce.number().int().positive();
const key = z.uuid("Refresh the page and try again");
const version = z.string().min(1, "Refresh the page and try again");
const reason = z
  .string()
  .trim()
  .min(3, "Give a reason of at least 3 characters")
  .max(255, "Use at most 255 characters");
const text = (max: number) => z.string().trim().max(max, `Use at most ${max} characters`);
const required = (max: number) => text(max).min(1, "Required");
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The session, or a 403 result when it lacks `code`. */
async function allowed(code: string, refusal: string): Promise<ActionResult | null> {
  const session = await requireSession();
  return hasPermission(session.grants, code) ? null : actionResult(403, refusal);
}

/** Sends one write, refreshes the merchant's pages on success, and turns failures into a 500. */
async function send(
  merchantId: number,
  call: () => Promise<SetupWriteReply>,
  failure: string,
  fields: Record<string, string> = {}
): Promise<ActionResult> {
  try {
    const reply = await call();
    if (reply.success) {
      revalidatePath("/onboarding");
      revalidatePath(`/onboarding/merchants/${merchantId}`);
    }
    return apiActionResult(reply as Parameters<typeof apiActionResult>[0], fields);
  } catch {
    return actionResult(500, failure);
  }
}

/** A 422 with messages on the form's fields, for rules the portal checks itself. */
const fieldsRefused = (
  fieldErrors: Record<string, string>,
  message = "Check the highlighted fields"
) => actionResult(422, message, undefined, fieldErrors);
const blank = (value: string | undefined | null) => (value?.trim() ? value.trim() : null);

// ---------- Collection (ONB-07) ----------

const collectionInput = z.object({
  merchantId: id,
  merchantCode: z.string().trim().toUpperCase(),
  industryMcc: z.string().trim(),
  webhookUrl: z.string().trim().optional(),
  updatedAt: version,
  idempotencyKey: key,
});

/** Sets the merchant code, MCC and collection webhook. */
export async function saveCollectionAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change collection settings");
  if (refused) return refused;
  const parsed = collectionInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the collection settings");
  const value = parsed.data;
  const errors: Record<string, string> = {};
  if (!isMerchantCode(value.merchantCode))
    errors.merchantCode = "3 to 8 capital letters and digits, starting with a letter";
  if (!isMcc(value.industryMcc)) errors.industryMcc = "Four digits, e.g. 5411";
  const webhook = blank(value.webhookUrl);
  if (webhook && !isHttpsUrl(webhook)) errors.webhookUrl = "Start with https://";
  if (Object.keys(errors).length) return fieldsRefused(errors);
  return send(
    value.merchantId,
    async () =>
      (await api()).saveCollection(
        value.merchantId,
        {
          merchant_code: value.merchantCode,
          industry_mcc: value.industryMcc,
          collection_webhook_url: webhook,
          updated_at: value.updatedAt,
        },
        value.idempotencyKey
      ),
    "Could not save the collection settings",
    {
      merchant_code: "merchantCode",
      industry_mcc: "industryMcc",
      collection_webhook_url: "webhookUrl",
    }
  );
}

const serviceInput = z.object({
  merchantId: id,
  serviceId: id.optional(),
  serviceCode: z.string().trim().toUpperCase().optional(),
  currency: required(3),
  isDefault: z.boolean(),
  notifyCustomer: z.boolean(),
  allowsReversal: z.boolean(),
  allowsPartialPayment: z.boolean(),
  allowsOverpayment: z.boolean(),
  minAmount: z.string(),
  maxAmount: z.string(),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  updatedAt: z.string().optional(),
  idempotencyKey: key,
});

/** Adds a service, or edits one when `serviceId` is given (with its version). */
export async function saveServiceAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change collection services");
  if (refused) return refused;
  const parsed = serviceInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the service");
  const value = parsed.data;
  const errors: Record<string, string> = {};
  const editing = value.serviceId !== undefined;
  if (!editing && !isServiceCode(value.serviceCode ?? ""))
    errors.serviceCode = "3 to 40 capital letters, digits and underscores";
  const min = parseWholeAmount(value.minAmount, { min: BigInt(1) });
  const max = parseWholeAmount(value.maxAmount, { min: BigInt(1) });
  if (min === null) errors.minAmount = "A whole amount of at least 1";
  if (max === null) errors.maxAmount = "A whole amount of at least 1";
  else if (min !== null && BigInt(max) < BigInt(min)) errors.maxAmount = "At least the minimum";
  if (Object.keys(errors).length) return fieldsRefused(errors);
  if (editing && !value.updatedAt) return actionResult(422, "Refresh the page and try again");
  const body = {
    currency: value.currency,
    is_default: value.isDefault,
    notify_customer: value.notifyCustomer,
    allows_reversal: value.allowsReversal,
    allows_partial_payment: value.allowsPartialPayment,
    allows_overpayment: value.allowsOverpayment,
    min_amount: min,
    max_amount: max,
  };
  const fields = {
    service_code: "serviceCode",
    currency: "currency",
    is_default: "isDefault",
    min_amount: "minAmount",
    max_amount: "maxAmount",
  };
  return send(
    value.merchantId,
    async () =>
      editing
        ? (await api()).updateService(
            value.merchantId,
            value.serviceId!,
            { ...body, status: value.status ?? "ACTIVE", updated_at: value.updatedAt },
            value.idempotencyKey
          )
        : (await api()).addService(
            value.merchantId,
            { ...body, service_code: value.serviceCode },
            value.idempotencyKey
          ),
    "Could not save the service",
    fields
  );
}

const paybillInput = z.object({
  merchantId: id,
  linkId: id.optional(),
  collectionAccountId: id.optional(),
  acceptMerchantPrefix: z.boolean(),
  acceptGeneratedRef: z.boolean(),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  updatedAt: z.string().optional(),
  idempotencyKey: key,
});

/** Links a paybill, or changes a link's ways to pay and status when `linkId` is given. */
export async function savePaybillAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change paybill links");
  if (refused) return refused;
  const parsed = paybillInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the paybill link");
  const value = parsed.data;
  if (!value.acceptMerchantPrefix && !value.acceptGeneratedRef)
    return fieldsRefused({ acceptMerchantPrefix: "Choose at least one way to pay" });
  if (value.linkId === undefined && value.collectionAccountId === undefined)
    return fieldsRefused({ collectionAccountId: "Choose a paybill" });
  const fields = {
    collection_account_id: "collectionAccountId",
    accept_merchant_prefix: "acceptMerchantPrefix",
  };
  const methods = {
    accept_merchant_prefix: value.acceptMerchantPrefix,
    accept_generated_ref: value.acceptGeneratedRef,
  };
  return send(
    value.merchantId,
    async () =>
      value.linkId !== undefined
        ? (await api()).updatePaybill(
            value.merchantId,
            value.linkId,
            { ...methods, status: value.status ?? "ACTIVE", updated_at: value.updatedAt },
            value.idempotencyKey
          )
        : (await api()).linkPaybill(
            value.merchantId,
            { ...methods, collection_account_id: value.collectionAccountId },
            value.idempotencyKey
          ),
    "Could not save the paybill link",
    fields
  );
}

// ---------- Fee plans (ONB-07, ONB-08) ----------

const feePlanInput = z.object({
  merchantId: id,
  scope: z.enum(["COLLECTION", "PAYOUT"]),
  serviceId: id.optional(),
  destinationType: z.string().optional(),
  feePlanId: id,
  feePaidByCustomer: z.boolean().optional(),
  fromDay: z.string().regex(DAY, "Choose a start date"),
  toDay: z.string().optional(),
  idempotencyKey: key,
});

const feePermission = (scope: "COLLECTION" | "PAYOUT") =>
  scope === "COLLECTION" ? P.feeManage : P.payoutFeeManage;
const windowFields = {
  fee_plan_id: "feePlanId",
  destination_type: "destinationType",
  effective_from: "fromDay",
  effective_to: "toDay",
};

/**
 * Assigns a fee plan from the start of `fromDay` (EAT) to the end of `toDay`, or with no end.
 * Collection plans need psp.fee.manage, payout plans psp.payout.fee_manage.
 */
export async function assignFeePlanAction(input: unknown): Promise<ActionResult> {
  const scope = (input as { scope?: string } | null)?.scope === "PAYOUT" ? "PAYOUT" : "COLLECTION";
  const refused = await allowed(feePermission(scope), "You can't assign fee plans");
  if (refused) return refused;
  const parsed = feePlanInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the fee plan");
  const value = parsed.data;
  const toDay = blank(value.toDay);
  if (toDay && (!DAY.test(toDay) || toDay < value.fromDay))
    return fieldsRefused({ toDay: "On or after the start date" });
  if (value.scope === "COLLECTION" && value.serviceId === undefined)
    return fieldsRefused({ feePlanId: "Choose the service" });
  const body = {
    fee_plan_id: value.feePlanId,
    effective_from: eatDayToUtcRange(value.fromDay).from,
    effective_to: toDay ? eatDayToUtcRange(toDay).to : null,
  };
  return send(
    value.merchantId,
    async () =>
      value.scope === "COLLECTION"
        ? (await api()).addCollectionFeePlan(
            value.merchantId,
            value.serviceId!,
            { ...body, fee_paid_by_customer: value.feePaidByCustomer ?? false },
            value.idempotencyKey
          )
        : (await api()).addPayoutFeePlan(
            value.merchantId,
            { ...body, destination_type: blank(value.destinationType) },
            value.idempotencyKey
          ),
    "Could not assign the fee plan",
    windowFields
  );
}

const endPlanInput = z.object({
  merchantId: id,
  scope: z.enum(["COLLECTION", "PAYOUT"]),
  serviceId: id.optional(),
  assignmentId: id,
  lastDay: z.string().regex(DAY, "Choose the last day"),
  updatedAt: version,
  idempotencyKey: key,
});

/** Ends a fee plan window after `lastDay` (EAT), so a later plan can follow. */
export async function endFeePlanAction(input: unknown): Promise<ActionResult> {
  const scope = (input as { scope?: string } | null)?.scope === "PAYOUT" ? "PAYOUT" : "COLLECTION";
  const refused = await allowed(feePermission(scope), "You can't change fee plans");
  if (refused) return refused;
  const parsed = endPlanInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Choose the last day");
  const value = parsed.data;
  const body = { effective_to: eatDayToUtcRange(value.lastDay).to, updated_at: value.updatedAt };
  return send(
    value.merchantId,
    async () =>
      value.scope === "COLLECTION"
        ? (await api()).endCollectionFeePlan(
            value.merchantId,
            value.serviceId!,
            value.assignmentId,
            body,
            value.idempotencyKey
          )
        : (await api()).endPayoutFeePlan(
            value.merchantId,
            value.assignmentId,
            body,
            value.idempotencyKey
          ),
    "Could not end the fee plan",
    { effective_to: "lastDay", effective_from: "lastDay" }
  );
}

// ---------- Payout (ONB-08) ----------

const payoutInput = z.object({
  merchantId: id,
  approvalRequired: z.boolean(),
  approvalThreshold: z.string().optional(),
  perPayoutLimit: z.string(),
  dailyLimit: z.string(),
  webhookUrl: z.string().trim().optional(),
  retryPolicyId: id,
  updatedAt: version,
  idempotencyKey: key,
});

/** Saves approvals, limits, the payout webhook and its retry policy. */
export async function savePayoutAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change payout settings");
  if (refused) return refused;
  const parsed = payoutInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the payout settings");
  const value = parsed.data;
  const errors: Record<string, string> = {};
  const perPayout = parseWholeAmount(value.perPayoutLimit, { min: BigInt(1) });
  const daily = parseWholeAmount(value.dailyLimit, { min: BigInt(1) });
  if (perPayout === null) errors.perPayoutLimit = "A whole amount above 0";
  if (daily === null) errors.dailyLimit = "A whole amount above 0";
  else if (perPayout !== null && BigInt(daily) < BigInt(perPayout))
    errors.dailyLimit = "At least the per-payout limit";
  const thresholdText = blank(value.approvalThreshold);
  const threshold = thresholdText === null ? null : parseWholeAmount(thresholdText);
  if (thresholdText !== null && threshold === null)
    errors.approvalThreshold = "A whole amount, or leave it empty";
  const webhook = blank(value.webhookUrl);
  if (webhook && !isHttpsUrl(webhook)) errors.webhookUrl = "Start with https://";
  if (Object.keys(errors).length) return fieldsRefused(errors);
  return send(
    value.merchantId,
    async () =>
      (await api()).savePayout(
        value.merchantId,
        {
          approval_required: value.approvalRequired,
          approval_threshold: threshold,
          per_payout_limit: perPayout,
          daily_limit: daily,
          payout_webhook_url: webhook,
          webhook_retry_policy_id: value.retryPolicyId,
          updated_at: value.updatedAt,
        },
        value.idempotencyKey
      ),
    "Could not save the payout settings",
    {
      approval_threshold: "approvalThreshold",
      per_payout_limit: "perPayoutLimit",
      daily_limit: "dailyLimit",
      payout_webhook_url: "webhookUrl",
      webhook_retry_policy_id: "retryPolicyId",
    }
  );
}

const switchInput = z.object({
  merchantId: id,
  enabled: z.boolean(),
  reason: z.string().optional(),
  updatedAt: version,
  idempotencyKey: key,
});

/** Switches payouts on or off for the merchant (psp.payout.enable); off needs a reason. */
export async function switchPayoutsAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.payoutEnable, "You can't enable or disable payouts");
  if (refused) return refused;
  const parsed = switchInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  let why: string | null = null;
  if (!value.enabled) {
    const checked = reason.safeParse(value.reason ?? "");
    if (!checked.success) return fieldsRefused({ reason: checked.error.issues[0].message });
    why = checked.data;
  }
  return send(
    value.merchantId,
    async () =>
      (await api()).switchPayouts(
        value.merchantId,
        { enabled: value.enabled, reason: why, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not change payouts",
    { reason: "reason" }
  );
}

/**
 * Automatic payouts for staff- and platform-made payouts (PAY-02, decided 2026-11-12): a payout
 * approver switches it, with a reason both ways, because it removes the second person.
 */
export async function switchAutoApprovalAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.payoutEnable, "You can't change automatic payouts");
  if (refused) return refused;
  const parsed = switchInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  const checked = reason.safeParse(value.reason ?? "");
  if (!checked.success) return fieldsRefused({ reason: checked.error.issues[0].message });
  return send(
    value.merchantId,
    async () =>
      (await api()).switchAutoApproval(
        value.merchantId,
        { enabled: value.enabled, reason: checked.data, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not change automatic payouts",
    { reason: "reason" }
  );
}

const settlementInput = z.object({
  merchantId: id,
  destinationType: z.enum(["BANK_ACCOUNT", "MOBILE_MONEY"]),
  countryCode: required(2),
  displayName: required(120),
  bankCode: z.string().optional(),
  accountNumber: z.string().optional(),
  mobileProvider: z.string().optional(),
  phoneNumber: z.string().optional(),
  idempotencyKey: key,
});

/** Adds a settlement account candidate; it is verified by name enquiry before it can be used. */
export async function addSettlementAccountAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't add settlement accounts");
  if (refused) return refused;
  const parsed = settlementInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the account");
  const value = parsed.data;
  const bank = value.destinationType === "BANK_ACCOUNT";
  const number = (value.accountNumber ?? "").replace(/\s+/g, "");
  if (bank && !/^\d{6,20}$/.test(number)) return fieldsRefused({ accountNumber: "6 to 20 digits" });
  if (!bank && !blank(value.phoneNumber))
    return fieldsRefused({ phoneNumber: "Enter the phone number" });
  const result = await send(
    value.merchantId,
    async () =>
      (await api()).addSettlementAccount(
        value.merchantId,
        {
          destination_type: value.destinationType,
          country_code: value.countryCode,
          display_name: value.displayName,
          ...(bank
            ? { bank_code: value.bankCode, account_number: number }
            : { mobile_provider: value.mobileProvider, phone_number: blank(value.phoneNumber) }),
        },
        value.idempotencyKey
      ),
    "Could not add the account",
    {
      country_code: "countryCode",
      display_name: "displayName",
      bank_code: "bankCode",
      account_number: "accountNumber",
      mobile_provider: "mobileProvider",
      phone_number: "phoneNumber",
    }
  );
  // The reply's id is the beneficiary's public id, not a row id: the browser needs neither.
  return { ...result, data: null };
}

const beneficiaryInput = z.object({
  merchantId: id,
  beneficiaryId: z.uuid(),
  updatedAt: z.string().optional(),
  idempotencyKey: key,
});

/** Runs a name enquiry on a settlement account candidate. */
export async function nameEnquiryAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't run name enquiries");
  if (refused) return refused;
  const parsed = beneficiaryInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  const result = await send(
    value.merchantId,
    async () =>
      (await api()).nameEnquiry(value.merchantId, value.beneficiaryId, value.idempotencyKey),
    "Could not run the name enquiry"
  );
  return { ...result, data: null };
}

/** Makes a verified account the merchant's settlement account for its country. */
export async function designateSettlementAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change the settlement account");
  if (refused) return refused;
  const parsed = beneficiaryInput.safeParse(input);
  if (!parsed.success || !parsed.data.updatedAt)
    return actionResult(422, "Refresh the page and try again");
  const value = parsed.data;
  const result = await send(
    value.merchantId,
    async () =>
      (await api()).designateSettlement(
        value.merchantId,
        value.beneficiaryId,
        { updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not set the settlement account"
  );
  return { ...result, data: null };
}

// ---------- Users (ONB-09) ----------

const merchantRoles = z
  .array(z.string().max(40))
  .min(1, "Choose at least one role")
  .max(MERCHANT_ROLE_CODES.length, "Merchant roles only")
  .refine(
    (codes) => codes.every((code) => (MERCHANT_ROLE_CODES as readonly string[]).includes(code)),
    {
      message: "Merchant roles only",
    }
  );

const inviteInput = z.object({
  merchantId: id,
  firstName: required(80),
  middleName: text(80).optional(),
  lastName: required(80),
  email: z.email("Enter a valid email address: the invitation goes there"),
  phoneNumber: text(20).optional(),
  jobTitle: text(80).optional(),
  roles: merchantRoles,
  idempotencyKey: key,
});
const userFields = {
  first_name: "firstName",
  middle_name: "middleName",
  last_name: "lastName",
  email: "email",
  phone_number: "phoneNumber",
  job_title: "jobTitle",
  roles: "roles",
};

/** Invites a merchant user with merchant roles; a person known by phone or email is reused. */
export async function inviteUserAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't invite merchant users");
  if (refused) return refused;
  const parsed = inviteInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the user's details");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).inviteUser(
        value.merchantId,
        {
          first_name: value.firstName,
          middle_name: blank(value.middleName),
          last_name: value.lastName,
          email: value.email.toLowerCase(),
          phone_number: blank(value.phoneNumber),
          job_title: blank(value.jobTitle),
          roles: value.roles,
        },
        value.idempotencyKey
      ),
    "Could not invite the user",
    userFields
  );
}

const userUpdateInput = z.object({
  merchantId: id,
  userId: id,
  roles: merchantRoles,
  jobTitle: text(80).optional(),
  updatedAt: version,
  idempotencyKey: key,
});

/** Replaces the user's roles at this merchant (other merchants keep theirs). */
export async function updateUserAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change merchant users");
  if (refused) return refused;
  const parsed = userUpdateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the user's roles");
  const value = parsed.data;
  return send(
    value.merchantId,
    async () =>
      (await api()).updateUser(
        value.merchantId,
        value.userId,
        { roles: value.roles, job_title: blank(value.jobTitle), updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not save the user",
    userFields
  );
}

const userActionInput = z.object({
  merchantId: id,
  userId: id,
  action: z.enum(["SUSPEND", "REACTIVATE", "REMOVE", "UNLOCK", "PASSWORD_CHANGE"]),
  reason: z.string().optional(),
  updatedAt: z.string().optional(),
  idempotencyKey: key,
});

/** Suspends, reactivates or removes a user at this merchant, unlocks them, or forces a new password. */
export async function merchantUserAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change merchant users");
  if (refused) return refused;
  const parsed = userActionInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  const { merchantId, userId, idempotencyKey } = value;
  if (value.action === "SUSPEND" || value.action === "REACTIVATE") {
    const why = reason.safeParse(value.reason ?? "");
    if (!why.success) return fieldsRefused({ reason: why.error.issues[0].message });
    if (!value.updatedAt) return actionResult(422, "Refresh the page and try again");
    return send(
      merchantId,
      async () =>
        (await api()).userStatus(
          merchantId,
          userId,
          { action: value.action, reason: why.data, updated_at: value.updatedAt },
          idempotencyKey
        ),
      "Could not change the user",
      { reason: "reason" }
    );
  }
  return send(
    merchantId,
    async () => {
      const client = await api();
      if (value.action === "REMOVE") return client.removeUser(merchantId, userId, idempotencyKey);
      if (value.action === "UNLOCK") return client.unlockUser(merchantId, userId, idempotencyKey);
      return client.forcePasswordChange(merchantId, userId, idempotencyKey);
    },
    "Could not change the user"
  );
}

// ---------- API keys (ONB-10) ----------

/** A key's one-time secret, for the dialog that shows it once. */
export type SecretResult = ActionResult & {
  secret: { clientId: string; clientSecret: string } | null;
};

/** IP ranges typed one per line or comma-separated, each a CIDR range, or the field's error. */
function ranges(textValue: string | undefined): { list: string[] } | { error: string } {
  const list = [
    ...new Set(
      (textValue ?? "")
        .split(/[\s,]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    ),
  ];
  const bad = list.find((item) => !isCidr(item));
  if (bad !== undefined) return { error: `"${bad}" isn't a range: write it like 196.201.214.0/24` };
  if (list.length > 20) return { error: "At most 20 ranges" };
  return { list };
}

const apiRoles = z
  .array(z.string().max(40))
  .min(1, "Choose at least one role")
  .max(API_CLIENT_ROLE_CODES.length, "Viewer or maker only")
  .refine(
    (codes) => codes.every((code) => (API_CLIENT_ROLE_CODES as readonly string[]).includes(code)),
    { message: "Viewer or maker only: integration apps never approve or manage users" }
  );
const ttl = z.coerce
  .number()
  .int("Whole seconds")
  .min(TOKEN_TTL_MIN, `Between ${TOKEN_TTL_MIN} and ${TOKEN_TTL_MAX} seconds`)
  .max(TOKEN_TTL_MAX, `Between ${TOKEN_TTL_MIN} and ${TOKEN_TTL_MAX} seconds`);
const clientInput = z.object({
  merchantId: id,
  name: required(100),
  environment: z.enum(["SANDBOX", "LIVE"]),
  allowedIps: z.string().max(2000, "At most 20 ranges").optional(),
  tokenTtlSeconds: ttl,
  roles: apiRoles,
  idempotencyKey: key,
});
const clientFields = {
  name: "name",
  environment: "environment",
  allowed_ips: "allowedIps",
  access_token_ttl_seconds: "tokenTtlSeconds",
  roles: "roles",
};

/** The secret from a create or rotate reply; null on a replay, which never repeats it. */
function withSecret(result: ActionResult, reply: SetupWriteReply | null): SecretResult {
  const parsed = reply?.success ? secretReplySchema.safeParse(reply.data) : null;
  const secret =
    parsed?.success && parsed.data.client_secret
      ? { clientId: parsed.data.client.client_id, clientSecret: parsed.data.client_secret }
      : null;
  return { ...result, secret };
}

/** Sends a create or rotate, keeping the reply so its one-time secret reaches the dialog. */
async function sendForSecret(
  merchantId: number,
  call: () => Promise<SetupWriteReply>,
  failure: string,
  fields: Record<string, string> = {}
): Promise<SecretResult> {
  let reply: SetupWriteReply | null = null;
  const result = await send(
    merchantId,
    async () => {
      reply = await call();
      return reply;
    },
    failure,
    fields
  );
  return withSecret(result, reply);
}

/** Creates an API client; the secret comes back once and is never stored by the portal. */
export async function createApiClientAction(input: unknown): Promise<SecretResult> {
  const refused = await allowed(P.merchantEdit, "You can't create API keys");
  if (refused) return { ...refused, secret: null };
  const parsed = clientInput.safeParse(input);
  if (!parsed.success) return { ...invalidInput(parsed.error, "Check the key"), secret: null };
  const value = parsed.data;
  const ips = ranges(value.allowedIps);
  if ("error" in ips) return { ...fieldsRefused({ allowedIps: ips.error }), secret: null };
  return sendForSecret(
    value.merchantId,
    async () =>
      (await api()).createApiClient(
        value.merchantId,
        {
          name: value.name,
          environment: value.environment,
          allowed_ips: ips.list,
          access_token_ttl_seconds: value.tokenTtlSeconds,
          roles: value.roles,
        },
        value.idempotencyKey
      ),
    "Could not create the key",
    clientFields
  );
}

const clientUpdateInput = z.object({
  merchantId: id,
  clientId: id,
  name: required(100),
  allowedIps: z.string().max(2000, "At most 20 ranges").optional(),
  tokenTtlSeconds: ttl,
  roles: apiRoles,
  updatedAt: version,
  idempotencyKey: key,
});

/** Changes a key's name, IP ranges, token lifetime or roles. */
export async function updateApiClientAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed(P.merchantEdit, "You can't change API keys");
  if (refused) return refused;
  const parsed = clientUpdateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the key");
  const value = parsed.data;
  const ips = ranges(value.allowedIps);
  if ("error" in ips) return fieldsRefused({ allowedIps: ips.error });
  return send(
    value.merchantId,
    async () =>
      (await api()).updateApiClient(
        value.merchantId,
        value.clientId,
        {
          name: value.name,
          allowed_ips: ips.list,
          access_token_ttl_seconds: value.tokenTtlSeconds,
          roles: value.roles,
          updated_at: value.updatedAt,
        },
        value.idempotencyKey
      ),
    "Could not save the key",
    clientFields
  );
}

const clientActionInput = z.object({
  merchantId: id,
  clientId: id,
  action: z.enum(["ROTATE", "SUSPEND", "REACTIVATE", "REVOKE"]),
  reason: z.string().optional(),
  updatedAt: version,
  idempotencyKey: key,
});

/** Rotates a key's secret (returned once), or suspends, reactivates or revokes it with a reason. */
export async function apiClientAction(input: unknown): Promise<SecretResult> {
  const refused = await allowed(P.merchantEdit, "You can't change API keys");
  if (refused) return { ...refused, secret: null };
  const parsed = clientActionInput.safeParse(input);
  if (!parsed.success)
    return { ...invalidInput(parsed.error, "Refresh the page and try again"), secret: null };
  const value = parsed.data;
  if (value.action === "ROTATE")
    return sendForSecret(
      value.merchantId,
      async () =>
        (await api()).rotateApiClient(
          value.merchantId,
          value.clientId,
          { updated_at: value.updatedAt },
          value.idempotencyKey
        ),
      "Could not rotate the secret"
    );
  const why = reason.safeParse(value.reason ?? "");
  if (!why.success)
    return { ...fieldsRefused({ reason: why.error.issues[0].message }), secret: null };
  const result = await send(
    value.merchantId,
    async () =>
      (await api()).apiClientStatus(
        value.merchantId,
        value.clientId,
        { action: value.action, reason: why.data, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not change the key",
    { reason: "reason" }
  );
  return { ...result, secret: null };
}
