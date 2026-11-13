import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, pageOf, pageParams, refused, sortedBy, sumMoney } from "../core";
import { parseReference } from "@/features/collections/reference";
import { type ApiEnvelope } from "@/types/api";
import type {
  MockStore,
  PaymentReferenceRow,
  PaymentRequestRow,
  ReceivedPaymentRow,
} from "@/types/db";

// `/collections` (contract → Collections, COL-01 and COL-02): read-only, `psp.collection.view`.

const REQUEST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "merchant_id",
  "collection_account_id",
  "payment_mode",
  "from",
  "to",
  "search",
]);
const PAYMENT_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "merchant_id",
  "collection_account_id",
  "source",
  "posted",
  "currency",
  "from",
  "to",
  "search",
]);

export function handleCollections(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "collections") return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);
  if (request.method !== "GET") return envelope(422, null, "Collections are read-only here");

  const [, area, id, sub, code] = parts;
  if (area === "options" && parts.length === 2)
    return envelope(200, {
      paybills: store.collection_account.map((row) => paybillOf(store, row.id, true)),
      merchants: [...new Set(store.merchant_service.map((row) => row.organisation_id))]
        .map((id) => ({
          id,
          name: store.organisation.find((org) => org.id === id)?.trading_name ?? "—",
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });

  if (area === "requests" && parts.length === 2) {
    const filter = listFilter(query, REQUEST_KEYS);
    if (!filter) return envelope(422);
    const search = query.get("search")?.trim().toLowerCase();
    const rows = store.payment_request
      .filter(
        (row) =>
          filter.equals("status", row.status) &&
          filter.equals("merchant_id", row.organisation_id) &&
          filter.equals("collection_account_id", row.collection_account_id) &&
          filter.equals("payment_mode", row.payment_mode) &&
          filter.within(row.created_at) &&
          (!search ||
            row.merchant_transaction_id.toLowerCase().includes(search) ||
            referenceOf(store, row.payment_reference_id)?.reference_code === search)
      )
      .sort(newest((row) => row.created_at));
    const sorted = sortedBy(
      rows,
      query,
      REQUEST_SORTS,
      newest((row) => row.created_at)
    );
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    return envelope(200, {
      ...pageOf(
        sorted.map((row) => requestRow(store, row)),
        filter.page,
        filter.pageSize
      ),
      totals: countBy(store.payment_request, (row) => row.status),
      // Money cards follow the filters (contract → Lists → Money cards).
      money: {
        requested: sumMoney(rows, (row) => row),
        paid: sumMoney(
          rows.filter((row) => row.status === "SUCCESS"),
          (row) => row
        ),
      },
    });
  }
  if (area === "requests" && parts.length === 3) {
    const row = store.payment_request.find((candidate) => candidate.public_id === id);
    return row ? envelope(200, requestDetail(store, row)) : envelope(404);
  }

  if (area === "payments" && parts.length === 2) {
    const filter = listFilter(query, PAYMENT_KEYS);
    const source = query.get("source");
    const posted = query.get("posted");
    if (
      !filter ||
      (source !== null && source !== "PUSH" && source !== "C2B") ||
      (posted !== null && posted !== "true" && posted !== "false")
    )
      return envelope(422);
    const search = query.get("search")?.trim().toUpperCase();
    const rows = store.received_payment
      .filter(
        (row) =>
          filter.equals("status", row.status) &&
          filter.equals("merchant_id", row.organisation_id) &&
          filter.equals("collection_account_id", row.collection_account_id) &&
          filter.equals("currency", row.currency) &&
          (source === null || sourceOf(row) === source) &&
          (posted === null || (row.ledger_entry_id !== null) === (posted === "true")) &&
          filter.within(row.received_at) &&
          (!search || row.provider_transaction_id.includes(search))
      )
      .sort(newest((row) => row.received_at));
    const sorted = sortedBy(
      rows,
      query,
      PAYMENT_SORTS,
      newest((row) => row.received_at)
    );
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    return envelope(200, {
      ...pageOf(
        sorted.map((row) => paymentRow(store, row)),
        filter.page,
        filter.pageSize
      ),
      totals: countBy(store.received_payment, (row) => row.status),
      unposted: store.received_payment.filter((row) => row.ledger_entry_id === null).length,
      money: {
        received: sumMoney(rows, (row) => ({ ...row, fee: row.fee_amount })),
        unposted: sumMoney(
          rows.filter((row) => row.ledger_entry_id === null),
          (row) => row
        ),
      },
    });
  }
  if (area === "payments" && parts.length === 3) {
    const row = store.received_payment.find((candidate) => candidate.public_id === id);
    return row ? envelope(200, paymentDetail(store, row)) : envelope(404);
  }

  if (area === "paybills" && sub === "references" && parts.length === 5) {
    const parsed = parseReference(code);
    // The BFF checks again what the portal checked (contract → Collections).
    if (!parsed.ok || parsed.code !== code)
      return refused(
        422,
        "INVALID_REFERENCE",
        parsed.ok ? "Send the code without separators" : parsed.message
      );
    const row = store.payment_reference.find(
      (candidate) =>
        candidate.collection_account_id === Number(id) && candidate.reference_code === code
    );
    return row
      ? envelope(200, referenceDetail(store, row))
      : envelope(404, null, "No such reference on this paybill");
  }
  return envelope(404);
}

// The fields each list sorts by (contract → Collections); anything else is 422.
const REQUEST_SORTS = {
  created_at: (row: PaymentRequestRow) => row.created_at,
  amount: (row: PaymentRequestRow) => BigInt(row.amount),
  status: (row: PaymentRequestRow) => row.status,
  merchant_transaction_id: (row: PaymentRequestRow) => row.merchant_transaction_id,
};
const PAYMENT_SORTS = {
  received_at: (row: ReceivedPaymentRow) => row.received_at,
  amount: (row: ReceivedPaymentRow) => BigInt(row.amount),
  status: (row: ReceivedPaymentRow) => row.status,
};

/** How many rows have each value: the stat tiles' figures, over the whole list. */
export const countBy = <T>(rows: readonly T[], key: (row: T) => string) =>
  rows.reduce<Record<string, number>>((counts, row) => {
    counts[key(row)] = (counts[key(row)] ?? 0) + 1;
    return counts;
  }, {});

/** Paging plus exact-match and time-range filters; undefined on an unsupported key (→ 422). */
export function listFilter(query: URLSearchParams, keys: ReadonlySet<string>) {
  const paging = pageParams(query);
  if (!paging || [...query.keys()].some((key) => !keys.has(key))) return undefined;
  const from = query.get("from");
  const to = query.get("to");
  if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to))))
    return undefined;
  return {
    ...paging,
    equals: (key: string, value: unknown) =>
      query.get(key) === null || String(value) === query.get(key),
    within: (at: string) =>
      (!from || Date.parse(at) >= Date.parse(from)) && (!to || Date.parse(at) < Date.parse(to)),
  };
}

export const newest =
  <T extends { id: number }>(at: (row: T) => string) =>
  (a: T, b: T) =>
    at(b).localeCompare(at(a)) || b.id - a.id;

/** PUSH when a push attempt reported it, C2B otherwise; the list and the dashboard share it. */
export const sourceOf = (row: ReceivedPaymentRow) =>
  row.push_attempt_id !== null ? "PUSH" : "C2B";

export function paybillOf(store: MockStore, accountId: number, full = false) {
  const row = store.collection_account.find((account) => account.id === accountId)!;
  const base = { id: row.id, shortcode: row.shortcode, name: row.name };
  return full
    ? {
        ...base,
        account_type: row.account_type,
        provider_code: row.provider_code,
        provider_name: row.provider,
        currency: row.currency,
        status: row.status,
      }
    : base;
}

export function providerOf(store: MockStore, accountId: number) {
  const row = store.collection_account.find((account) => account.id === accountId)!;
  return { code: row.provider_code, name: row.provider };
}

export function merchantOf(
  store: MockStore,
  organisationId: number | null,
  serviceId: number | null
) {
  return {
    merchant_id: organisationId,
    merchant_name:
      organisationId === null
        ? null
        : (store.organisation.find((row) => row.id === organisationId)?.trading_name ?? null),
    merchant_service_id: serviceId,
    service_code:
      serviceId === null
        ? null
        : (store.merchant_service.find((row) => row.id === serviceId)?.service_code ?? null),
  };
}

const referenceOf = (store: MockStore, id: number | null) =>
  id === null ? undefined : store.payment_reference.find((row) => row.id === id);

function requestRow(store: MockStore, row: PaymentRequestRow) {
  const fee = BigInt(row.fee_amount);
  return {
    public_id: row.public_id,
    ...merchantOf(store, row.organisation_id, row.merchant_service_id),
    merchant_transaction_id: row.merchant_transaction_id,
    reference_code: referenceOf(store, row.payment_reference_id)?.reference_code ?? null,
    // Full number on payment requests only (decided 2026-11-12); everything else stays masked.
    payer_msisdn: row.payer_msisdn,
    payer_msisdn_masked: row.payer_msisdn_masked,
    amount: row.amount,
    fee_amount: row.fee_amount,
    provider_charge: row.provider_charge,
    psp_commission: row.psp_commission,
    fee_paid_by_customer: row.fee_paid_by_customer,
    // The generated column: what the customer is asked for.
    customer_amount: String(BigInt(row.amount) + (row.fee_paid_by_customer ? fee : BigInt(0))),
    currency: row.currency,
    payment_mode: row.payment_mode,
    paybill: paybillOf(store, row.collection_account_id),
    provider: providerOf(store, row.collection_account_id),
    status: row.status,
    status_description: row.status_description,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}

function webhooksFor(
  store: MockStore,
  match: (hook: MockStore["merchant_webhook"][number]) => boolean
) {
  return store.merchant_webhook
    .filter(match)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((hook) => ({
      id: hook.id,
      event_type: hook.event_type,
      status: hook.status,
      status_description: hook.status_description,
      next_attempt_at: hook.next_attempt_at,
      attempt_count: hook.attempt_count,
      created_at: hook.created_at,
    }));
}

function requestDetail(store: MockStore, row: PaymentRequestRow) {
  const attempts = store.push_attempt
    .filter((attempt) => attempt.payment_request_id === row.id)
    .sort((a, b) => a.attempt_no - b.attempt_no);
  const attemptIds = new Set(attempts.map((attempt) => attempt.id));
  const reference = referenceOf(store, row.payment_reference_id);
  // Paid by a push, or by the fallback reference on the paybill.
  const received = store.received_payment.find(
    (payment) =>
      (payment.push_attempt_id !== null && attemptIds.has(payment.push_attempt_id)) ||
      (reference !== undefined && referenceMatches(store, payment, reference.id))
  );
  return {
    ...requestRow(store, row),
    description: row.description,
    fallback_message_ref: row.fallback_message_ref,
    requested_by: row.requested_by,
    reference: reference ? referenceView(store, reference) : null,
    attempts: attempts.map((attempt) => ({
      attempt_no: attempt.attempt_no,
      amount: attempt.amount,
      provider_request_id: attempt.provider_request_id,
      provider_result_code: attempt.provider_result_code,
      sent_at: attempt.sent_at,
      next_status_check_at: attempt.next_status_check_at,
      status: attempt.status,
      status_description: attempt.status_description,
      events: store.push_attempt_event
        .filter((event) => event.push_attempt_id === attempt.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
        .map((event) => ({
          from_status: event.from_status,
          to_status: event.to_status,
          source: event.source,
          provider_result_code: event.provider_result_code,
          detail: event.detail,
          actor: event.actor,
          created_at: event.created_at,
        })),
    })),
    received_payment: received
      ? {
          public_id: received.public_id,
          provider_transaction_id: received.provider_transaction_id,
          amount: received.amount,
          status: received.status,
        }
      : null,
    webhooks: webhooksFor(store, (hook) => hook.payment_request_id === row.id),
  };
}

/** A paybill payment allocated through this reference (its C2B message matched it). */
function referenceMatches(store: MockStore, payment: ReceivedPaymentRow, referenceId: number) {
  if (payment.provider_c2b_message_id === null) return false;
  return (
    store.provider_c2b_message.find((message) => message.id === payment.provider_c2b_message_id)
      ?.matched_reference_id === referenceId
  );
}

/**
 * The payment request a received payment answers, and its reference: through the push attempt, or
 * through the reference a paybill message matched (a request's fallback reference).
 */
function requestOfPayment(store: MockStore, row: ReceivedPaymentRow) {
  const attempt = store.push_attempt.find((candidate) => candidate.id === row.push_attempt_id);
  const message = store.provider_c2b_message.find(
    (candidate) => candidate.id === row.provider_c2b_message_id
  );
  const request = attempt
    ? store.payment_request.find((candidate) => candidate.id === attempt.payment_request_id)
    : message?.matched_reference_id
      ? store.payment_request.find(
          (candidate) => candidate.payment_reference_id === message.matched_reference_id
        )
      : undefined;
  const reference = referenceOf(
    store,
    request?.payment_reference_id ?? message?.matched_reference_id ?? null
  );
  return {
    request: request
      ? { public_id: request.public_id, merchant_transaction_id: request.merchant_transaction_id }
      : null,
    reference_code: reference?.reference_code ?? null,
  };
}

function paymentRow(store: MockStore, row: ReceivedPaymentRow) {
  return {
    public_id: row.public_id,
    provider_transaction_id: row.provider_transaction_id,
    paybill: paybillOf(store, row.collection_account_id),
    source: sourceOf(row),
    ...requestOfPayment(store, row),
    ...merchantOf(store, row.organisation_id, row.merchant_service_id),
    allocation_method: row.allocation_method,
    merchant_bill_ref: row.merchant_bill_ref,
    amount: row.amount,
    fee_amount: row.fee_amount,
    net_amount: String(BigInt(row.amount) - BigInt(row.fee_amount)),
    currency: row.currency,
    status: row.status,
    status_description: row.status_description,
    received_at: row.received_at,
    allocated_at: row.allocated_at,
    ledger_entry_id: row.ledger_entry_id,
    ledger_posted_at: row.ledger_posted_at,
  };
}

function paymentDetail(store: MockStore, row: ReceivedPaymentRow) {
  const attempt = store.push_attempt.find((candidate) => candidate.id === row.push_attempt_id);
  const request = attempt
    ? store.payment_request.find((candidate) => candidate.id === attempt.payment_request_id)
    : undefined;
  const suspense = store.suspense_case.find(
    (candidate) =>
      candidate.received_payment_id === row.id ||
      (row.provider_c2b_message_id !== null &&
        candidate.provider_c2b_message_id === row.provider_c2b_message_id)
  );
  return {
    ...paymentRow(store, row),
    request: request
      ? {
          public_id: request.public_id,
          merchant_transaction_id: request.merchant_transaction_id,
          status: request.status,
        }
      : null,
    // Every message for this receipt on this paybill, whichever channel reported it.
    messages: store.provider_c2b_message
      .filter(
        (message) =>
          message.collection_account_id === row.collection_account_id &&
          message.provider_transaction_id === row.provider_transaction_id
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
      .map((message) => ({
        id: message.id,
        stage: message.stage,
        raw_amount: message.raw_amount,
        currency: message.currency,
        bill_ref_raw: message.bill_ref_raw,
        payer_msisdn_masked: message.payer_msisdn_masked,
        provider_time: message.provider_time,
        match_method: message.match_method,
        decision: message.decision,
        reason_code: message.reason_code,
        raw_payload: message.raw_payload,
        created_at: message.created_at,
      })),
    suspense_case: suspense
      ? {
          id: suspense.id,
          reason_code: suspense.reason_code,
          status: suspense.status,
          resolution: suspense.resolution,
        }
      : null,
    webhooks: webhooksFor(store, (hook) => hook.received_payment_id === row.id),
  };
}

function referenceView(store: MockStore, row: PaymentReferenceRow) {
  const service = store.merchant_service.find(
    (candidate) => candidate.id === row.merchant_service_id
  );
  return {
    id: row.id,
    reference_code: row.reference_code,
    paybill: paybillOf(store, row.collection_account_id),
    ...merchantOf(store, row.organisation_id, row.merchant_service_id),
    merchant_bill_ref: row.merchant_bill_ref,
    amount_rule: row.amount_rule,
    expected_amount: row.expected_amount,
    currency: service?.currency ?? "KES",
    single_use: row.single_use,
    status: row.status,
    status_description: row.status_description,
    expires_at: row.expires_at,
    consumed_at: row.consumed_at,
    created_at: row.created_at,
  };
}

function referenceDetail(store: MockStore, row: PaymentReferenceRow) {
  const request = store.payment_request.find(
    (candidate) => candidate.payment_reference_id === row.id
  );
  return {
    ...referenceView(store, row),
    request: request
      ? {
          public_id: request.public_id,
          merchant_transaction_id: request.merchant_transaction_id,
          status: request.status,
        }
      : null,
    payments: store.received_payment
      .filter(
        (payment) =>
          referenceMatches(store, payment, row.id) ||
          (request !== undefined &&
            store.push_attempt.some(
              (attempt) =>
                attempt.id === payment.push_attempt_id && attempt.payment_request_id === request.id
            ))
      )
      .map((payment) => ({
        public_id: payment.public_id,
        provider_transaction_id: payment.provider_transaction_id,
        amount: payment.amount,
        status: payment.status,
        received_at: payment.received_at,
      })),
  };
}
