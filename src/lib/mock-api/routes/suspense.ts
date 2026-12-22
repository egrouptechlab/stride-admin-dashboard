import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  pageOf,
  pageParams,
  refused,
  sortedBy,
  writeAudit,
  sumMoney,
} from "../core";
import { personOf } from "./accounts";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, SuspenseCaseRow } from "@/types/db";

// `/collections/suspense-cases` (contract → Suspense queue, COL-04). Money moves only in the
// collection and payout services; the mock stands in for both.

const LIST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "reason_code",
  "collection_account_id",
  "overdue",
  "from",
  "to",
  "search",
]);
const STATUSES = ["OPEN", "IN_REVIEW", "REVERSAL_PENDING", "CLOSED"] as const;
type CaseView = ReturnType<typeof caseView>;
// Sort fields (contract → Suspense queue). Amounts may carry cents here, so they sort as numbers.
const CASE_SORTS = {
  created_at: (row: CaseView) => row.created_at,
  sla_deadline_at: (row: CaseView) => row.sla_deadline_at,
  amount: (row: CaseView) => Number(row.amount),
};
const RESOLVABLE = new Set(["OPEN", "IN_REVIEW"]);

export function handleSuspense(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "collections" || parts[1] !== "suspense-cases") return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);
  const [, , rawId, action] = parts;

  if (request.method === "GET" && parts.length === 2) {
    const paging = pageParams(query);
    if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
    const overdue = query.get("overdue");
    if (overdue !== null && overdue !== "true") return envelope(422);
    const now = Date.now();
    const search = query.get("search")?.trim().toUpperCase();
    const from = query.get("from");
    const to = query.get("to");
    const views = store.suspense_case.map((row) => caseView(store, row));
    const rows = views
      .filter(
        (row) =>
          (query.get("status") === null || row.status === query.get("status")) &&
          (query.get("reason_code") === null || row.reason_code === query.get("reason_code")) &&
          (query.get("collection_account_id") === null ||
            String(row.paybill.id) === query.get("collection_account_id")) &&
          (overdue === null || isOverdue(row, now)) &&
          (!from || Date.parse(row.created_at) >= Date.parse(from)) &&
          (!to || Date.parse(row.created_at) < Date.parse(to)) &&
          (!search ||
            row.receipt.includes(search) ||
            (row.bill_ref_raw ?? "").toUpperCase().includes(search))
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
    const sorted = sortedBy(
      rows,
      query,
      CASE_SORTS,
      (a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id
    );
    if (!sorted) return envelope(422, null, "The queue can't be sorted by that");
    const totals = Object.fromEntries(
      STATUSES.map((status) => [status, views.filter((row) => row.status === status).length])
    );
    return envelope(200, {
      ...pageOf(sorted, paging.page, paging.pageSize),
      totals,
      overdue_open: views.filter((row) => isOverdue(row, now)).length,
      // Cases over a raw C2B message may carry cents: counted apart, never summed.
      money: {
        held: sumMoney(
          rows.filter((row) => row.c2b_message_id === null),
          (row) => row
        ),
      },
      raw_cases: rows.filter((row) => row.c2b_message_id !== null).length,
    });
  }

  const row = store.suspense_case.find((candidate) => candidate.id === Number(rawId));
  if (!row) return envelope(404);

  if (request.method === "GET" && parts.length === 3) return envelope(200, caseView(store, row));
  if (request.method === "GET" && action === "allocation-options" && parts.length === 4) {
    if (!hasPermission(grants, P.suspenseResolve)) return envelope(403);
    return envelope(200, { services: allocationOptions(store, row, query.get("search")) });
  }
  if (request.method !== "POST" || parts.length !== 4) return envelope(404);

  const needed = action === "take" ? P.suspenseWork : P.suspenseResolve;
  if (!["take", "allocate", "reverse", "write-off"].includes(action)) return envelope(404);
  if (!hasPermission(grants, needed)) return envelope(403);
  const body = (request.body ?? {}) as Record<string, unknown>;

  return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
    const textField = action === "write-off" ? "reason" : "note";
    const allowed = new Set([
      "updated_at",
      textField,
      ...(action === "allocate" ? ["merchant_service_id"] : []),
    ]);
    const unknown = Object.keys(body).filter((key) => !allowed.has(key));
    if (unknown.length)
      return invalid(
        unknown.map((field) => ({ field, message: "Not accepted here" })),
        "UNKNOWN_FIELD"
      );
    const text = typeof body[textField] === "string" ? (body[textField] as string).trim() : "";
    if (text.length < 3 || text.length > 255)
      return invalid([{ field: textField, message: "Use 3 to 255 characters" }]);
    if (!isCurrentVersion(body.updated_at, row.updated_at))
      return envelope(409, caseView(store, row), "Changed by someone else", {
        errorCode: "STALE_VERSION",
      });
    if (row.status === "CLOSED" || row.status === "REVERSAL_PENDING")
      return refused(
        422,
        "CASE_CLOSED",
        row.status === "CLOSED" ? "This case is closed" : "A reversal is under way for this case"
      );

    const now = nowIso();
    const before = { status: row.status, resolution: row.resolution };
    if (action === "take") {
      if (row.status !== "OPEN")
        return refused(422, "CASE_NOT_OPEN", "Only an open case can be taken");
      Object.assign(row, {
        status: "IN_REVIEW",
        status_description: text,
        taken_by: userId,
        updated_at: now,
      });
      audit(store, userId, row, "SUSPENSE_CASE_TAKEN", before);
      return envelope(200, caseView(store, row), "Case taken");
    }
    if (!RESOLVABLE.has(row.status))
      return refused(422, "CASE_CLOSED", "This case can't be resolved");

    if (action === "allocate") {
      const payment = store.received_payment.find(
        (candidate) => candidate.id === row.received_payment_id
      );
      if (!payment)
        return refused(
          422,
          "NO_RECEIVED_PAYMENT",
          "This money was never received as a payment: reverse or write it off"
        );
      const service = store.merchant_service.find(
        (candidate) => candidate.id === Number(body.merchant_service_id)
      );
      if (!service || service.is_deleted)
        return invalid([{ field: "merchant_service_id", message: "Choose a merchant service" }]);
      const why = ineligible(store, service, payment.currency);
      if (why) return refused(422, why.code, why.message);
      Object.assign(payment, {
        organisation_id: service.organisation_id,
        merchant_service_id: service.id,
        allocation_method: "MANUAL",
        allocated_at: now,
        status: "ALLOCATED",
        status_description: null,
      });
      resolve(row, userId, now, "ALLOCATED_TO_MERCHANT", text);
      const merchant = store.collection_merchant.find(
        (candidate) => candidate.organisation_id === service.organisation_id
      );
      if (merchant?.collection_webhook_url)
        store.merchant_webhook.push({
          id: Math.max(0, ...store.merchant_webhook.map((hook) => hook.id)) + 1,
          organisation_id: service.organisation_id,
          event_type: "SUSPENSE_ALLOCATED",
          idempotency_key: `whk_suspense_${row.id}`,
          received_payment_id: payment.id,
          payment_request_id: null,
          payload: {
            amount: payment.amount,
            receipt: payment.provider_transaction_id,
            suspense_case: row.id,
          },
          next_attempt_at: now,
          status: "PENDING",
          status_description: null,
          attempt_count: 0,
          created_at: now,
          updated_at: now,
        });
      audit(store, userId, row, "SUSPENSE_ALLOCATED", before, service.organisation_id);
      return envelope(200, caseView(store, row), "Allocated to the merchant");
    }
    if (action === "reverse") {
      Object.assign(row, {
        status: "REVERSAL_PENDING",
        status_description: text,
        reversal_payout_reference: `po_${row.id.toString(36).toUpperCase()}${Date.now().toString(36).toUpperCase()}`,
        updated_at: now,
      });
      audit(store, userId, row, "SUSPENSE_REVERSAL_REQUESTED", before);
      return envelope(200, caseView(store, row), "Reversal requested");
    }
    resolve(row, userId, now, "WRITTEN_OFF", text);
    audit(store, userId, row, "SUSPENSE_WRITTEN_OFF", before);
    return envelope(200, caseView(store, row), "Written off");
  });
}

function resolve(
  row: SuspenseCaseRow,
  userId: number,
  now: string,
  resolution: string,
  note: string
) {
  Object.assign(row, {
    status: "CLOSED",
    resolution,
    resolved_by: userId,
    resolved_at: now,
    status_description: note,
    updated_at: now,
  });
}

function audit(
  store: MockStore,
  userId: number,
  row: SuspenseCaseRow,
  action: string,
  before: Record<string, unknown>,
  organisationId?: number
) {
  writeAudit(store, {
    user_account_id: userId,
    action,
    entity_type: "suspense_case",
    entity_id: row.id,
    organisation_id: organisationId,
    old_values: before,
    new_values: {
      status: row.status,
      resolution: row.resolution,
      status_description: row.status_description,
    },
  });
}

/** Why a service can't take this money, as the collection service would refuse it. */
function ineligible(
  store: MockStore,
  service: MockStore["merchant_service"][number],
  currency: string
) {
  if (service.currency !== currency)
    return {
      code: "CURRENCY_MISMATCH",
      message: `Currency ${service.currency}, payment ${currency}`,
    };
  const organisation = store.organisation.find((row) => row.id === service.organisation_id);
  if (organisation?.status !== "ACTIVE")
    return { code: "MERCHANT_NOT_ACTIVE", message: "Merchant not active" };
  if (service.status !== "ACTIVE")
    return { code: "SERVICE_NOT_ACTIVE", message: "Service disabled" };
  return null;
}

function allocationOptions(store: MockStore, row: SuspenseCaseRow, search: string | null) {
  const payment = store.received_payment.find(
    (candidate) => candidate.id === row.received_payment_id
  );
  const currency = payment?.currency ?? "KES";
  const term = search?.trim().toLowerCase();
  return store.merchant_service
    .filter((service) => !service.is_deleted)
    .map((service) => {
      const organisation = store.organisation.find(
        (candidate) => candidate.id === service.organisation_id
      );
      const code = store.collection_merchant.find(
        (candidate) => candidate.organisation_id === service.organisation_id
      )?.merchant_code;
      const why = payment
        ? ineligible(store, service, currency)
        : { message: "No received payment to allocate" };
      return {
        merchant_service_id: service.id,
        merchant_id: service.organisation_id,
        merchant_name: organisation?.trading_name ?? "Unknown merchant",
        merchant_code: code ?? null,
        service_code: service.service_code,
        currency: service.currency,
        eligible: !why,
        reason: why?.message ?? null,
      };
    })
    .filter(
      (option) =>
        !term ||
        option.merchant_name.toLowerCase().includes(term) ||
        (option.merchant_code ?? "").toLowerCase().includes(term) ||
        option.service_code.toLowerCase().includes(term)
    )
    .slice(0, 20);
}

const staffRef = (store: MockStore, id: number | null) => {
  if (id === null) return null;
  const account = store.user_account.find((row) => row.id === id);
  const person = account ? personOf(store, account) : undefined;
  return { id, name: person ? `${person.first_name} ${person.last_name}` : `User #${id}` };
};

function isOverdue(row: { status: string; sla_deadline_at: string }, now: number) {
  return RESOLVABLE.has(row.status) && Date.parse(row.sla_deadline_at) < now;
}

function caseView(store: MockStore, row: SuspenseCaseRow) {
  const payment = store.received_payment.find(
    (candidate) => candidate.id === row.received_payment_id
  );
  const messageId = payment?.provider_c2b_message_id ?? row.provider_c2b_message_id;
  const message = store.provider_c2b_message.find((candidate) => candidate.id === messageId);
  const accountId = payment?.collection_account_id ?? message?.collection_account_id ?? 0;
  const paybill = store.collection_account.find((account) => account.id === accountId);
  return {
    id: row.id,
    status: row.status,
    status_description: row.status_description,
    reason_code: row.reason_code,
    // A raw C2B message keeps its decimal amount (it couldn't become a whole-unit payment).
    amount: payment?.amount ?? message?.raw_amount ?? "0",
    currency: payment?.currency ?? message?.currency ?? "KES",
    paybill: { id: accountId, shortcode: paybill?.shortcode ?? "—", name: paybill?.name ?? "—" },
    receipt: payment?.provider_transaction_id ?? message?.provider_transaction_id ?? "—",
    bill_ref_raw: message?.bill_ref_raw ?? null,
    payer_msisdn_masked: payment?.payer_msisdn_masked ?? message?.payer_msisdn_masked ?? null,
    received_payment: payment ? { public_id: payment.public_id, status: payment.status } : null,
    c2b_message_id: payment ? null : (row.provider_c2b_message_id ?? null),
    taken_by: staffRef(store, row.taken_by),
    resolution: row.resolution,
    resolved_by: staffRef(store, row.resolved_by),
    resolved_at: row.resolved_at,
    reversal_payout_reference: row.reversal_payout_reference,
    created_at: row.created_at,
    sla_deadline_at: row.sla_deadline_at,
    updated_at: row.updated_at,
  };
}
