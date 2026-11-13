import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, pageOf, sortedBy, sumMoney } from "../core";
import { countBy, listFilter, newest } from "./collections";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutAttemptRow, PayoutRow, PrincipalType } from "@/types/db";

// `/payouts` (contract → Payouts, PAY-01): read-only, `psp.payout.view`. Destinations go out only
// masked; raw provider payloads have phone and account numbers masked (decided 2026-11-12).

const LIST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "merchant_id",
  "rail",
  "destination_type",
  "origin_system",
  "purpose",
  "provider_id",
  "batch_id",
  "currency",
  "failure_code",
  "from",
  "to",
  "search",
]);

/** A payout in one of these has finished; any other status is still in flight. */
const ENDED = new Set(["SUCCESS", "FAILED", "CANCELLED", "RETURNED"]);

const SORTS: Record<string, (row: PayoutRow) => string | bigint> = {
  created_at: (row) => row.created_at,
  amount: (row) => BigInt(row.amount),
  status: (row) => row.status,
};

export function handlePayouts(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "payouts") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);
  if (request.method !== "GET") return envelope(422, null, "Payouts are read-only here");

  if (parts[1] === "options" && parts.length === 2) {
    const merchants = [...new Set(store.payout.map((row) => row.organisation_id))];
    return envelope(200, {
      merchants: merchants
        .map((id) => ({ id, name: merchantName(store, id) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      providers: store.payout_provider.map((row) => ({
        id: row.id,
        code: row.provider_code,
        name: row.name,
      })),
      banks: store.bank
        .filter((row) => row.status === "ACTIVE" && (row.pesalink_enabled || row.eft_enabled))
        .map((row) => ({
          code: row.bank_code,
          name: row.name,
          country_code: row.country_code,
        })),
      mobile_providers: store.payout_provider
        .filter((row) => row.status === "ACTIVE" && row.provider_type === "MNO")
        .map((row) => ({
          code: row.provider_code,
          name: row.name,
          country_code: row.country_code,
        })),
      beneficiary_merchants: store.payout_merchant
        .map((row) => {
          const organisation = store.organisation.find((org) => org.id === row.merchant_id);
          if (!organisation)
            throw new Error(`Payout merchant ${row.merchant_id} has no organisation`);
          return {
            id: row.merchant_id,
            name: organisation.trading_name,
            country_code: organisation.country_code,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
      currencies: [...new Set(store.payout.map((row) => row.currency))].sort(),
      upload_merchants: store.payout_merchant
        .filter((row) => row.payouts_enabled)
        .map((row) => ({
          id: row.merchant_id,
          name: merchantName(store, row.merchant_id),
          currency: "KES",
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  }

  if (parts.length === 1) {
    const filter = listFilter(query, LIST_KEYS);
    if (!filter) return envelope(422);
    const search = query.get("search")?.trim();
    const rows = store.payout
      .filter((row) => {
        const attempt = lastAttempt(store, row.id);
        return (
          filter.equals("status", row.status) &&
          filter.equals("merchant_id", row.organisation_id) &&
          filter.equals("rail", attempt?.rail ?? "") &&
          filter.equals("destination_type", row.destination_type) &&
          filter.equals("origin_system", row.origin_system) &&
          filter.equals("purpose", row.purpose) &&
          filter.equals("provider_id", attempt?.payment_provider_id ?? "") &&
          filter.equals("batch_id", row.payout_batch_id ?? "") &&
          filter.equals("currency", row.currency) &&
          filter.equals("failure_code", row.failure_code ?? "") &&
          filter.within(row.created_at) &&
          (!search || matches(store, row, search))
        );
      })
      .sort(newest((row) => row.created_at));
    const sorted = sortedBy(
      rows,
      query,
      SORTS,
      newest((row) => row.created_at)
    );
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    return envelope(200, {
      ...pageOf(
        sorted.map((row) => payoutRow(store, row)),
        filter.page,
        filter.pageSize
      ),
      totals: countBy(store.payout, (row) => row.status),
      money: {
        total: sumMoney(rows, (row) => ({ ...row, fee: row.fee_amount })),
        paid: sumMoney(
          rows.filter((row) => row.status === "SUCCESS"),
          (row) => row
        ),
        in_flight: sumMoney(
          rows.filter((row) => !ENDED.has(row.status)),
          (row) => row
        ),
      },
    });
  }

  if (parts.length === 2) {
    const row = store.payout.find((candidate) => candidate.public_id === parts[1]);
    return row ? envelope(200, payoutDetail(store, row)) : envelope(404);
  }
  return envelope(404);
}

function matches(store: MockStore, row: PayoutRow, search: string) {
  const text = search.toLowerCase();
  return (
    row.client_reference.toLowerCase().includes(text) ||
    row.public_id === search ||
    store.payout_attempt.some(
      (attempt) =>
        attempt.payout_id === row.id && attempt.provider_transaction_id === search.toUpperCase()
    )
  );
}

const merchantName = (store: MockStore, id: number) =>
  store.organisation.find((org) => org.id === id)?.trading_name ?? "—";

const attemptsOf = (store: MockStore, payoutId: number) =>
  store.payout_attempt
    .filter((attempt) => attempt.payout_id === payoutId)
    .sort((a, b) => a.attempt_no - b.attempt_no);

/** The live or last attempt: its rail and provider are the payout's (contract → Payouts row). */
export const lastAttempt = (store: MockStore, payoutId: number): PayoutAttemptRow | undefined =>
  attemptsOf(store, payoutId).at(-1);

function providerRef(store: MockStore, id: number) {
  const row = store.payout_provider.find((provider) => provider.id === id)!;
  return { id: row.id, code: row.provider_code, name: row.name };
}

function personName(store: MockStore, userId: number) {
  const user = store.user_account.find((candidate) => candidate.id === userId);
  const person = user && store.person.find((candidate) => candidate.id === user.person_id);
  return person ? `${person.first_name} ${person.last_name}` : `User ${userId}`;
}

function principal(store: MockStore, type: PrincipalType | null, id: number | null) {
  if (!type || id === null) return null;
  const name =
    type === "ORGANISATION_APP"
      ? (store.api_client.find((client) => client.id === id)?.name ?? `API client ${id}`)
      : personName(store, id);
  return { type, name };
}

/** Phone and account numbers (9+ digits) inside a provider payload, down to their last 4. */
function maskPayload(value: unknown): unknown {
  const mask = (text: string) =>
    text.replace(/\d{9,}/g, (digits) => "•".repeat(digits.length - 4) + digits.slice(-4));
  if (typeof value === "string") return mask(value);
  if (typeof value === "number" && /\d{9,}/.test(String(value))) return mask(String(value));
  if (Array.isArray(value)) return value.map(maskPayload);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, maskPayload(item)]));
  return value;
}

/** The contract's payout row; the attention list (PAY-04) adds its own fields to it. */
export function payoutRow(store: MockStore, row: PayoutRow) {
  const attempt = lastAttempt(store, row.id);
  const batch = store.payout_batch.find((candidate) => candidate.id === row.payout_batch_id);
  const institution =
    row.bank_id !== null
      ? store.bank.find((bank) => bank.id === row.bank_id)?.name
      : row.destination_provider_id !== null
        ? store.payout_provider.find((provider) => provider.id === row.destination_provider_id)
            ?.name
        : undefined;
  return {
    public_id: row.public_id,
    merchant_id: row.organisation_id,
    merchant_name: merchantName(store, row.organisation_id),
    client_reference: row.client_reference,
    purpose: row.purpose,
    origin_system: row.origin_system,
    origin_reference: row.origin_reference,
    recipient_name: row.recipient_name,
    destination_type: row.destination_type,
    destination_masked: row.destination_masked,
    destination_institution: institution ?? null,
    rail: attempt?.rail ?? null,
    provider: attempt ? providerRef(store, attempt.payment_provider_id) : null,
    amount: row.amount,
    fee_amount: row.fee_amount,
    total_debit: String(BigInt(row.amount) + BigInt(row.fee_amount)),
    currency: row.currency,
    status: row.status,
    failure_code: row.failure_code,
    failure_detail: row.failure_detail,
    batch: batch
      ? {
          id: batch.id,
          public_id: batch.public_id,
          client_batch_reference: batch.client_batch_reference,
        }
      : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function payoutDetail(store: MockStore, row: PayoutRow) {
  const route = store.payout_route.find((candidate) => candidate.id === row.payout_route_id);
  const account =
    route && store.payout_account.find((candidate) => candidate.id === route.payout_account_id);
  const hold = store.ledger_hold.find(
    (candidate) => candidate.hold_reference === `payout:${row.id}`
  );
  return {
    ...payoutRow(store, row),
    country_code: row.country_code,
    narration: row.narration,
    scheduled_for: row.scheduled_for,
    requested_by: principal(store, row.requested_by_principal_type, row.requested_by_principal_id),
    funds_reserved_at: row.funds_reserved_at,
    submitted_at: row.submitted_at,
    completed_at: row.completed_at,
    route: route
      ? {
          id: route.id,
          rail: route.rail,
          priority: route.priority,
          min_amount: route.min_amount,
          max_amount: route.max_amount,
        }
      : null,
    funding_account: account
      ? {
          id: account.id,
          name: account.name,
          account_type: account.account_type,
          provider_name: providerRef(store, account.payment_provider_id).name,
        }
      : null,
    hold: hold
      ? {
          reference: hold.hold_reference,
          status: hold.status,
          amount: hold.amount,
          created_at: hold.created_at,
          closed_at: hold.closed_at,
        }
      : null,
    attempts: attemptsOf(store, row.id).map((attempt) => ({
      attempt_no: attempt.attempt_no,
      status: attempt.status,
      rail: attempt.rail,
      provider: providerRef(store, attempt.payment_provider_id),
      amount: attempt.amount,
      request_id: attempt.request_id,
      provider_transaction_id: attempt.provider_transaction_id,
      provider_result_code: attempt.provider_result_code,
      provider_result_desc: attempt.provider_result_desc,
      failure_is_final: attempt.failure_is_final,
      recipient_name_returned: attempt.recipient_name_returned,
      provider_fee: attempt.provider_fee,
      status_check_count: attempt.status_check_count,
      submitted_at: attempt.submitted_at,
      completed_at: attempt.completed_at,
      events: store.payout_attempt_event
        .filter((event) => event.payout_attempt_id === attempt.id)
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
      messages: store.provider_payout_message
        .filter((message) => message.payout_attempt_id === attempt.id)
        .sort((a, b) => a.received_at.localeCompare(b.received_at))
        .map((message) => ({
          id: message.id,
          message_type: message.message_type,
          provider_message_id: message.provider_message_id,
          received_at: message.received_at,
          processed_at: message.processed_at,
          raw_payload: maskPayload(message.raw_payload),
        })),
    })),
    approvals: store.payout_approval
      .filter((approval) => approval.payout_id === row.id)
      .sort((a, b) => a.decided_at.localeCompare(b.decided_at))
      .map((approval) => ({
        decision: approval.decision,
        approver: principal(
          store,
          approval.approver_principal_type,
          approval.approver_principal_id
        ),
        comment: approval.comment,
        decided_at: approval.decided_at,
      })),
    screening: store.payout_screening
      .filter((screening) => screening.payout_id === row.id)
      .map((screening) => ({
        screening_type: screening.screening_type,
        vendor: screening.vendor,
        vendor_reference: screening.vendor_reference,
        result: screening.result,
        review_outcome: screening.review_outcome,
        reviewed_by:
          screening.reviewed_by_principal_id === null
            ? null
            : personName(store, screening.reviewed_by_principal_id),
        checked_at: screening.checked_at,
      })),
    webhooks: store.payout_webhook
      .filter((webhook) => webhook.payout_id === row.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((webhook) => ({
        id: webhook.id,
        event_type: webhook.event_type,
        status: webhook.status,
        attempt_count: webhook.attempt_count,
        next_attempt_at: webhook.next_attempt_at,
        delivered_at: webhook.delivered_at,
        created_at: webhook.created_at,
      })),
  };
}
