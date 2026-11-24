import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { withSessionApi } from "@/lib/api/session-api";
import { eatDayToUtcRange } from "@/lib/time";
import { sortParam, DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { moneyCardsSchema, toMoneyCards } from "@/lib/money-cards";
import {
  type AllocationOption,
  AttemptEvent,
  CollectionOptions,
  PaymentDetail,
  PaymentListQuery,
  PushListQuery,
  PushPage,
  PUSH_SORT_FIELDS,
  PaymentPage,
  PaymentSummary,
  PAYMENT_SORT_FIELDS,
  MESSAGE_SORT_FIELDS,
  type MessageListQuery,
  type MessagePage,
  type PaybillMessage,
  type PaybillMessageDetail,
  type ProviderView,
  FEE_PLAN_SORT_FIELDS,
  type FeePlanDetail,
  type FeePlanListQuery,
  type FeePlanPage,
  type FeePlanView,
  type FeePreview,
  type CollectionsDashboard,
  REQUEST_SORT_FIELDS,
  RequestPage,
  SUSPENSE_SORT_FIELDS,
  WEBHOOK_SORT_FIELDS,
  Reference,
  ReferenceDetail,
  RequestDetail,
  RequestListQuery,
  RequestSummary,
  SuspenseCase,
  SuspenseListQuery,
  SuspensePage,
  WebhookDetail,
  WebhookListQuery,
  WebhookPage,
  WebhookRow,
  WebhookSummary,
} from "./model";

// Typed client for `/collections` (contract → Collections, COL-01 and COL-02). Read-only.

/** Whole-unit decimal strings (contract → Money): kept as strings, never parsed to numbers. */
const money = z.string().regex(/^-?\d+$/);
/** A payer as the BFF must send it: masked, so a raw number fails the parse instead of showing. */
const masked = z.string().regex(/^[^0-9]*(\d[^0-9]*){0,4}$/, "Payer numbers must be masked");
const paybillRef = z.object({ id: z.number(), shortcode: z.string(), name: z.string() });
const merchantLink = {
  merchant_id: z.number().nullable(),
  merchant_name: z.string().nullable(),
  service_code: z.string().nullable(),
};
const requestLink = z.object({
  public_id: z.string(),
  merchant_transaction_id: z.string(),
  status: z.string(),
});

const pushRow = z.object({
  id: z.number(),
  attempt_no: z.number().int(),
  request: z.object({
    public_id: z.string(),
    merchant_transaction_id: z.string(),
    status: z.string(),
  }),
  merchant_id: z.number().nullable(),
  merchant_name: z.string().nullable(),
  paybill: paybillRef,
  provider: z.object({ code: z.string(), name: z.string() }),
  payer_msisdn: z.string().regex(/^[1-9]\d{8,14}$/, "Expected E.164 digits"),
  payer_msisdn_masked: masked,
  amount: money,
  currency: z.string(),
  status: z.string(),
  status_description: z.string().nullable(),
  provider_result_code: z.string().nullable(),
  provider_request_id: z.string().nullable(),
  sent_at: z.string().nullable(),
  ended_at: z.string().nullable(),
  duration_seconds: z.number().int().nonnegative().nullable(),
});
const requestRow = z.object({
  public_id: z.string(),
  ...merchantLink,
  merchant_transaction_id: z.string(),
  reference_code: z.string().nullable(),
  /** E.164 digits: payment requests show the full number (decided 2026-11-12). */
  payer_msisdn: z.string().regex(/^[1-9]\d{8,14}$/, "Expected E.164 digits"),
  payer_msisdn_masked: masked,
  amount: money,
  fee_amount: money,
  provider_charge: money,
  psp_commission: money,
  fee_paid_by_customer: z.boolean(),
  customer_amount: money,
  currency: z.string(),
  payment_mode: z.string(),
  paybill: paybillRef,
  provider: z.object({ code: z.string(), name: z.string() }),
  status: z.string(),
  status_description: z.string().nullable(),
  expires_at: z.string().nullable(),
  created_at: z.string(),
});

const reference = z.object({
  id: z.number(),
  reference_code: z.string(),
  paybill: paybillRef,
  ...merchantLink,
  merchant_bill_ref: z.string().nullable(),
  amount_rule: z.string(),
  expected_amount: money.nullable(),
  currency: z.string(),
  single_use: z.boolean(),
  status: z.string(),
  status_description: z.string().nullable(),
  expires_at: z.string().nullable(),
  consumed_at: z.string().nullable(),
  created_at: z.string(),
});

const webhook = z.object({
  id: z.number(),
  event_type: z.string(),
  status: z.string(),
  status_description: z.string().nullable(),
  next_attempt_at: z.string().nullable(),
  attempt_count: z.number(),
  created_at: z.string(),
});

const event = z.object({
  from_status: z.string().nullable(),
  to_status: z.string(),
  source: z.string(),
  provider_result_code: z.string().nullable(),
  detail: z.record(z.string(), z.unknown()).nullable(),
  actor: z.string().nullable(),
  created_at: z.string(),
});

const requestDetail = requestRow.extend({
  description: z.string().nullable(),
  fallback_message_ref: z.string().nullable(),
  requested_by: z.object({ type: z.string(), name: z.string() }),
  reference: reference.nullable(),
  attempts: z.array(
    z.object({
      attempt_no: z.number(),
      amount: money,
      provider_request_id: z.string().nullable(),
      provider_result_code: z.string().nullable(),
      sent_at: z.string().nullable(),
      next_status_check_at: z.string().nullable(),
      status: z.string(),
      status_description: z.string().nullable(),
      events: z.array(event),
    })
  ),
  received_payment: z
    .object({
      public_id: z.string(),
      provider_transaction_id: z.string(),
      amount: money,
      status: z.string(),
    })
    .nullable(),
  webhooks: z.array(webhook),
});

const paymentRow = z.object({
  public_id: z.string(),
  provider_transaction_id: z.string(),
  paybill: paybillRef,
  request: z.object({ public_id: z.string(), merchant_transaction_id: z.string() }).nullable(),
  reference_code: z.string().nullable(),
  source: z.string(),
  ...merchantLink,
  allocation_method: z.string().nullable(),
  merchant_bill_ref: z.string().nullable(),
  amount: money,
  fee_amount: money,
  net_amount: money,
  currency: z.string(),
  status: z.string(),
  status_description: z.string().nullable(),
  received_at: z.string(),
  allocated_at: z.string().nullable(),
  ledger_entry_id: z.number().nullable(),
  ledger_posted_at: z.string().nullable(),
});

const paymentDetail = paymentRow.extend({
  request: requestLink.nullable(),
  messages: z.array(
    z.object({
      id: z.number(),
      stage: z.string(),
      raw_amount: z.string(),
      currency: z.string(),
      bill_ref_raw: z.string().nullable(),
      payer_msisdn_masked: masked.nullable(),
      provider_time: z.string().nullable(),
      match_method: z.string(),
      decision: z.string(),
      reason_code: z.string().nullable(),
      raw_payload: z.record(z.string(), z.unknown()),
      created_at: z.string(),
    })
  ),
  suspense_case: z
    .object({
      id: z.number(),
      reason_code: z.string(),
      status: z.string(),
      resolution: z.string().nullable(),
    })
    .nullable(),
  webhooks: z.array(webhook),
});

const referenceDetail = reference.extend({
  request: requestLink.nullable(),
  payments: z.array(
    z.object({
      public_id: z.string(),
      provider_transaction_id: z.string(),
      amount: money,
      status: z.string(),
      received_at: z.string(),
    })
  ),
});

const options = z.object({
  paybills: z.array(
    paybillRef.extend({
      account_type: z.string(),
      provider_name: z.string(),
      currency: z.string(),
      status: z.string(),
    })
  ),
  merchants: z.array(z.object({ id: z.number(), name: z.string() })),
});

const merchantOf = (row: {
  merchant_id: number | null;
  merchant_name: string | null;
  service_code: string | null;
}) => ({
  merchantId: row.merchant_id,
  merchantName: row.merchant_name,
  serviceCode: row.service_code,
});

const toRequest = (row: z.infer<typeof requestRow>): RequestSummary => ({
  publicId: row.public_id,
  ...merchantOf(row),
  merchantTransactionId: row.merchant_transaction_id,
  referenceCode: row.reference_code,
  payerNumber: row.payer_msisdn,
  payerMasked: row.payer_msisdn_masked,
  amount: row.amount,
  feeAmount: row.fee_amount,
  providerCharge: row.provider_charge,
  pspCommission: row.psp_commission,
  feePaidByCustomer: row.fee_paid_by_customer,
  customerAmount: row.customer_amount,
  currency: row.currency,
  paymentMode: row.payment_mode,
  paybill: row.paybill,
  provider: row.provider,
  status: row.status,
  statusDescription: row.status_description,
  expiresAt: row.expires_at,
  createdAt: row.created_at,
});

const toReference = (row: z.infer<typeof reference>): Reference => ({
  id: row.id,
  code: row.reference_code,
  paybill: row.paybill,
  ...merchantOf(row),
  merchantBillRef: row.merchant_bill_ref,
  amountRule: row.amount_rule,
  expectedAmount: row.expected_amount,
  currency: row.currency,
  singleUse: row.single_use,
  status: row.status,
  statusDescription: row.status_description,
  expiresAt: row.expires_at,
  consumedAt: row.consumed_at,
  createdAt: row.created_at,
});

const toWebhook = (row: z.infer<typeof webhook>): WebhookSummary => ({
  id: row.id,
  eventType: row.event_type,
  status: row.status,
  statusDescription: row.status_description,
  nextAttemptAt: row.next_attempt_at,
  attemptCount: row.attempt_count,
  createdAt: row.created_at,
});

const toEvent = (row: z.infer<typeof event>): AttemptEvent => ({
  fromStatus: row.from_status,
  toStatus: row.to_status,
  source: row.source,
  resultCode: row.provider_result_code,
  detail: row.detail,
  actor: row.actor,
  at: row.created_at,
});

const toRequestLink = (row: z.infer<typeof requestLink> | null) =>
  row && {
    publicId: row.public_id,
    merchantTransactionId: row.merchant_transaction_id,
    status: row.status,
  };

const toPayment = (row: z.infer<typeof paymentRow>): PaymentSummary => ({
  publicId: row.public_id,
  receipt: row.provider_transaction_id,
  paybill: row.paybill,
  request: row.request && {
    publicId: row.request.public_id,
    merchantTransactionId: row.request.merchant_transaction_id,
  },
  referenceCode: row.reference_code,
  source: row.source,
  ...merchantOf(row),
  allocationMethod: row.allocation_method,
  merchantBillRef: row.merchant_bill_ref,
  amount: row.amount,
  feeAmount: row.fee_amount,
  netAmount: row.net_amount,
  currency: row.currency,
  status: row.status,
  statusDescription: row.status_description,
  receivedAt: row.received_at,
  allocatedAt: row.allocated_at,
  ledgerEntryId: row.ledger_entry_id,
  ledgerPostedAt: row.ledger_posted_at,
});

/** List params shared by both lists: paging, exact filters, EAT days as UTC instants (rule 8). */
function common(
  query: Pick<
    RequestListQuery,
    "page" | "pageSize" | "status" | "paybillId" | "search" | "fromDay" | "toDay" | "sort"
  >,
  sortFields: Readonly<Record<string, string>> = {}
): Record<string, string | number> {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
  };
  if (query.status) params.status = query.status;
  if (query.paybillId) params.collection_account_id = query.paybillId;
  if (query.search?.trim()) params.search = query.search.trim();
  const sort = sortParam(query.sort, sortFields);
  if (sort) params.sort = sort;
  if (query.fromDay || query.toDay) {
    const range = eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay);
    params.from = range.from;
    params.to = range.to;
  }
  return params;
}

const staffRef = z.object({ id: z.number(), name: z.string() }).nullable();
/** Whole units, or a raw C2B amount with cents (contract → Suspense queue). */
const caseMoney = z.string().regex(/^\d+(\.\d{1,2})?$/);
const suspenseRow = z.object({
  id: z.number(),
  status: z.string(),
  status_description: z.string().nullable(),
  reason_code: z.string(),
  amount: caseMoney,
  currency: z.string(),
  paybill: paybillRef,
  receipt: z.string(),
  bill_ref_raw: z.string().nullable(),
  payer_msisdn_masked: masked.nullable(),
  received_payment: z.object({ public_id: z.string(), status: z.string() }).nullable(),
  c2b_message_id: z.number().nullable(),
  taken_by: staffRef,
  resolution: z.string().nullable(),
  resolved_by: staffRef,
  resolved_at: z.string().nullable(),
  refund_payout_reference: z.string().nullable(),
  created_at: z.string(),
  sla_deadline_at: z.string(),
  updated_at: z.string(),
});
const suspensePage = createPaginatedSchema(suspenseRow).extend({
  totals: z.record(z.string(), z.number()),
  overdue_open: z.number(),
  money: moneyCardsSchema(["held"]),
  raw_cases: z.number().int().nonnegative(),
});
const allocationOptions = z.object({
  services: z.array(
    z.object({
      merchant_service_id: z.number(),
      merchant_id: z.number(),
      merchant_name: z.string(),
      merchant_code: z.string().nullable(),
      service_code: z.string(),
      currency: z.string(),
      eligible: z.boolean(),
      reason: z.string().nullable(),
    })
  ),
});
const writeReply = createEnvelopeSchema(z.unknown());
export type SuspenseWriteReply = z.infer<typeof writeReply>;

const toCase = (row: z.infer<typeof suspenseRow>): SuspenseCase => ({
  id: row.id,
  status: row.status,
  statusDescription: row.status_description,
  reasonCode: row.reason_code,
  amount: row.amount,
  currency: row.currency,
  paybill: row.paybill,
  receipt: row.receipt,
  billRefRaw: row.bill_ref_raw,
  payerMasked: row.payer_msisdn_masked,
  receivedPayment: row.received_payment && {
    publicId: row.received_payment.public_id,
    status: row.received_payment.status,
  },
  c2bMessageId: row.c2b_message_id,
  takenBy: row.taken_by,
  resolution: row.resolution,
  resolvedBy: row.resolved_by,
  resolvedAt: row.resolved_at,
  refundPayoutReference: row.refund_payout_reference,
  createdAt: row.created_at,
  slaDeadlineAt: row.sla_deadline_at,
  updatedAt: row.updated_at,
});

export type SuspenseAction = "take" | "allocate" | "refund" | "write-off";

const feeBand = z.object({
  min_amount: money,
  max_amount: money.nullable(),
  fixed_fee: money,
  percent_bps: z.number().int().min(0).max(10000),
  min_fee: money,
  max_fee: money.nullable(),
});
const feePlan = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  currency: z.string(),
  status: z.string(),
  status_description: z.string().nullable(),
  bands: z.array(feeBand),
  current_usage: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});
const toFeePlan = (row: z.infer<typeof feePlan>): FeePlanView => ({
  id: row.id,
  code: row.code,
  name: row.name,
  currency: row.currency,
  status: row.status,
  statusDescription: row.status_description,
  bands: row.bands.map((band) => ({
    minAmount: band.min_amount,
    maxAmount: band.max_amount,
    fixedFee: band.fixed_fee,
    percentBps: band.percent_bps,
    minFee: band.min_fee,
    maxFee: band.max_fee,
  })),
  currentUsage: row.current_usage,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const messageRow = z.object({
  id: z.number(),
  paybill: paybillRef,
  stage: z.string(),
  provider_transaction_id: z.string(),
  // Exactly as the provider sent it; cents are possible here.
  raw_amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency: z.string(),
  bill_ref_raw: z.string().nullable(),
  payer_msisdn: z
    .string()
    .regex(/^[1-9]\d{8,14}$/)
    .nullable(),
  payer_msisdn_masked: masked.nullable(),
  provider_time: z.string().nullable(),
  match_method: z.string(),
  matched_service: z
    .object({ merchant_id: z.number(), merchant_name: z.string(), service_code: z.string() })
    .nullable(),
  matched_reference_code: z.string().nullable(),
  decision: z.string(),
  reason_code: z.string().nullable(),
  created_at: z.string(),
});
const toMessage = (row: z.infer<typeof messageRow>): PaybillMessage => ({
  id: row.id,
  paybill: row.paybill,
  stage: row.stage,
  receipt: row.provider_transaction_id,
  rawAmount: row.raw_amount,
  currency: row.currency,
  billRefRaw: row.bill_ref_raw,
  payerNumber: row.payer_msisdn,
  payerMasked: row.payer_msisdn_masked,
  providerTime: row.provider_time,
  matchMethod: row.match_method,
  matchedService: row.matched_service && {
    merchantId: row.matched_service.merchant_id,
    merchantName: row.matched_service.merchant_name,
    serviceCode: row.matched_service.service_code,
  },
  matchedReferenceCode: row.matched_reference_code,
  decision: row.decision,
  reasonCode: row.reason_code,
  createdAt: row.created_at,
});

const webhookAttempt = z.object({
  attempt_no: z.number().optional(),
  http_status: z.number().nullable(),
  response_ms: z.number().nullable(),
  error_message: z.string().nullable(),
  created_at: z.string(),
});
const webhookRow = z.object({
  id: z.number(),
  merchant_id: z.number(),
  merchant_name: z.string(),
  webhook_url: z.string().nullable(),
  event_type: z.string(),
  idempotency_key: z.string(),
  subject: z.object({ type: z.string(), public_id: z.string(), label: z.string() }).nullable(),
  status: z.string(),
  status_description: z.string().nullable(),
  next_attempt_at: z.string().nullable(),
  attempt_count: z.number(),
  last_attempt: webhookAttempt.nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
const webhookDetail = webhookRow.extend({
  payload: z.record(z.string(), z.unknown()),
  attempts: z.array(webhookAttempt),
});
const webhookPage = createPaginatedSchema(webhookRow).extend({
  totals: z.record(z.string(), z.number()),
});

const toAttempt = (row: z.infer<typeof webhookAttempt>) => ({
  attemptNo: row.attempt_no,
  httpStatus: row.http_status,
  responseMs: row.response_ms,
  errorMessage: row.error_message,
  createdAt: row.created_at,
});
const toWebhookRow = (row: z.infer<typeof webhookRow>): WebhookRow => ({
  id: row.id,
  merchantId: row.merchant_id,
  merchantName: row.merchant_name,
  webhookUrl: row.webhook_url,
  eventType: row.event_type,
  idempotencyKey: row.idempotency_key,
  subject: row.subject && {
    type: row.subject.type,
    publicId: row.subject.public_id,
    label: row.subject.label,
  },
  status: row.status,
  statusDescription: row.status_description,
  nextAttemptAt: row.next_attempt_at,
  attemptCount: row.attempt_count,
  lastAttempt: row.last_attempt && toAttempt(row.last_attempt),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createCollectionsApi(client: ApiClient, token: string) {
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
    // Parsed here, whatever the transport did: a raw payer number or a float amount is refused.
    return schema.parse(reply.data);
  }
  return {
    async options(): Promise<CollectionOptions> {
      const data = await get("/collections/options", "/collections/options", options);
      if (!data) throw new Error("Not found");
      return {
        paybills: data.paybills.map((row) => ({
          id: row.id,
          shortcode: row.shortcode,
          name: row.name,
          accountType: row.account_type,
          providerName: row.provider_name,
          currency: row.currency,
          status: row.status,
        })),
        merchants: data.merchants,
      };
    },
    /** STK pushes (contract → STK pushes): one page, its totals and its money cards. */
    async pushes(query: PushListQuery): Promise<PushPage> {
      const params = common(query, PUSH_SORT_FIELDS);
      if (query.merchantId) params.merchant_id = query.merchantId;
      if (query.resultCode) params.result_code = query.resultCode;
      const data = await get(
        "/collections/pushes",
        "/collections/pushes",
        createPaginatedSchema(pushRow).extend({
          totals: z.record(z.string(), z.number()),
          money: moneyCardsSchema(["pushed", "paid"]),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return {
        ...data,
        items: data.items.map((row) => ({
          id: row.id,
          attemptNo: row.attempt_no,
          request: {
            publicId: row.request.public_id,
            merchantTransactionId: row.request.merchant_transaction_id,
            status: row.request.status,
          },
          merchantId: row.merchant_id,
          merchantName: row.merchant_name,
          paybill: row.paybill,
          provider: row.provider,
          payerMsisdn: row.payer_msisdn,
          payerMasked: row.payer_msisdn_masked,
          amount: row.amount,
          currency: row.currency,
          status: row.status,
          statusDescription: row.status_description,
          resultCode: row.provider_result_code,
          providerRequestId: row.provider_request_id,
          sentAt: row.sent_at,
          endedAt: row.ended_at,
          durationSeconds: row.duration_seconds,
        })),
        money: toMoneyCards(data.money),
      };
    },
    async requests(query: RequestListQuery): Promise<RequestPage> {
      const data = await get(
        "/collections/requests",
        "/collections/requests",
        createPaginatedSchema(requestRow).extend({
          totals: z.record(z.string(), z.number()),
          money: moneyCardsSchema(["requested", "paid"]),
        }),
        common(query, REQUEST_SORT_FIELDS)
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toRequest), money: toMoneyCards(data.money) };
    },
    async request(publicId: string): Promise<RequestDetail | null> {
      const row = await get(
        `/collections/requests/${encodeURIComponent(publicId)}`,
        "/collections/requests/:publicId",
        requestDetail
      );
      return (
        row && {
          ...toRequest(row),
          description: row.description,
          fallbackMessageRef: row.fallback_message_ref,
          requestedBy: row.requested_by,
          reference: row.reference && toReference(row.reference),
          attempts: row.attempts.map((attempt) => ({
            attemptNo: attempt.attempt_no,
            amount: attempt.amount,
            providerRequestId: attempt.provider_request_id,
            resultCode: attempt.provider_result_code,
            sentAt: attempt.sent_at,
            nextStatusCheckAt: attempt.next_status_check_at,
            status: attempt.status,
            statusDescription: attempt.status_description,
            events: attempt.events.map(toEvent),
          })),
          receivedPayment: row.received_payment && {
            publicId: row.received_payment.public_id,
            receipt: row.received_payment.provider_transaction_id,
            amount: row.received_payment.amount,
            status: row.received_payment.status,
          },
          webhooks: row.webhooks.map(toWebhook),
        }
      );
    },
    async payments(query: PaymentListQuery): Promise<PaymentPage> {
      const params = common(query, PAYMENT_SORT_FIELDS);
      if (query.merchantId) params.merchant_id = query.merchantId;
      if (query.currency) params.currency = query.currency;
      if (query.source) params.source = query.source;
      if (query.posted) params.posted = query.posted === "yes" ? "true" : "false";
      const data = await get(
        "/collections/payments",
        "/collections/payments",
        createPaginatedSchema(paymentRow).extend({
          totals: z.record(z.string(), z.number()),
          unposted: z.number(),
          money: moneyCardsSchema(["received", "unposted"]),
        }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toPayment), money: toMoneyCards(data.money) };
    },
    async payment(publicId: string): Promise<PaymentDetail | null> {
      const row = await get(
        `/collections/payments/${encodeURIComponent(publicId)}`,
        "/collections/payments/:publicId",
        paymentDetail
      );
      return (
        row && {
          ...toPayment(row),
          request: toRequestLink(row.request),
          messages: row.messages.map((message) => ({
            id: message.id,
            stage: message.stage,
            rawAmount: message.raw_amount,
            currency: message.currency,
            billRefRaw: message.bill_ref_raw,
            payerMasked: message.payer_msisdn_masked,
            providerTime: message.provider_time,
            matchMethod: message.match_method,
            decision: message.decision,
            reasonCode: message.reason_code,
            rawPayload: message.raw_payload,
            createdAt: message.created_at,
          })),
          suspenseCase: row.suspense_case && {
            id: row.suspense_case.id,
            reasonCode: row.suspense_case.reason_code,
            status: row.suspense_case.status,
            resolution: row.suspense_case.resolution,
          },
          webhooks: row.webhooks.map(toWebhook),
        }
      );
    },
    async suspenseCases(query: SuspenseListQuery): Promise<SuspensePage> {
      const params = common(query, SUSPENSE_SORT_FIELDS);
      if (query.reasonCode) params.reason_code = query.reasonCode;
      if (query.overdue) params.overdue = "true";
      const data = await get(
        "/collections/suspense-cases",
        "/collections/suspense-cases",
        suspensePage,
        params
      );
      if (!data) throw new Error("Not found");
      return {
        ...data,
        items: data.items.map(toCase),
        overdueOpen: data.overdue_open,
        money: toMoneyCards(data.money),
        rawCases: data.raw_cases,
      };
    },
    async suspenseCase(id: number): Promise<SuspenseCase | null> {
      const row = await get(
        `/collections/suspense-cases/${id}`,
        "/collections/suspense-cases/:id",
        suspenseRow
      );
      return row && toCase(row);
    },
    async allocationOptions(id: number, search: string): Promise<AllocationOption[]> {
      const data = await get(
        `/collections/suspense-cases/${id}/allocation-options`,
        "/collections/suspense-cases/:id/allocation-options",
        allocationOptions,
        search.trim() ? { search: search.trim() } : undefined
      );
      return (data?.services ?? []).map((row) => ({
        merchantServiceId: row.merchant_service_id,
        merchantId: row.merchant_id,
        merchantName: row.merchant_name,
        merchantCode: row.merchant_code,
        serviceCode: row.service_code,
        currency: row.currency,
        eligible: row.eligible,
        reason: row.reason,
      }));
    },
    async webhooks(query: WebhookListQuery): Promise<WebhookPage> {
      const params = common(query, WEBHOOK_SORT_FIELDS);
      if (query.eventType) params.event_type = query.eventType;
      if (query.merchantId) params.merchant_id = query.merchantId;
      const data = await get("/collections/webhooks", "/collections/webhooks", webhookPage, params);
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toWebhookRow) };
    },
    async webhook(id: number): Promise<WebhookDetail | null> {
      const row = await get(
        `/collections/webhooks/${id}`,
        "/collections/webhooks/:id",
        webhookDetail
      );
      return (
        row && { ...toWebhookRow(row), payload: row.payload, attempts: row.attempts.map(toAttempt) }
      );
    },
    async deadWebhooks(merchantId: number) {
      const data = await get(
        `/collections/merchants/${merchantId}/webhooks/dead`,
        "/collections/merchants/:merchantId/webhooks/dead",
        z.object({ count: z.number(), webhook_url: z.string().nullable() })
      );
      return data && { count: data.count, webhookUrl: data.webhook_url };
    },
    resendWebhook(
      id: number,
      updatedAt: string,
      idempotencyKey: string
    ): Promise<SuspenseWriteReply> {
      return client.request(
        {
          method: "POST",
          path: `/collections/webhooks/${id}/resend`,
          routeTemplate: "/collections/webhooks/:id/resend",
          token,
          body: { updated_at: updatedAt },
          idempotencyKey,
        },
        writeReply
      );
    },
    resendDeadWebhooks(
      merchantId: number,
      expectedCount: number,
      idempotencyKey: string
    ): Promise<SuspenseWriteReply> {
      return client.request(
        {
          method: "POST",
          path: `/collections/merchants/${merchantId}/webhooks/resend-dead`,
          routeTemplate: "/collections/merchants/:merchantId/webhooks/resend-dead",
          token,
          body: { expected_count: expectedCount },
          idempotencyKey,
        },
        writeReply
      );
    },
    async messages(query: MessageListQuery): Promise<MessagePage> {
      const params = common(query, MESSAGE_SORT_FIELDS);
      if (query.stage) params.stage = query.stage;
      if (query.decision) params.decision = query.decision;
      if (query.reasonCode) params.reason_code = query.reasonCode;
      const data = await get(
        "/collections/messages",
        "/collections/messages",
        createPaginatedSchema(messageRow).extend({ totals: z.record(z.string(), z.number()) }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toMessage) };
    },
    async message(id: number): Promise<PaybillMessageDetail | null> {
      const row = await get(
        `/collections/messages/${id}`,
        "/collections/messages/:id",
        messageRow.extend({
          raw_payload: z.record(z.string(), z.unknown()),
          received_payment: z.object({ public_id: z.string(), status: z.string() }).nullable(),
          suspense_case: z.object({ id: z.number(), status: z.string() }).nullable(),
        })
      );
      return (
        row && {
          ...toMessage(row),
          rawPayload: row.raw_payload,
          receivedPayment: row.received_payment && {
            publicId: row.received_payment.public_id,
            status: row.received_payment.status,
          },
          suspenseCase: row.suspense_case,
        }
      );
    },
    async providers(): Promise<ProviderView[]> {
      const paybill = z.object({
        id: z.number(),
        account_type: z.string(),
        shortcode: z.string(),
        name: z.string(),
        currency: z.string(),
        status: z.string(),
        status_description: z.string().nullable(),
        linked_merchants: z.number(),
        reference_code_length: z.number().nullable(),
        updated_at: z.string(),
      });
      const provider = z.object({
        id: z.number(),
        code: z.string(),
        name: z.string(),
        provider_type: z.string(),
        country_code: z.string(),
        status: z.string(),
        status_description: z.string().nullable(),
        updated_at: z.string(),
        paybills: z.array(paybill),
      });
      const rows = await get("/collections/providers", "/collections/providers", z.array(provider));
      return (rows ?? []).map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        providerType: row.provider_type,
        countryCode: row.country_code,
        status: row.status,
        statusDescription: row.status_description,
        updatedAt: row.updated_at,
        paybills: row.paybills.map((item) => ({
          id: item.id,
          accountType: item.account_type,
          shortcode: item.shortcode,
          name: item.name,
          currency: item.currency,
          status: item.status,
          statusDescription: item.status_description,
          linkedMerchants: item.linked_merchants,
          referenceCodeLength: item.reference_code_length,
          updatedAt: item.updated_at,
        })),
      }));
    },
    /** Disable or re-enable a provider or a paybill, with a reason (COL-06). */
    setStatus(
      kind: "provider" | "paybill",
      id: number,
      body: { status: "ACTIVE" | "DISABLED"; reason: string; updated_at: string },
      idempotencyKey: string
    ): Promise<SuspenseWriteReply> {
      return client.request(
        {
          method: "POST",
          path: `/collections/${kind === "provider" ? "providers" : "paybills"}/${id}/status`,
          routeTemplate:
            kind === "provider"
              ? "/collections/providers/:id/status"
              : "/collections/paybills/:id/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async feePlans(query: FeePlanListQuery): Promise<FeePlanPage> {
      const params: Record<string, string | number> = {
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      };
      if (query.status) params.status = query.status;
      if (query.currency) params.currency = query.currency;
      if (query.search?.trim()) params.search = query.search.trim();
      const sort = sortParam(query.sort, FEE_PLAN_SORT_FIELDS);
      if (sort) params.sort = sort;
      const data = await get(
        "/collections/fee-plans",
        "/collections/fee-plans",
        createPaginatedSchema(feePlan).extend({ totals: z.record(z.string(), z.number()) }),
        params
      );
      if (!data) throw new Error("Not found");
      return { ...data, items: data.items.map(toFeePlan) };
    },
    async feePlan(id: number): Promise<FeePlanDetail | null> {
      const row = await get(
        `/collections/fee-plans/${id}`,
        "/collections/fee-plans/:id",
        feePlan.extend({
          usage: z.array(
            z.object({
              merchant_id: z.number(),
              merchant_name: z.string(),
              service_code: z.string(),
              effective_from: z.string(),
              effective_to: z.string().nullable(),
              current: z.boolean(),
            })
          ),
        })
      );
      return (
        row && {
          ...toFeePlan(row),
          usage: row.usage.map((use) => ({
            merchantId: use.merchant_id,
            merchantName: use.merchant_name,
            serviceCode: use.service_code,
            effectiveFrom: use.effective_from,
            effectiveTo: use.effective_to,
            current: use.current,
          })),
        }
      );
    },
    createFeePlan(
      body: Record<string, unknown>,
      idempotencyKey: string
    ): Promise<SuspenseWriteReply> {
      return client.request(
        {
          method: "POST",
          path: "/collections/fee-plans",
          routeTemplate: "/collections/fee-plans",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    setFeePlanStatus(
      id: number,
      body: { status: "ACTIVE" | "DISABLED"; reason: string; updated_at: string },
      idempotencyKey: string
    ): Promise<SuspenseWriteReply> {
      return client.request(
        {
          method: "POST",
          path: `/collections/fee-plans/${id}/status`,
          routeTemplate: "/collections/fee-plans/:id/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    /** The fee the collection service would charge; the portal never works it out (rule 6). */
    async previewFee(
      id: number,
      amount: string
    ): Promise<{ ok: true; preview: FeePreview } | { ok: false; message: string }> {
      const reply = (await client.request(
        {
          method: "POST",
          path: `/collections/fee-plans/${id}/preview`,
          routeTemplate: "/collections/fee-plans/:id/preview",
          token,
          body: { amount },
          idempotencyKey: crypto.randomUUID(),
        },
        createEnvelopeSchema(z.unknown())
      )) as { success: boolean; message: string; data: unknown };
      if (!reply.success) return { ok: false, message: reply.message };
      const data = z
        .object({
          amount: money,
          fee: money,
          currency: z.string(),
          band: z.object({ min_amount: money, max_amount: money.nullable() }),
        })
        .parse(reply.data);
      return {
        ok: true,
        preview: {
          amount: data.amount,
          fee: data.fee,
          currency: data.currency,
          band: { minAmount: data.band.min_amount, maxAmount: data.band.max_amount },
        },
      };
    },
    /** COL-08: the BFF's figures for a period of EAT days (`to` inclusive), and the state now. */
    async dashboard(fromDay: string, toDay: string): Promise<CollectionsDashboard> {
      const range = eatDayToUtcRange(fromDay, toDay);
      const paybill = z.object({ id: z.number(), shortcode: z.string() });
      const moneyCount = z.object({ currency: z.string(), count: z.number(), amount: money });
      const rate = z.number().int().min(0).max(10000).nullable();
      const figures = z.object({
        collected: z.array(moneyCount.extend({ fee_amount: money })),
        auto_matched: z.object({ matched: z.number(), received: z.number(), rate_bps: rate }),
        push_rate: z.object({ success: z.number(), ended: z.number(), rate_bps: rate }),
        time_to_pay_seconds: z.object({
          count: z.number(),
          p50: z.number().int().nonnegative().nullable(),
          p95: z.number().int().nonnegative().nullable(),
        }),
      });
      const toFigures = (row: z.infer<typeof figures>) => ({
        collected: row.collected.map(({ fee_amount, ...money }) => ({
          ...money,
          feeAmount: fee_amount,
        })),
        autoMatched: {
          matched: row.auto_matched.matched,
          received: row.auto_matched.received,
          rateBps: row.auto_matched.rate_bps,
        },
        pushRate: {
          success: row.push_rate.success,
          ended: row.push_rate.ended,
          rateBps: row.push_rate.rate_bps,
        },
        timeToPaySeconds: row.time_to_pay_seconds,
      });
      const data = await get(
        "/collections/dashboard",
        "/collections/dashboard",
        z.object({
          requests: z.object({ total: z.number(), by_status: z.record(z.string(), z.number()) }),
          push_success: z.array(
            z.object({
              provider_name: z.string(),
              paybill,
              success: z.number(),
              failed: z.number(),
              timed_out: z.number(),
              cancelled_by_user: z.number(),
              success_rate_bps: z.number().int().min(0).max(10000).nullable(),
            })
          ),
          received: z.array(
            z.object({
              paybill,
              provider_name: z.string(),
              currency: z.string(),
              count: z.number(),
              amount: money,
            })
          ),
          suspense: z.object({ open: z.number(), in_review: z.number(), past_sla: z.number() }),
          unposted: z.object({
            count: z.number(),
            oldest: z.array(
              z.object({
                public_id: z.string(),
                provider_transaction_id: z.string(),
                amount: money,
                currency: z.string(),
                received_at: z.string(),
              })
            ),
          }),
          webhooks: z.object({
            failed: z.number(),
            dead: z.number(),
            by_merchant: z.array(
              z.object({
                merchant_id: z.number(),
                merchant_name: z.string(),
                failed: z.number(),
                dead: z.number(),
              })
            ),
          }),
          outbox: z.record(z.string(), z.number()),
          ...figures.shape,
          series: z.object({
            unit: z.enum(["hour", "day", "week"]),
            buckets: z.array(
              z.object({
                start: z.string(),
                received: z.array(moneyCount),
                push_rate_bps: rate,
              })
            ),
          }),
          top_merchants: z.array(
            moneyCount.extend({ merchant_id: z.number(), merchant_name: z.string() })
          ),
          previous: figures.extend({
            from: z.string(),
            to: z.string(),
            series: z.object({
              buckets: z.array(z.object({ start: z.string(), received: z.array(moneyCount) })),
            }),
          }),
        }),
        { from: range.from, to: range.to }
      );
      if (!data) throw new Error("Not found");
      return {
        requests: { total: data.requests.total, byStatus: data.requests.by_status },
        pushSuccess: data.push_success.map((row) => ({
          providerName: row.provider_name,
          paybill: row.paybill,
          success: row.success,
          failed: row.failed,
          timedOut: row.timed_out,
          cancelledByUser: row.cancelled_by_user,
          successRateBps: row.success_rate_bps,
        })),
        received: data.received.map(({ provider_name, ...row }) => ({
          ...row,
          providerName: provider_name,
        })),
        suspense: {
          open: data.suspense.open,
          inReview: data.suspense.in_review,
          pastSla: data.suspense.past_sla,
        },
        unposted: {
          count: data.unposted.count,
          oldest: data.unposted.oldest.map((row) => ({
            publicId: row.public_id,
            receipt: row.provider_transaction_id,
            amount: row.amount,
            currency: row.currency,
            receivedAt: row.received_at,
          })),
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
        outbox: data.outbox,
        ...toFigures(data),
        series: {
          unit: data.series.unit,
          buckets: data.series.buckets.map((bucket) => ({
            start: bucket.start,
            received: bucket.received,
            pushRateBps: bucket.push_rate_bps,
          })),
        },
        topMerchants: data.top_merchants.map(({ merchant_id, merchant_name, ...money }) => ({
          ...money,
          merchantId: merchant_id,
          merchantName: merchant_name,
        })),
        previous: {
          ...toFigures(data.previous),
          from: data.previous.from,
          to: data.previous.to,
          series: data.previous.series,
        },
      };
    },
    /** A suspense write (contract → Suspense queue): one submission, one key. */
    actOnCase(
      id: number,
      action: SuspenseAction,
      body: Record<string, unknown>,
      idempotencyKey: string
    ): Promise<SuspenseWriteReply> {
      return client.request(
        {
          method: "POST",
          path: `/collections/suspense-cases/${id}/${action}`,
          routeTemplate: `/collections/suspense-cases/:id/${action}`,
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    /** COL-02: `code` already parsed (digits only); a reference is unique only within its paybill. */
    async reference(paybillId: number, code: string): Promise<ReferenceDetail | null> {
      const row = await get(
        `/collections/paybills/${paybillId}/references/${encodeURIComponent(code)}`,
        "/collections/paybills/:id/references/:code",
        referenceDetail
      );
      return (
        row && {
          ...toReference(row),
          request: toRequestLink(row.request),
          payments: row.payments.map((payment) => ({
            publicId: payment.public_id,
            receipt: payment.provider_transaction_id,
            amount: payment.amount,
            status: payment.status,
            receivedAt: payment.received_at,
          })),
        }
      );
    },
  };
}

const api = () => withSessionApi(createCollectionsApi);

/** Server-side reads for the collections pages. */
export const collectionsApi = {
  options: async () => (await api()).options(),
  requests: async (query: RequestListQuery) => (await api()).requests(query),
  request: async (publicId: string) => (await api()).request(publicId),
  payments: async (query: PaymentListQuery) => (await api()).payments(query),
  pushes: async (query: PushListQuery) => (await api()).pushes(query),
  payment: async (publicId: string) => (await api()).payment(publicId),
  suspenseCases: async (query: SuspenseListQuery) => (await api()).suspenseCases(query),
  suspenseCase: async (id: number) => (await api()).suspenseCase(id),
  webhooks: async (query: WebhookListQuery) => (await api()).webhooks(query),
  webhook: async (id: number) => (await api()).webhook(id),
  messages: async (query: MessageListQuery) => (await api()).messages(query),
  message: async (id: number) => (await api()).message(id),
  providers: async () => (await api()).providers(),
  feePlans: async (query: FeePlanListQuery) => (await api()).feePlans(query),
  feePlan: async (id: number) => (await api()).feePlan(id),
  dashboard: async (fromDay: string, toDay: string) => (await api()).dashboard(fromDay, toDay),
};
