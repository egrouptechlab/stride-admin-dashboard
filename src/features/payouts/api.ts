import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import { sortParam, DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { moneyCardsSchema, toMoneyCards } from "@/lib/money-cards";
import { withSessionApi } from "@/lib/api/session-api";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { eatDayToUtcRange } from "@/lib/time";
import {
  type BatchDetail,
  type BatchListQuery,
  type BatchPage,
  type BatchSummary,
  BATCH_SORT_FIELDS,
  BENEFICIARY_SORT_FIELDS,
  type BeneficiaryCreateBody,
  type BeneficiaryDetail,
  type BeneficiaryPage,
  type BeneficiaryQuery,
  type BeneficiarySummary,
  type FundingAccount,
  type FundingAccounts,
  type FundingBalanceHistoryItem,
  type PayoutRoute,
  type PayoutRouteAccount,
  type PayoutRoutePage,
  type PayoutRoutePreview,
  type PayoutRoutePreviewInput,
  type PayoutRoutingOptions,
  type PayoutRouteWriteBody,
  PAYOUT_FEE_PLAN_SORT_FIELDS,
  PAYOUT_WEBHOOK_EVENTS,
  PAYOUT_WEBHOOK_SORT_FIELDS,
  type PayoutFeePlan,
  type PayoutFeePlanDetail,
  type PayoutFeePlanListQuery,
  type PayoutFeePlanPage,
  type DeadPayoutWebhookSummary,
  type PayoutWebhook,
  type PayoutWebhookAttempt,
  type PayoutWebhookDetail,
  type PayoutWebhookListQuery,
  type PayoutWebhookPage,
  type PayoutFeePreview,
  type ScreeningItem,
  type ScreeningPage,
  type ScreeningQuery,
  type AttentionItem,
  type AttentionPage,
  type AttentionQuery,
  type ApprovalItem,
  type ApprovalPage,
  type ApprovalQuery,
  PAYOUT_SORT_FIELDS,
  type PayoutDetail,
  type PayoutListQuery,
  type PayoutOptions,
  type PayoutPage,
  type PayoutsDashboard,
  type PayoutSummary,
} from "./model";

// Typed client for payout reads and writes (PAY-01 … PAY-07).

/** Whole-unit decimal strings (contract → Money): kept as strings, never parsed to numbers. */
const money = z.string().regex(/^\d+$/);
/** A destination as the BFF must send it: masked, so a raw number fails the parse instead of showing. */
const providerBalance = z.string().regex(/^-?\d+(?:\.\d{1,2})?$/);
const fundingAccount = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  provider: z.object({ id: z.number(), code: z.string(), name: z.string() }),
  account_type: z.enum(["B2C_SHORTCODE", "BANK_ACCOUNT", "AGGREGATOR_WALLET"]),
  identifier_masked: z.string().regex(/^••••••[A-Za-z0-9]{4}$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  low_balance_threshold: z.string().regex(/^\d+(?:\.00)?$/),
  version: z.string().min(1),
  available_balance: providerBalance.nullable(),
  source: z.enum(["BALANCE_QUERY", "RESULT_CALLBACK", "STATEMENT", "MANUAL"]).nullable(),
  reported_at: z.string().nullable(),
  below_threshold: z.boolean().nullable(),
  stale: z.boolean(),
  pending_balance_query: z
    .object({
      request_id: z.string(),
      status: z.literal("PENDING"),
      requested_at: z.string(),
    })
    .nullable(),
});
const fundingBalanceHistory = z.object({
  items: z.array(
    z.object({
      available_balance: providerBalance,
      source: z.enum(["BALANCE_QUERY", "RESULT_CALLBACK", "STATEMENT", "MANUAL"]),
      reported_at: z.string(),
    })
  ),
});
const fundingAccountsReply = z.object({
  items: z.array(fundingAccount),
  stale_after_seconds: z.number().int().positive(),
});
const provider = z.object({ id: z.number(), code: z.string(), name: z.string() });
const routingProvider = provider.extend({
  provider_type: z.string(),
  country_code: z.string().regex(/^[A-Z]{2}$/),
  status: z.string(),
  version: z.string().min(1),
});
const routeAccountSummary = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  provider,
  account_type: z.string(),
  identifier_masked: z.string().regex(/^••••••[A-Za-z0-9]{4}$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  status: z.string(),
});
const routingAccount = routeAccountSummary.extend({
  version: z.string().min(1),
});
const routeRow = z.object({
  id: z.number().int().positive(),
  country_code: z.string().regex(/^[A-Z]{2}$/),
  destination_type: z.string(),
  rail: z.string(),
  destination_provider_id: z.number().int().positive().nullable(),
  destination_provider: provider.nullable(),
  payout_account_id: z.number().int().positive(),
  payout_account: routeAccountSummary,
  min_amount: money,
  max_amount: money,
  priority: z.number().int().nonnegative(),
  active: z.boolean(),
  version: z.string().min(1),
});
const routeListReply = z.object({ items: z.array(routeRow) });
const routingOptionsReply = z.object({
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
  destination_types: z.array(z.string()),
  rails: z.array(z.string()),
  providers: z.array(routingProvider),
  funding_accounts: z.array(routingAccount),
  banks: z.array(
    z.object({
      id: z.number().int().positive(),
      code: z.string(),
      name: z.string(),
      country_code: z.string().regex(/^[A-Z]{2}$/),
      pesalink_enabled: z.boolean(),
      eft_enabled: z.boolean(),
      status: z.string(),
    })
  ),
});
const routePreviewReply = z.object({
  route: routeRow.nullable(),
  funding_account: routeAccountSummary.nullable(),
});
const payoutFeePlanBand = z.object({
  min_amount: money,
  max_amount: money.nullable(),
  fixed_fee: money,
  percent_bps: z.number().int().min(0).max(10000),
  min_fee: money,
  max_fee: money.nullable(),
});
const payoutFeePlan = z.object({
  id: z.number().int().positive(),
  code: z.string(),
  name: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  rounding_mode: z.enum(["HALF_UP", "UP", "DOWN"]),
  status: z.string(),
  status_description: z.string().nullable(),
  bands: z.array(payoutFeePlanBand),
  current_usage: z.number().int().nonnegative(),
  scheduled_usage: z.number().int().nonnegative(),
  created_at: z.string(),
  updated_at: z.string(),
});
const payoutFeePreview = z.object({
  amount: money,
  fee: money,
  total_debit: money,
  currency: z.string().regex(/^[A-Z]{3}$/),
  rounding_mode: z.enum(["HALF_UP", "UP", "DOWN"]),
  band: z.object({ min_amount: money, max_amount: money.nullable() }),
});
const webhookAttempt = z.object({
  attempt_no: z.number().int().positive(),
  http_status: z.number().int().nullable(),
  response_ms: z.number().int().nonnegative().nullable(),
  error_message: z.string().nullable(),
  attempted_at: z.string(),
});
const webhookSubject = z
  .object({
    type: z.enum(["PAYOUT", "PAYOUT_BATCH"]),
    public_id: z.string(),
    label: z.string(),
  })
  .nullable();
const payloadMaskedValue = z.string().regex(/^[^0-9]*(?:\d[^0-9]*){0,4}$/);
const payoutWebhookPayload = z.record(z.string(), z.unknown()).superRefine((payload, context) => {
  const inspect = (value: unknown, path: (string | number)[] = []) => {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => inspect(entry, [...path, index]));
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, nested] of Object.entries(value)) {
      const fieldPath = [...path, key];
      if (/(?:_enc|_hash|secret|token)$/i.test(key))
        context.addIssue({
          code: "custom",
          path: fieldPath,
          message: "Webhook payload must not contain secrets or encrypted fields",
        });
      if (/(?:phone|msisdn|account|destination|number)/i.test(key)) {
        const valid =
          nested === null ||
          (typeof nested === "string" && payloadMaskedValue.safeParse(nested).success);
        if (!valid)
          context.addIssue({
            code: "custom",
            path: fieldPath,
            message: "Webhook destination and number fields must stay masked",
          });
      }
      inspect(nested, fieldPath);
    }
  };
  inspect(payload);
});
const payoutWebhookRow = z.object({
  id: z.number().int().positive(),
  merchant_id: z.number().int().positive(),
  merchant_name: z.string(),
  webhook_url: z.string().url().nullable(),
  event_type: z.enum(PAYOUT_WEBHOOK_EVENTS),
  idempotency_key: z.string().min(1),
  subject: webhookSubject,
  status: z.enum(["PENDING", "DELIVERED", "FAILED", "DEAD"]),
  status_description: z.string().nullable(),
  next_attempt_at: z.string().nullable(),
  attempt_count: z.number().int().nonnegative(),
  last_attempt: webhookAttempt.nullable(),
  created_at: z.string(),
  version: z.string().min(1),
});
const payoutWebhookDetail = payoutWebhookRow.extend({
  payload: payoutWebhookPayload,
  attempts: z.array(webhookAttempt),
});
const payoutWebhookPage = createPaginatedSchema(payoutWebhookRow).extend({
  totals: z.record(z.string(), z.number().int().nonnegative()),
});
const deadPayoutWebhookSummary = z.object({
  count: z.number().int().nonnegative(),
  webhook_url: z.string().url().nullable(),
});
const masked = z.string().regex(/^[^0-9]*(\d[^0-9]*){0,4}$/, "Destinations must be masked");
const principal = z.object({ type: z.string(), name: z.string() }).nullable();

const row = z.object({
  public_id: z.string(),
  merchant_id: z.number(),
  merchant_name: z.string(),
  client_reference: z.string(),
  purpose: z.string(),
  origin_system: z.string(),
  origin_reference: z.string().nullable(),
  recipient_name: z.string(),
  destination_type: z.string(),
  destination_masked: masked,
  destination_institution: z.string().nullable(),
  rail: z.string().nullable(),
  provider: provider.nullable(),
  amount: money,
  fee_amount: money,
  total_debit: money,
  currency: z.string(),
  status: z.string(),
  failure_code: z.string().nullable(),
  failure_detail: z.string().nullable(),
  batch: z
    .object({ id: z.number(), public_id: z.string(), client_batch_reference: z.string() })
    .nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

const detail = row.extend({
  country_code: z.string(),
  narration: z.string().nullable(),
  scheduled_for: z.string().nullable(),
  requested_by: principal,
  funds_reserved_at: z.string().nullable(),
  submitted_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  route: z
    .object({
      id: z.number(),
      rail: z.string(),
      priority: z.number(),
      min_amount: money,
      max_amount: money,
    })
    .nullable(),
  funding_account: z
    .object({
      id: z.number(),
      name: z.string(),
      account_type: z.string(),
      provider_name: z.string(),
    })
    .nullable(),
  hold: z
    .object({
      reference: z.string(),
      status: z.string(),
      amount: money,
      created_at: z.string(),
      closed_at: z.string().nullable(),
    })
    .nullable(),
  attempts: z.array(
    z.object({
      attempt_no: z.number(),
      status: z.string(),
      rail: z.string(),
      provider,
      amount: money,
      request_id: z.string(),
      provider_transaction_id: z.string().nullable(),
      provider_result_code: z.string().nullable(),
      provider_result_desc: z.string().nullable(),
      failure_is_final: z.boolean().nullable(),
      recipient_name_returned: z.string().nullable(),
      provider_fee: money.nullable(),
      status_check_count: z.number(),
      submitted_at: z.string().nullable(),
      completed_at: z.string().nullable(),
      events: z.array(
        z.object({
          from_status: z.string().nullable(),
          to_status: z.string(),
          source: z.string(),
          provider_result_code: z.string().nullable(),
          detail: z.record(z.string(), z.unknown()).nullable(),
          actor: z.string().nullable(),
          created_at: z.string(),
        })
      ),
      messages: z.array(
        z.object({
          id: z.number(),
          message_type: z.string(),
          provider_message_id: z.string(),
          received_at: z.string(),
          processed_at: z.string().nullable(),
          raw_payload: z.unknown(),
        })
      ),
    })
  ),
  approvals: z.array(
    z.object({
      decision: z.string(),
      approver: principal,
      comment: z.string().nullable(),
      decided_at: z.string(),
    })
  ),
  screening: z.array(
    z.object({
      screening_type: z.string(),
      vendor: z.string(),
      vendor_reference: z.string().nullable(),
      result: z.string(),
      review_outcome: z.string().nullable(),
      reviewed_by: z.string().nullable(),
      checked_at: z.string(),
    })
  ),
  webhooks: z.array(
    z.object({
      id: z.number(),
      event_type: z.string(),
      status: z.string(),
      attempt_count: z.number(),
      next_attempt_at: z.string().nullable(),
      delivered_at: z.string().nullable(),
      created_at: z.string(),
    })
  ),
});

const options = z.object({
  merchants: z.array(z.object({ id: z.number(), name: z.string() })),
  providers: z.array(provider),
  currencies: z.array(z.string()),
  upload_merchants: z.array(z.object({ id: z.number(), name: z.string(), currency: z.string() })),
  beneficiary_merchants: z.array(
    z.object({ id: z.number(), name: z.string(), country_code: z.string() })
  ),
  banks: z.array(z.object({ code: z.string(), name: z.string(), country_code: z.string() })),
  mobile_providers: z.array(
    z.object({ code: z.string(), name: z.string(), country_code: z.string() })
  ),
});

const beneficiaryEnquiry = z.object({
  id: z.number(),
  provider: z.string(),
  result: z.string(),
  returned_name: z.string().nullable(),
  match_score: z.number().nullable(),
  requested_at: z.string(),
});
const beneficiaryRowShape = z.object({
  public_id: z.string(),
  merchant_id: z.number(),
  merchant_name: z.string(),
  destination_type: z.string(),
  country_code: z.string(),
  display_name: z.string(),
  destination_masked: z.string(),
  institution: z.object({ code: z.string(), name: z.string() }).nullable(),
  verified_name: z.string().nullable(),
  verification_status: z.string(),
  verified_at: z.string().nullable(),
  is_settlement_account: z.boolean(),
  status: z.string(),
  status_description: z.string().nullable(),
  created_by: principal,
  last_enquiry: beneficiaryEnquiry.omit({ id: true, provider: true }).nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
function validateBeneficiaryMask(
  item: z.infer<typeof beneficiaryRowShape>,
  context: z.RefinementCtx
) {
  const mask = item.destination_masked;
  const valid = ["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE"].includes(item.destination_type)
    ? mask.replace(/\D/g, "").length === 4
    : item.destination_type === "TILL"
      ? /^\d{5,7}$/.test(mask)
      : item.destination_type === "PAYBILL"
        ? /^\d{5,7} · ••••.{0,4}$/.test(mask)
        : false;
  if (!valid)
    context.addIssue({
      code: "custom",
      path: ["destination_masked"],
      message: "Destination values must stay masked",
    });
}
const beneficiaryRow = beneficiaryRowShape.superRefine(validateBeneficiaryMask);
const beneficiaryDetail = beneficiaryRowShape
  .extend({
    enquiries: z.array(beneficiaryEnquiry),
    payouts: z.object({ count: z.number(), last_at: z.string().nullable() }),
  })
  .superRefine(validateBeneficiaryMask);

const moneyCount = z.object({ count: z.number(), amount: money });
const batchRow = z.object({
  public_id: z.string(),
  merchant_id: z.number(),
  merchant_name: z.string(),
  client_batch_reference: z.string(),
  source: z.string(),
  file_name: z.string().nullable(),
  currency: z.string(),
  item_count: z.number(),
  total_amount: money,
  status: z.string(),
  created_by: z.object({ type: z.string(), name: z.string() }),
  summary: z.object({ succeeded: moneyCount, failed: moneyCount, pending: moneyCount }),
  created_at: z.string(),
  updated_at: z.string(),
  completed_at: z.string().nullable(),
});
const batchDetail = batchRow.extend({
  validation: z.object({
    rows: z.number(),
    invalid_rows: z.number(),
    errors: z.array(
      z.object({ row: z.number(), field: z.string(), code: z.string(), message: z.string() })
    ),
  }),
  rejected_by: z.enum(["VALIDATION", "APPROVER"]).nullable(),
  can_cancel: z.boolean(),
});

function toBatch(item: z.infer<typeof batchRow>): BatchSummary {
  return {
    publicId: item.public_id,
    merchantId: item.merchant_id,
    merchantName: item.merchant_name,
    clientBatchReference: item.client_batch_reference,
    source: item.source,
    fileName: item.file_name,
    currency: item.currency,
    itemCount: item.item_count,
    totalAmount: item.total_amount,
    status: item.status,
    createdBy: item.created_by,
    summary: item.summary,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    completedAt: item.completed_at,
  };
}

function toBeneficiary(item: z.infer<typeof beneficiaryRow>): BeneficiarySummary {
  return {
    publicId: item.public_id,
    merchantId: item.merchant_id,
    merchantName: item.merchant_name,
    destinationType: item.destination_type,
    countryCode: item.country_code,
    displayName: item.display_name,
    destinationMasked: item.destination_masked,
    institution: item.institution,
    verifiedName: item.verified_name,
    verificationStatus: item.verification_status,
    verifiedAt: item.verified_at,
    isSettlementAccount: item.is_settlement_account,
    status: item.status,
    statusDescription: item.status_description,
    createdBy: item.created_by,
    lastEnquiry: item.last_enquiry && {
      result: item.last_enquiry.result,
      returnedName: item.last_enquiry.returned_name,
      matchScore: item.last_enquiry.match_score,
      requestedAt: item.last_enquiry.requested_at,
    },
    createdAt: item.created_at,
    updatedAt: item.updated_at,
  };
}

export function mapBeneficiaryResponse(input: unknown): BeneficiarySummary {
  return toBeneficiary(beneficiaryRow.parse(input));
}

function toBeneficiaryDetail(item: z.infer<typeof beneficiaryDetail>): BeneficiaryDetail {
  return {
    ...toBeneficiary(item),
    enquiries: item.enquiries.map((enquiry) => ({
      id: enquiry.id,
      provider: enquiry.provider,
      result: enquiry.result,
      returnedName: enquiry.returned_name,
      matchScore: enquiry.match_score,
      requestedAt: enquiry.requested_at,
    })),
    payouts: { count: item.payouts.count, lastAt: item.payouts.last_at },
  };
}

export function toBatchDetail(item: z.infer<typeof batchDetail>): BatchDetail {
  return {
    ...toBatch(item),
    validation: {
      rows: item.validation.rows,
      invalidRows: item.validation.invalid_rows,
      errors: item.validation.errors,
    },
    rejectedBy: item.rejected_by,
    canCancel: item.can_cancel,
  };
}
/** The detail a write hands back, parsed only when the BFF succeeded. */
export const batchDetailSchema = batchDetail;

const approvalItem = z.object({
  subject_type: z.enum(["PAYOUT", "BATCH"]),
  public_id: z.string(),
  reference: z.string(),
  queue: z.enum(["STAFF", "MERCHANT"]),
  merchant_id: z.number(),
  merchant_name: z.string(),
  origin_system: z.string(),
  maker: principal,
  amount: money,
  fee_amount: money,
  total_debit: money,
  currency: z.string(),
  item_count: z.number(),
  beneficiary: z
    .object({
      recipient_name: z.string(),
      destination_masked: masked,
      destination_institution: z.string().nullable(),
      verification_status: z.string().nullable(),
    })
    .nullable(),
  screening: z.array(
    z.object({
      screening_type: z.string(),
      result: z.string(),
      review_outcome: z.string().nullable(),
    })
  ),
  merchant_today: z.object({ debited: money, daily_limit: money, currency: z.string() }),
  waiting_since: z.string(),
  updated_at: z.string(),
  screening_open: z.boolean(),
  can_decide: z.boolean(),
  cannot_decide_reason: z.string().nullable(),
});

function toApproval(item: z.infer<typeof approvalItem>): ApprovalItem {
  return {
    subjectType: item.subject_type,
    publicId: item.public_id,
    reference: item.reference,
    queue: item.queue,
    merchantId: item.merchant_id,
    merchantName: item.merchant_name,
    originSystem: item.origin_system,
    maker: item.maker,
    amount: item.amount,
    feeAmount: item.fee_amount,
    totalDebit: item.total_debit,
    currency: item.currency,
    itemCount: item.item_count,
    beneficiary: item.beneficiary && {
      recipientName: item.beneficiary.recipient_name,
      destinationMasked: item.beneficiary.destination_masked,
      destinationInstitution: item.beneficiary.destination_institution,
      verificationStatus: item.beneficiary.verification_status,
    },
    screening: item.screening.map((row) => ({
      screeningType: row.screening_type,
      result: row.result,
      reviewOutcome: row.review_outcome,
    })),
    merchantToday: {
      debited: item.merchant_today.debited,
      dailyLimit: item.merchant_today.daily_limit,
      currency: item.merchant_today.currency,
    },
    waitingSince: item.waiting_since,
    updatedAt: item.updated_at,
    screeningOpen: item.screening_open,
    canDecide: item.can_decide,
    cannotDecideReason: item.cannot_decide_reason,
  };
}

const attentionItem = row.extend({
  reason: z.enum(["UNKNOWN", "STUCK", "RETRYABLE"]),
  attempt: z.object({
    attempt_no: z.number(),
    status: z.string(),
    provider,
    request_id: z.string(),
    provider_result_code: z.string().nullable(),
    provider_result_desc: z.string().nullable(),
    failure_is_final: z.boolean().nullable(),
    submitted_at: z.string().nullable(),
    status_check_count: z.number(),
    last_status_check_at: z.string().nullable(),
  }),
  max_unknown_age_seconds: z.number().nullable(),
  can_status_query: z.boolean(),
  can_retry: z.boolean(),
});

function toAttention(item: z.infer<typeof attentionItem>): AttentionItem {
  return {
    ...toSummary(item),
    reason: item.reason,
    attempt: {
      attemptNo: item.attempt.attempt_no,
      status: item.attempt.status,
      provider: item.attempt.provider,
      requestId: item.attempt.request_id,
      resultCode: item.attempt.provider_result_code,
      resultDesc: item.attempt.provider_result_desc,
      failureIsFinal: item.attempt.failure_is_final,
      submittedAt: item.attempt.submitted_at,
      statusCheckCount: item.attempt.status_check_count,
      lastStatusCheckAt: item.attempt.last_status_check_at,
    },
    maxUnknownAgeSeconds: item.max_unknown_age_seconds,
    canStatusQuery: item.can_status_query,
    canRetry: item.can_retry,
  };
}

const screeningItem = z.object({
  id: z.number(),
  screening_type: z.string(),
  vendor: z.string(),
  vendor_reference: z.string().nullable(),
  result: z.string(),
  checked_at: z.string(),
  review_outcome: z.string().nullable(),
  reviewed_by: z.string().nullable(),
  payout: z.object({
    public_id: z.string(),
    client_reference: z.string(),
    merchant_id: z.number(),
    merchant_name: z.string(),
    recipient_name: z.string(),
    destination_masked: masked,
    amount: money,
    currency: z.string(),
    status: z.string(),
    maker: principal,
  }),
  other_open: z.number(),
  can_review: z.boolean(),
  cannot_review_reason: z.string().nullable(),
});

function toScreening(item: z.infer<typeof screeningItem>): ScreeningItem {
  return {
    id: item.id,
    screeningType: item.screening_type,
    vendor: item.vendor,
    vendorReference: item.vendor_reference,
    result: item.result,
    checkedAt: item.checked_at,
    reviewOutcome: item.review_outcome,
    reviewedBy: item.reviewed_by,
    payout: {
      publicId: item.payout.public_id,
      clientReference: item.payout.client_reference,
      merchantId: item.payout.merchant_id,
      merchantName: item.payout.merchant_name,
      recipientName: item.payout.recipient_name,
      destinationMasked: item.payout.destination_masked,
      amount: item.payout.amount,
      currency: item.payout.currency,
      status: item.payout.status,
      maker: item.payout.maker,
    },
    otherOpen: item.other_open,
    canReview: item.can_review,
    cannotReviewReason: item.cannot_review_reason,
  };
}

/** A write's reply: the envelope as sent, refusals and field errors included. */
const writeReply = createEnvelopeSchema(z.unknown());

function toRoutingAccount(item: z.infer<typeof routingAccount>) {
  return {
    id: item.id,
    name: item.name,
    provider: item.provider,
    accountType: item.account_type,
    identifierMasked: item.identifier_masked,
    currency: item.currency,
    status: item.status,
    version: item.version,
  };
}

function toRouteAccount(item: z.infer<typeof routeAccountSummary>): PayoutRouteAccount {
  return {
    id: item.id,
    name: item.name,
    provider: item.provider,
    accountType: item.account_type,
    identifierMasked: item.identifier_masked,
    currency: item.currency,
    status: item.status,
  };
}

function toPayoutRoute(item: z.infer<typeof routeRow>): PayoutRoute {
  return {
    id: item.id,
    countryCode: item.country_code,
    destinationType: item.destination_type,
    rail: item.rail,
    destinationProviderId: item.destination_provider_id,
    destinationProvider: item.destination_provider,
    payoutAccountId: item.payout_account_id,
    payoutAccount: toRouteAccount(item.payout_account),
    minAmount: item.min_amount,
    maxAmount: item.max_amount,
    priority: item.priority,
    active: item.active,
    version: item.version,
  };
}

function toPayoutFeePlan(item: z.infer<typeof payoutFeePlan>): PayoutFeePlan {
  return {
    id: item.id,
    code: item.code,
    name: item.name,
    currency: item.currency,
    roundingMode: item.rounding_mode,
    status: item.status,
    statusDescription: item.status_description,
    bands: item.bands.map((band) => ({
      minAmount: band.min_amount,
      maxAmount: band.max_amount,
      fixedFee: band.fixed_fee,
      percentBps: band.percent_bps,
      minFee: band.min_fee,
      maxFee: band.max_fee,
    })),
    currentUsage: item.current_usage,
    scheduledUsage: item.scheduled_usage,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
  };
}

function toPayoutWebhookAttempt(item: z.infer<typeof webhookAttempt>): PayoutWebhookAttempt {
  return {
    attemptNo: item.attempt_no,
    httpStatus: item.http_status,
    responseMs: item.response_ms,
    errorMessage: item.error_message,
    attemptedAt: item.attempted_at,
  };
}

function toPayoutWebhook(item: z.infer<typeof payoutWebhookRow>): PayoutWebhook {
  return {
    id: item.id,
    merchantId: item.merchant_id,
    merchantName: item.merchant_name,
    webhookUrl: item.webhook_url,
    eventType: item.event_type,
    idempotencyKey: item.idempotency_key,
    subject: item.subject && {
      type: item.subject.type,
      publicId: item.subject.public_id,
      label: item.subject.label,
    },
    status: item.status,
    statusDescription: item.status_description,
    nextAttemptAt: item.next_attempt_at,
    attemptCount: item.attempt_count,
    lastAttempt: item.last_attempt ? toPayoutWebhookAttempt(item.last_attempt) : null,
    createdAt: item.created_at,
    version: item.version,
  };
}

function toPayoutWebhookDetail(item: z.infer<typeof payoutWebhookDetail>): PayoutWebhookDetail {
  return {
    ...toPayoutWebhook(item),
    payload: item.payload,
    attempts: item.attempts.map(toPayoutWebhookAttempt),
  };
}

function payoutWebhookListParams(query: PayoutWebhookListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
  };
  const filters: [string, string | number | undefined][] = [
    ["status", query.status],
    ["event_type", query.eventType],
    ["merchant_id", query.merchantId],
    ["search", query.search?.trim()],
  ];
  for (const [key, value] of filters) if (value) params[key] = value;
  const sort = sortParam(query.sort, PAYOUT_WEBHOOK_SORT_FIELDS);
  if (sort) params.sort = sort;
  if (query.fromDay || query.toDay) {
    const range = eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay);
    params.from = range.from;
    params.to = range.to;
  }
  return params;
}

function toSummary(item: z.infer<typeof row>): PayoutSummary {
  return {
    publicId: item.public_id,
    merchantId: item.merchant_id,
    merchantName: item.merchant_name,
    clientReference: item.client_reference,
    purpose: item.purpose,
    originSystem: item.origin_system,
    originReference: item.origin_reference,
    recipientName: item.recipient_name,
    destinationType: item.destination_type,
    destinationMasked: item.destination_masked,
    destinationInstitution: item.destination_institution,
    rail: item.rail,
    provider: item.provider,
    amount: item.amount,
    feeAmount: item.fee_amount,
    totalDebit: item.total_debit,
    currency: item.currency,
    status: item.status,
    failureCode: item.failure_code,
    failureDetail: item.failure_detail,
    batch: item.batch && {
      id: item.batch.id,
      publicId: item.batch.public_id,
      clientBatchReference: item.batch.client_batch_reference,
    },
    createdAt: item.created_at,
    updatedAt: item.updated_at,
  };
}

function listParams(query: PayoutListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
  };
  const filters: [string, string | number | undefined][] = [
    ["status", query.status],
    ["merchant_id", query.merchantId],
    ["rail", query.rail],
    ["destination_type", query.destinationType],
    ["origin_system", query.originSystem],
    ["purpose", query.purpose],
    ["provider_id", query.providerId],
    ["batch_id", query.batchId],
    ["currency", query.currency],
    ["failure_code", query.failureCode],
    ["search", query.search?.trim()],
  ];
  for (const [key, value] of filters) if (value) params[key] = value;
  const sort = sortParam(query.sort, PAYOUT_SORT_FIELDS);
  if (sort) params.sort = sort;
  if (query.fromDay || query.toDay) {
    const range = eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay);
    params.from = range.from;
    params.to = range.to;
  }
  return params;
}

// Payouts dashboard (contract → Payouts dashboard, PAY-11): money parsed as whole-unit strings, so
// a float or a fraction is refused here whatever the transport did.
const dashboardMoney = z.object({ currency: z.string(), count: z.number().int(), amount: money });
const instant = z.string().nullable();
const rate = z.number().int().min(0).max(10000).nullable();
/** The figures compared with the previous period. */
const dashboardFigures = z.object({
  paid_out: z.array(dashboardMoney.extend({ fee_amount: money })),
  success_rate: z.object({ success: z.number().int(), ended: z.number().int(), rate_bps: rate }),
  completion_seconds: z.object({
    count: z.number().int(),
    p50: z.number().int().nonnegative().nullable(),
    p95: z.number().int().nonnegative().nullable(),
  }),
});
const dashboardSchema = z.object({
  payouts: z.object({
    total: z.number().int(),
    by_status: z.record(z.string(), z.number().int()),
    by_rail: z.array(z.object({ rail: z.string(), count: z.number().int() })),
  }),
  provider_success: z.array(
    z.object({
      provider: z.object({ id: z.number(), code: z.string(), name: z.string() }),
      success: z.number().int(),
      failed: z.number().int(),
      returned: z.number().int(),
      unknown: z.number().int(),
      success_rate_bps: rate,
    })
  ),
  approvals: z.object({
    STAFF: z.object({ count: z.number().int(), oldest_waiting_since: instant }),
    MERCHANT: z.object({ count: z.number().int(), oldest_waiting_since: instant }),
  }),
  attention: z.object({
    UNKNOWN: z.number().int(),
    STUCK: z.number().int(),
    RETRYABLE: z.number().int(),
  }),
  screening: z.object({
    open: z.number().int(),
    hit: z.number().int(),
    review: z.number().int(),
    oldest_checked_at: instant,
  }),
  float: z.object({
    accounts: z.number().int(),
    below_threshold: z.number().int(),
    stale: z.number().int(),
  }),
  webhooks: z.object({
    failed: z.number().int(),
    dead: z.number().int(),
    by_merchant: z.array(
      z.object({
        merchant_id: z.number(),
        merchant_name: z.string(),
        failed: z.number().int(),
        dead: z.number().int(),
      })
    ),
  }),
  ...dashboardFigures.shape,
  failure_codes: z.array(z.object({ failure_code: z.string(), count: z.number().int() })),
  top_merchants: z.array(
    dashboardMoney.extend({ merchant_id: z.number(), merchant_name: z.string() })
  ),
  series: z.object({
    unit: z.enum(["hour", "day", "week"]),
    buckets: z.array(
      z.object({ start: z.string(), paid: z.array(dashboardMoney), success_rate_bps: rate })
    ),
  }),
  previous: dashboardFigures.extend({
    from: z.string(),
    to: z.string(),
    series: z.object({
      buckets: z.array(z.object({ start: z.string(), paid: z.array(dashboardMoney) })),
    }),
  }),
});

/** The BFF's dashboard as the view model; nothing is added up here. */
export function toPayoutsDashboard(data: z.infer<typeof dashboardSchema>): PayoutsDashboard {
  const money = ({ currency, count, amount }: z.infer<typeof dashboardMoney>) => ({
    currency,
    count,
    amount,
  });
  const toFigures = (row: z.infer<typeof dashboardFigures>) => ({
    paidOut: row.paid_out.map((item) => ({ ...money(item), feeAmount: item.fee_amount })),
    successRate: {
      success: row.success_rate.success,
      ended: row.success_rate.ended,
      rateBps: row.success_rate.rate_bps,
    },
    completionSeconds: row.completion_seconds,
  });
  const queue = (row: { count: number; oldest_waiting_since: string | null }) => ({
    count: row.count,
    oldestWaitingSince: row.oldest_waiting_since,
  });
  return {
    payouts: {
      total: data.payouts.total,
      byStatus: data.payouts.by_status,
      byRail: data.payouts.by_rail,
    },
    providerSuccess: data.provider_success.map((row) => ({
      provider: row.provider,
      success: row.success,
      failed: row.failed,
      returned: row.returned,
      unknown: row.unknown,
      successRateBps: row.success_rate_bps,
    })),
    approvals: { STAFF: queue(data.approvals.STAFF), MERCHANT: queue(data.approvals.MERCHANT) },
    attention: data.attention,
    screening: {
      open: data.screening.open,
      hit: data.screening.hit,
      review: data.screening.review,
      oldestCheckedAt: data.screening.oldest_checked_at,
    },
    float: {
      accounts: data.float.accounts,
      belowThreshold: data.float.below_threshold,
      stale: data.float.stale,
    },
    webhooks: {
      failed: data.webhooks.failed,
      dead: data.webhooks.dead,
      byMerchant: data.webhooks.by_merchant.map((row) => ({
        merchantId: row.merchant_id,
        merchantName: row.merchant_name,
        failed: row.failed,
        dead: row.dead,
      })),
    },
    ...toFigures(data),
    failureCodes: data.failure_codes.map((row) => ({
      failureCode: row.failure_code,
      count: row.count,
    })),
    topMerchants: data.top_merchants.map((row) => ({
      ...money(row),
      merchantId: row.merchant_id,
      merchantName: row.merchant_name,
    })),
    series: {
      unit: data.series.unit,
      buckets: data.series.buckets.map((bucket) => ({
        start: bucket.start,
        paid: bucket.paid.map(money),
        successRateBps: bucket.success_rate_bps,
      })),
    },
    previous: {
      ...toFigures(data.previous),
      from: data.previous.from,
      to: data.previous.to,
      series: {
        buckets: data.previous.series.buckets.map((bucket) => ({
          start: bucket.start,
          paid: bucket.paid.map(money),
        })),
      },
    },
  };
}

export function createPayoutsApi(client: ApiClient, token: string) {
  async function get<T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T,
    query?: Record<string, string | number>
  ): Promise<z.infer<T> | null> {
    const reply = (await client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.unknown())
    )) as { resultCode: number; success: boolean; message: string; data: unknown };
    if (reply.resultCode === 404) return null;
    if (!reply.success || reply.data === null) throw new Error(reply.message);
    // Parsed here, whatever the transport did: an unmasked destination or a float amount is refused.
    return schema.parse(reply.data);
  }

  return {
    /** PAY-11: the BFF's figures for a period of EAT days (`to` inclusive), and the state now. */
    async dashboard(fromDay: string, toDay: string): Promise<PayoutsDashboard> {
      const data = await get(
        "/payouts/dashboard",
        "/payouts/dashboard",
        dashboardSchema,
        eatDayToUtcRange(fromDay, toDay)
      );
      if (!data) throw new Error("The payouts dashboard was not found");
      return toPayoutsDashboard(data);
    },
    async fundingAccounts(): Promise<FundingAccounts> {
      const data = await get(
        "/payouts/funding-accounts",
        "/payouts/funding-accounts",
        fundingAccountsReply
      );
      if (!data) throw new Error("Not found");
      return {
        accounts: data.items.map((item): FundingAccount => ({
          id: item.id,
          name: item.name,
          providerCode: item.provider.code,
          providerName: item.provider.name,
          accountType: item.account_type,
          identifierMasked: item.identifier_masked,
          currency: item.currency,
          lowBalanceThreshold: item.low_balance_threshold,
          version: item.version,
          availableBalance: item.available_balance,
          balanceSource: item.source,
          reportedAt: item.reported_at,
          belowThreshold: item.below_threshold,
          stale: item.stale,
          pendingBalanceQuery: item.pending_balance_query
            ? {
                requestId: item.pending_balance_query.request_id,
                status: item.pending_balance_query.status,
                requestedAt: item.pending_balance_query.requested_at,
              }
            : null,
        })),
        staleAfterSeconds: data.stale_after_seconds,
      };
    },
    async fundingAccountBalances(id: number): Promise<FundingBalanceHistoryItem[]> {
      const data = await get(
        `/payouts/funding-accounts/${id}/balances`,
        "/payouts/funding-accounts/:id/balances",
        fundingBalanceHistory
      );
      if (!data) throw new Error("Not found");
      return data.items.map((item) => ({
        availableBalance: item.available_balance,
        source: item.source,
        reportedAt: item.reported_at,
      }));
    },
    async payoutRoutes(): Promise<PayoutRoutePage> {
      const data = await get("/payouts/routes", "/payouts/routes", routeListReply);
      if (!data) throw new Error("Not found");
      return { items: data.items.map(toPayoutRoute) };
    },
    async payoutRoutingOptions(): Promise<PayoutRoutingOptions> {
      const data = await get(
        "/payouts/routes/options",
        "/payouts/routes/options",
        routingOptionsReply
      );
      if (!data) throw new Error("Not found");
      return {
        countries: data.countries,
        destinationTypes: data.destination_types,
        rails: data.rails,
        providers: data.providers.map((item) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          providerType: item.provider_type,
          countryCode: item.country_code,
          status: item.status,
          version: item.version,
        })),
        fundingAccounts: data.funding_accounts.map(toRoutingAccount),
        banks: data.banks.map((item) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          countryCode: item.country_code,
          pesalinkEnabled: item.pesalink_enabled,
          eftEnabled: item.eft_enabled,
          status: item.status,
        })),
      };
    },
    async previewPayoutRoute(body: PayoutRoutePreviewInput): Promise<PayoutRoutePreview> {
      const reply = await client.request(
        {
          method: "POST",
          path: "/payouts/routes/preview",
          routeTemplate: "/payouts/routes/preview",
          token,
          body,
        },
        createEnvelopeSchema(routePreviewReply)
      );
      if (!reply.success || reply.data === null) throw new Error(reply.message);
      return {
        route: reply.data.route ? toPayoutRoute(reply.data.route) : null,
        fundingAccount: reply.data.funding_account
          ? toRouteAccount(reply.data.funding_account)
          : null,
      };
    },
    createPayoutRoute(body: PayoutRouteWriteBody, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: "/payouts/routes",
          routeTemplate: "/payouts/routes",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    updatePayoutRoute(id: number, body: PayoutRouteWriteBody, idempotencyKey: string) {
      return client.request(
        {
          method: "PATCH",
          path: `/payouts/routes/${id}`,
          routeTemplate: "/payouts/routes/:id",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    updateFundingAccountStatus(
      id: number,
      body: { status: string; version: string; reason: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "PATCH",
          path: `/payouts/funding-accounts/${id}/status`,
          routeTemplate: "/payouts/funding-accounts/:id/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    updatePayoutProviderStatus(
      id: number,
      body: { status: string; version: string; reason: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "PATCH",
          path: `/payouts/providers/${id}/status`,
          routeTemplate: "/payouts/providers/:id/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async payoutFeePlans(query: PayoutFeePlanListQuery): Promise<PayoutFeePlanPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      };
      if (query.status) params.status = query.status;
      if (query.currency) params.currency = query.currency;
      if (query.search?.trim()) params.search = query.search.trim();
      const sort = sortParam(query.sort, PAYOUT_FEE_PLAN_SORT_FIELDS);
      if (sort) params.sort = sort;
      const data = await get(
        "/payouts/fee-plans",
        "/payouts/fee-plans",
        createPaginatedSchema(payoutFeePlan).extend({
          totals: z.record(z.string(), z.number()),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toPayoutFeePlan) };
    },
    async payoutFeePlan(id: number): Promise<PayoutFeePlanDetail | null> {
      const item = await get(
        `/payouts/fee-plans/${id}`,
        "/payouts/fee-plans/:id",
        payoutFeePlan.extend({
          usage: z.array(
            z.object({
              merchant_id: z.number(),
              merchant_name: z.string(),
              destination_type: z.string().nullable(),
              effective_from: z.string(),
              effective_to: z.string().nullable(),
              current: z.boolean(),
              scheduled: z.boolean(),
            })
          ),
        })
      );
      return (
        item && {
          ...toPayoutFeePlan(item),
          usage: item.usage.map((use) => ({
            merchantId: use.merchant_id,
            merchantName: use.merchant_name,
            destinationType: use.destination_type,
            effectiveFrom: use.effective_from,
            effectiveTo: use.effective_to,
            current: use.current,
            scheduled: use.scheduled,
          })),
        }
      );
    },
    async payoutWebhooks(query: PayoutWebhookListQuery): Promise<PayoutWebhookPage> {
      const data = await get(
        "/payouts/webhooks",
        "/payouts/webhooks",
        payoutWebhookPage,
        payoutWebhookListParams(query)
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toPayoutWebhook) };
    },
    async payoutWebhook(id: number): Promise<PayoutWebhookDetail | null> {
      const item = await get(
        `/payouts/webhooks/${id}`,
        "/payouts/webhooks/:id",
        payoutWebhookDetail
      );
      return item ? toPayoutWebhookDetail(item) : null;
    },
    async deadPayoutWebhooks(merchantId: number): Promise<DeadPayoutWebhookSummary | null> {
      const item = await get(
        `/payouts/merchants/${merchantId}/webhooks/dead`,
        "/payouts/merchants/:merchantId/webhooks/dead",
        deadPayoutWebhookSummary
      );
      return item && { count: item.count, webhookUrl: item.webhook_url };
    },
    resendPayoutWebhook(id: number, version: string, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/webhooks/${id}/resend`,
          routeTemplate: "/payouts/webhooks/:id/resend",
          token,
          body: { version },
          idempotencyKey,
        },
        writeReply
      );
    },
    resendDeadPayoutWebhooks(merchantId: number, expectedCount: number, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/merchants/${merchantId}/webhooks/resend-dead`,
          routeTemplate: "/payouts/merchants/:merchantId/webhooks/resend-dead",
          token,
          body: { expected_count: expectedCount },
          idempotencyKey,
        },
        writeReply
      );
    },
    createPayoutFeePlan(body: Record<string, unknown>, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: "/payouts/fee-plans",
          routeTemplate: "/payouts/fee-plans",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    setPayoutFeePlanStatus(
      id: number,
      body: { status: "ACTIVE" | "DISABLED"; reason: string; updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/fee-plans/${id}/status`,
          routeTemplate: "/payouts/fee-plans/:id/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async previewPayoutFeePlan(
      id: number,
      amount: string
    ): Promise<
      | { ok: true; preview: PayoutFeePreview }
      | { ok: false; message: string; errorCode: string | null }
    > {
      const reply = (await client.request(
        {
          method: "POST",
          path: `/payouts/fee-plans/${id}/preview`,
          routeTemplate: "/payouts/fee-plans/:id/preview",
          token,
          body: { amount },
          idempotencyKey: crypto.randomUUID(),
        },
        createEnvelopeSchema(z.unknown())
      )) as {
        success: boolean;
        message: string;
        data: unknown;
        errorCode?: string | null;
      };
      if (!reply.success)
        return { ok: false, message: reply.message, errorCode: reply.errorCode ?? null };
      const data = payoutFeePreview.parse(reply.data);
      return {
        ok: true,
        preview: {
          amount: data.amount,
          fee: data.fee,
          totalDebit: data.total_debit,
          currency: data.currency,
          roundingMode: data.rounding_mode,
          band: { minAmount: data.band.min_amount, maxAmount: data.band.max_amount },
        },
      };
    },
    queryFundingAccountBalance(id: number, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/funding-accounts/${id}/balance-query`,
          routeTemplate: "/payouts/funding-accounts/:id/balance-query",
          token,
          body: {},
          idempotencyKey,
        },
        writeReply
      );
    },
    setFundingAccountThreshold(
      id: number,
      body: { low_balance_threshold: string; version: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "PATCH",
          path: `/payouts/funding-accounts/${id}/threshold`,
          routeTemplate: "/payouts/funding-accounts/:id/threshold",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async options(): Promise<PayoutOptions> {
      const data = await get("/payouts/options", "/payouts/options", options);
      if (!data) throw new Error("Not found");
      return {
        merchants: data.merchants,
        providers: data.providers,
        currencies: data.currencies,
        uploadMerchants: data.upload_merchants,
        beneficiaryMerchants: data.beneficiary_merchants.map((merchant) => ({
          id: merchant.id,
          name: merchant.name,
          countryCode: merchant.country_code,
        })),
        banks: data.banks.map((bank) => ({
          code: bank.code,
          name: bank.name,
          countryCode: bank.country_code,
        })),
        mobileProviders: data.mobile_providers.map((item) => ({
          code: item.code,
          name: item.name,
          countryCode: item.country_code,
        })),
      };
    },
    async payouts(query: PayoutListQuery): Promise<PayoutPage> {
      const data = await get(
        "/payouts",
        "/payouts",
        createPaginatedSchema(row).extend({
          totals: z.record(z.string(), z.number()),
          money: moneyCardsSchema(["total", "paid", "in_flight"]),
        }),
        listParams(query)
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toSummary), money: toMoneyCards(data.money) };
    },
    async beneficiaries(query: BeneficiaryQuery): Promise<BeneficiaryPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      };
      if (query.search?.trim()) params.search = query.search.trim();
      if (query.merchantId) params.merchant_id = query.merchantId;
      if (query.destinationType) params.destination_type = query.destinationType;
      if (query.verificationStatus) params.verification_status = query.verificationStatus;
      if (query.status) params.status = query.status;
      const sort = sortParam(query.sort, BENEFICIARY_SORT_FIELDS);
      if (sort) params.sort = sort;
      const data = await get(
        "/payouts/beneficiaries",
        "/payouts/beneficiaries",
        createPaginatedSchema(beneficiaryRow).extend({
          totals: z.record(z.string(), z.number()),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toBeneficiary) };
    },
    async beneficiary(publicId: string): Promise<BeneficiaryDetail | null> {
      const item = await get(
        `/payouts/beneficiaries/${encodeURIComponent(publicId)}`,
        "/payouts/beneficiaries/:publicId",
        beneficiaryDetail
      );
      return item ? toBeneficiaryDetail(item) : null;
    },
    addBeneficiary(body: BeneficiaryCreateBody, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: "/payouts/beneficiaries",
          routeTemplate: "/payouts/beneficiaries",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    runBeneficiaryNameEnquiry(
      publicId: string,
      body: { updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/beneficiaries/${encodeURIComponent(publicId)}/name-enquiry`,
          routeTemplate: "/payouts/beneficiaries/:publicId/name-enquiry",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    setBeneficiaryStatus(
      publicId: string,
      body: { status: "ACTIVE" | "DISABLED"; reason: string; updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/beneficiaries/${encodeURIComponent(publicId)}/status`,
          routeTemplate: "/payouts/beneficiaries/:publicId/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async batches(query: BatchListQuery): Promise<BatchPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      };
      if (query.status) params.status = query.status;
      if (query.merchantId) params.merchant_id = query.merchantId;
      if (query.search?.trim()) params.search = query.search.trim();
      const sort = sortParam(query.sort, BATCH_SORT_FIELDS);
      if (sort) params.sort = sort;
      if (query.fromDay || query.toDay) {
        const range = eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay);
        params.from = range.from;
        params.to = range.to;
      }
      const data = await get(
        "/payouts/batches",
        "/payouts/batches",
        createPaginatedSchema(batchRow).extend({
          totals: z.record(z.string(), z.number()),
          money: moneyCardsSchema(["total"]),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toBatch), money: toMoneyCards(data.money) };
    },
    async batch(publicId: string): Promise<BatchDetail | null> {
      const item = await get(
        `/payouts/batches/${encodeURIComponent(publicId)}`,
        "/payouts/batches/:publicId",
        batchDetail
      );
      return item && toBatchDetail(item);
    },
    /** Upload a CSV for a merchant (PAY-02): the reply as the BFF sent it. */
    upload(
      body: {
        merchant_id: number;
        client_batch_reference: string;
        currency: string;
        file: { name: string; mime_type: string; size_bytes: number; content_base64: string };
      },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: "/payouts/batches",
          routeTemplate: "/payouts/batches",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    cancelBatch(
      publicId: string,
      body: { reason: string; updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/batches/${encodeURIComponent(publicId)}/cancel`,
          routeTemplate: "/payouts/batches/:publicId/cancel",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async screening(query: ScreeningQuery): Promise<ScreeningPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
        state: query.state,
      };
      if (query.screeningType) params.screening_type = query.screeningType;
      const data = await get(
        "/payouts/screening",
        "/payouts/screening",
        createPaginatedSchema(screeningItem).extend({
          totals: z.object({ OPEN: z.number(), CLOSED: z.number() }),
          money: moneyCardsSchema(["held"]),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toScreening), money: toMoneyCards(data.money) };
    },
    /** Close one screening result (PAY-05): the reply as the BFF sent it. */
    review(
      id: number,
      body: { outcome: "FALSE_POSITIVE" | "CONFIRMED_HIT"; note: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/screening/${id}/review`,
          routeTemplate: "/payouts/screening/:id/review",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async attention(query: AttentionQuery): Promise<AttentionPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      };
      if (query.reason) params.reason = query.reason;
      if (query.providerId) params.provider_id = query.providerId;
      const data = await get(
        "/payouts/attention",
        "/payouts/attention",
        createPaginatedSchema(attentionItem).extend({
          totals: z.record(z.string(), z.number()),
          money: moneyCardsSchema(["at_stake"]),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toAttention), money: toMoneyCards(data.money) };
    },
    /** Ask the provider now, or send again (PAY-04): the reply as the BFF sent it. */
    act(
      action: "status-query" | "retry",
      publicId: string,
      body: { updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/${encodeURIComponent(publicId)}/${action}`,
          routeTemplate:
            action === "retry" ? "/payouts/:publicId/retry" : "/payouts/:publicId/status-query",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async approvals(query: ApprovalQuery): Promise<ApprovalPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
        queue: query.queue,
      };
      if (query.merchantId) params.merchant_id = query.merchantId;
      if (query.subjectType) params.subject_type = query.subjectType;
      const data = await get(
        "/payouts/approvals",
        "/payouts/approvals",
        createPaginatedSchema(approvalItem).extend({
          totals: z.object({ STAFF: z.number(), MERCHANT: z.number() }),
          money: moneyCardsSchema(["waiting"]),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toApproval), money: toMoneyCards(data.money) };
    },
    /** Approve or reject (contract → Payout approval queue): the reply as the BFF sent it. */
    decide(
      subjectType: "payout" | "batch",
      publicId: string,
      body: { decision: "APPROVED" | "REJECTED"; comment?: string; updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/payouts/approvals/${subjectType}/${encodeURIComponent(publicId)}`,
          routeTemplate: "/payouts/approvals/:subjectType/:publicId",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async payout(publicId: string): Promise<PayoutDetail | null> {
      const item = await get(
        `/payouts/${encodeURIComponent(publicId)}`,
        "/payouts/:publicId",
        detail
      );
      if (!item) return null;
      return {
        ...toSummary(item),
        countryCode: item.country_code,
        narration: item.narration,
        scheduledFor: item.scheduled_for,
        requestedBy: item.requested_by,
        fundsReservedAt: item.funds_reserved_at,
        submittedAt: item.submitted_at,
        completedAt: item.completed_at,
        route: item.route && {
          id: item.route.id,
          rail: item.route.rail,
          priority: item.route.priority,
          minAmount: item.route.min_amount,
          maxAmount: item.route.max_amount,
        },
        fundingAccount: item.funding_account && {
          id: item.funding_account.id,
          name: item.funding_account.name,
          accountType: item.funding_account.account_type,
          providerName: item.funding_account.provider_name,
        },
        hold: item.hold && {
          reference: item.hold.reference,
          status: item.hold.status,
          amount: item.hold.amount,
          createdAt: item.hold.created_at,
          closedAt: item.hold.closed_at,
        },
        attempts: item.attempts.map((attempt) => ({
          attemptNo: attempt.attempt_no,
          status: attempt.status,
          rail: attempt.rail,
          provider: attempt.provider,
          amount: attempt.amount,
          requestId: attempt.request_id,
          receipt: attempt.provider_transaction_id,
          resultCode: attempt.provider_result_code,
          resultDesc: attempt.provider_result_desc,
          failureIsFinal: attempt.failure_is_final,
          recipientNameReturned: attempt.recipient_name_returned,
          providerFee: attempt.provider_fee,
          statusCheckCount: attempt.status_check_count,
          submittedAt: attempt.submitted_at,
          completedAt: attempt.completed_at,
          events: attempt.events.map((event) => ({
            fromStatus: event.from_status,
            toStatus: event.to_status,
            source: event.source,
            resultCode: event.provider_result_code,
            detail: event.detail,
            actor: event.actor,
            createdAt: event.created_at,
          })),
          messages: attempt.messages.map((message) => ({
            id: message.id,
            messageType: message.message_type,
            providerMessageId: message.provider_message_id,
            receivedAt: message.received_at,
            processedAt: message.processed_at,
            rawPayload: message.raw_payload,
          })),
        })),
        approvals: item.approvals.map((approval) => ({
          decision: approval.decision,
          approver: approval.approver,
          comment: approval.comment,
          decidedAt: approval.decided_at,
        })),
        screening: item.screening.map((screening) => ({
          screeningType: screening.screening_type,
          vendor: screening.vendor,
          vendorReference: screening.vendor_reference,
          result: screening.result,
          reviewOutcome: screening.review_outcome,
          reviewedBy: screening.reviewed_by,
          checkedAt: screening.checked_at,
        })),
        webhooks: item.webhooks.map((webhook) => ({
          id: webhook.id,
          eventType: webhook.event_type,
          status: webhook.status,
          attemptCount: webhook.attempt_count,
          nextAttemptAt: webhook.next_attempt_at,
          deliveredAt: webhook.delivered_at,
          createdAt: webhook.created_at,
        })),
      };
    },
  };
}

const api = () => withSessionApi(createPayoutsApi);

/** Server-side reads for the payout pages. */
export const payoutsApi = {
  dashboard: async (fromDay: string, toDay: string) => (await api()).dashboard(fromDay, toDay),
  fundingAccounts: async () => (await api()).fundingAccounts(),
  fundingAccountBalances: async (id: number) => (await api()).fundingAccountBalances(id),
  payoutRoutes: async () => (await api()).payoutRoutes(),
  payoutRoutingOptions: async () => (await api()).payoutRoutingOptions(),
  previewPayoutRoute: async (body: PayoutRoutePreviewInput) =>
    (await api()).previewPayoutRoute(body),
  payoutFeePlans: async (query: PayoutFeePlanListQuery) => (await api()).payoutFeePlans(query),
  payoutFeePlan: async (id: number) => (await api()).payoutFeePlan(id),
  payoutWebhooks: async (query: PayoutWebhookListQuery) => (await api()).payoutWebhooks(query),
  payoutWebhook: async (id: number) => (await api()).payoutWebhook(id),
  deadPayoutWebhooks: async (merchantId: number) => (await api()).deadPayoutWebhooks(merchantId),
  options: async () => (await api()).options(),
  payouts: async (query: PayoutListQuery) => (await api()).payouts(query),
  payout: async (publicId: string) => (await api()).payout(publicId),
  beneficiaries: async (query: BeneficiaryQuery) => (await api()).beneficiaries(query),
  beneficiary: async (publicId: string) => (await api()).beneficiary(publicId),
  approvals: async (query: ApprovalQuery) => (await api()).approvals(query),
  attention: async (query: AttentionQuery) => (await api()).attention(query),
  screening: async (query: ScreeningQuery) => (await api()).screening(query),
  batches: async (query: BatchListQuery) => (await api()).batches(query),
  batch: async (publicId: string) => (await api()).batch(publicId),
};
