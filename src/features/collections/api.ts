import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { withSessionApi } from "@/lib/api/session-api";
import { eatDayToUtcRange } from "@/lib/time";
import type {
  AttemptEvent,
  CollectionOptions,
  CollectionPage,
  PaymentDetail,
  PaymentListQuery,
  PaymentSummary,
  Reference,
  ReferenceDetail,
  RequestDetail,
  RequestListQuery,
  RequestSummary,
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

const requestRow = z.object({
  public_id: z.string(),
  ...merchantLink,
  merchant_transaction_id: z.string(),
  reference_code: z.string().nullable(),
  payer_msisdn_masked: masked,
  amount: money,
  fee_amount: money,
  fee_paid_by_customer: z.boolean(),
  customer_amount: money,
  currency: z.string(),
  payment_mode: z.string(),
  paybill: paybillRef,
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
  payerMasked: row.payer_msisdn_masked,
  amount: row.amount,
  feeAmount: row.fee_amount,
  feePaidByCustomer: row.fee_paid_by_customer,
  customerAmount: row.customer_amount,
  currency: row.currency,
  paymentMode: row.payment_mode,
  paybill: row.paybill,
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
function common(query: RequestListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 25,
  };
  if (query.status) params.status = query.status;
  if (query.paybillId) params.collection_account_id = query.paybillId;
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.fromDay || query.toDay) {
    const range = eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay);
    params.from = range.from;
    params.to = range.to;
  }
  return params;
}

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
  const page = async <R, V>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    row: z.ZodType<R>,
    toView: (row: R) => V,
    query: Record<string, string | number>
  ): Promise<CollectionPage<V>> => {
    const data = await get(path, routeTemplate, createPaginatedSchema(row), query);
    if (!data) throw new Error("Not found");
    return { ...data, items: data.items.map(toView) };
  };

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
      };
    },
    requests: (query: RequestListQuery) =>
      page("/collections/requests", "/collections/requests", requestRow, toRequest, common(query)),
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
    payments(query: PaymentListQuery) {
      const params = common(query);
      if (query.source) params.source = query.source;
      if (query.posted) params.posted = query.posted === "yes" ? "true" : "false";
      return page("/collections/payments", "/collections/payments", paymentRow, toPayment, params);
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
  payment: async (publicId: string) => (await api()).payment(publicId),
};
