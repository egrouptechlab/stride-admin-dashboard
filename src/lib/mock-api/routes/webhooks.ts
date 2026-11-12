import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  isCurrentVersion,
  nowIso,
  pageOf,
  pageParams,
  refused,
  sortedBy,
  writeAudit,
} from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MerchantWebhookRow, MockStore } from "@/types/db";

// `/collections/webhooks` and the per-merchant bulk resend (contract → Merchant webhooks, COL-05).

const LIST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "event_type",
  "merchant_id",
  "from",
  "to",
  "search",
]);
const STATUSES = ["PENDING", "DELIVERED", "FAILED", "DEAD"] as const;
const RESENDABLE = new Set(["FAILED", "DEAD"]);
type WebhookView = ReturnType<typeof webhookView>;
const WEBHOOK_SORTS = {
  created_at: (row: WebhookView) => row.created_at,
  attempt_count: (row: WebhookView) => row.attempt_count,
  next_attempt_at: (row: WebhookView) => row.next_attempt_at,
};

export function handleWebhooks(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "collections") return undefined;
  const single = parts[1] === "webhooks";
  const bulk = parts[1] === "merchants" && parts[3] === "webhooks";
  if (!single && !bulk) return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);

  if (bulk) {
    if (!hasPermission(grants, P.webhookBulkResend)) return envelope(403);
    const merchantId = Number(parts[2]);
    const deadOnes = () =>
      store.merchant_webhook.filter(
        (row) => row.organisation_id === merchantId && row.status === "DEAD"
      );
    const url = urlOf(store, merchantId);
    if (request.method === "GET" && parts[4] === "dead")
      return envelope(200, { count: deadOnes().length, webhook_url: url });
    if (request.method === "POST" && parts[4] === "resend-dead") {
      const body = (request.body ?? {}) as { expected_count?: unknown };
      if (!Number.isInteger(body.expected_count) || (body.expected_count as number) < 0)
        return envelope(422, null, "Send the count you confirmed", { errorCode: "VALIDATION" });
      return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
        if (!url)
          return refused(422, "NO_WEBHOOK_URL", "The merchant has no webhook URL to send to");
        const rows = deadOnes();
        if (rows.length !== body.expected_count)
          return envelope(
            409,
            { count: rows.length },
            `There are now ${rows.length} dead webhooks`,
            {
              errorCode: "COUNT_CHANGED",
            }
          );
        const now = nowIso();
        for (const row of rows) requeue(row, now);
        writeAudit(store, {
          user_account_id: userId,
          action: "WEBHOOKS_RESENT_DEAD",
          entity_type: "organisation",
          entity_id: merchantId,
          organisation_id: merchantId,
          new_values: { resent: rows.length, webhook_ids: rows.map((row) => row.id) },
        });
        return envelope(200, { resent: rows.length }, `${rows.length} webhooks queued again`);
      });
    }
    return envelope(404);
  }

  if (request.method === "GET" && parts.length === 2) {
    const paging = pageParams(query);
    if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
    const from = query.get("from");
    const to = query.get("to");
    const search = query.get("search")?.trim().toLowerCase();
    const views = store.merchant_webhook.map((row) => webhookView(store, row));
    const rows = views
      .filter(
        (row) =>
          (query.get("status") === null || row.status === query.get("status")) &&
          (query.get("event_type") === null || row.event_type === query.get("event_type")) &&
          (query.get("merchant_id") === null ||
            String(row.merchant_id) === query.get("merchant_id")) &&
          (!from || Date.parse(row.created_at) >= Date.parse(from)) &&
          (!to || Date.parse(row.created_at) < Date.parse(to)) &&
          (!search ||
            row.idempotency_key.toLowerCase().includes(search) ||
            (row.subject?.label ?? "").toLowerCase().includes(search))
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    const sorted = sortedBy(
      rows,
      query,
      WEBHOOK_SORTS,
      (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id
    );
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    const totals = Object.fromEntries(
      STATUSES.map((status) => [status, views.filter((row) => row.status === status).length])
    );
    return envelope(200, { ...pageOf(sorted, paging.page, paging.pageSize), totals });
  }

  const row = store.merchant_webhook.find((candidate) => candidate.id === Number(parts[2]));
  if (!row) return envelope(404);
  if (request.method === "GET" && parts.length === 3)
    return envelope(200, {
      ...webhookView(store, row),
      payload: row.payload,
      attempts: attemptsOf(store, row.id).map((attempt) => ({
        attempt_no: attempt.attempt_no,
        http_status: attempt.http_status,
        response_ms: attempt.response_ms,
        error_message: attempt.error_message,
        created_at: attempt.created_at,
      })),
    });

  if (request.method === "POST" && parts[3] === "resend" && parts.length === 4) {
    if (!hasPermission(grants, P.webhookResend)) return envelope(403);
    const body = (request.body ?? {}) as { updated_at?: unknown };
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      if (!isCurrentVersion(body.updated_at, row.updated_at))
        return envelope(409, webhookView(store, row), "Changed by someone else", {
          errorCode: "STALE_VERSION",
        });
      if (!RESENDABLE.has(row.status))
        return refused(422, "NOT_RESENDABLE", "Only a failed or dead webhook can be resent");
      if (!urlOf(store, row.organisation_id))
        return refused(422, "NO_WEBHOOK_URL", "The merchant has no webhook URL to send to");
      const before = row.status;
      requeue(row, nowIso());
      writeAudit(store, {
        user_account_id: userId,
        action: "WEBHOOK_RESENT",
        entity_type: "merchant_webhook",
        entity_id: row.id,
        organisation_id: row.organisation_id,
        old_values: { status: before },
        new_values: { status: row.status },
      });
      return envelope(200, webhookView(store, row), "Webhook queued again");
    });
  }
  return envelope(404);
}

/** Back to PENDING for an attempt now; the idempotency key and payload stay as they were. */
function requeue(row: MerchantWebhookRow, now: string) {
  Object.assign(row, {
    status: "PENDING",
    next_attempt_at: now,
    status_description: null,
    updated_at: now,
  });
}

const urlOf = (store: MockStore, merchantId: number) =>
  store.collection_merchant.find((row) => row.organisation_id === merchantId)
    ?.collection_webhook_url ?? null;

const attemptsOf = (store: MockStore, webhookId: number) =>
  store.merchant_webhook_attempt
    .filter((attempt) => attempt.merchant_webhook_id === webhookId)
    .sort((a, b) => a.attempt_no - b.attempt_no);

function subjectOf(store: MockStore, row: MerchantWebhookRow) {
  if (row.payment_request_id !== null) {
    const request = store.payment_request.find(
      (candidate) => candidate.id === row.payment_request_id
    );
    if (request)
      return {
        type: "PAYMENT_REQUEST",
        public_id: request.public_id,
        label: request.merchant_transaction_id,
      };
  }
  if (row.received_payment_id !== null) {
    const payment = store.received_payment.find(
      (candidate) => candidate.id === row.received_payment_id
    );
    if (payment)
      return {
        type: "RECEIVED_PAYMENT",
        public_id: payment.public_id,
        label: payment.provider_transaction_id,
      };
  }
  return null;
}

function webhookView(store: MockStore, row: MerchantWebhookRow) {
  const attempts = attemptsOf(store, row.id);
  const last = attempts.at(-1);
  return {
    id: row.id,
    merchant_id: row.organisation_id,
    merchant_name:
      store.organisation.find((org) => org.id === row.organisation_id)?.trading_name ??
      "Unknown merchant",
    webhook_url: urlOf(store, row.organisation_id),
    event_type: row.event_type,
    idempotency_key: row.idempotency_key,
    subject: subjectOf(store, row),
    status: row.status,
    status_description: row.status_description,
    next_attempt_at: row.next_attempt_at,
    attempt_count: row.attempt_count,
    last_attempt: last
      ? {
          http_status: last.http_status,
          response_ms: last.response_ms,
          error_message: last.error_message,
          created_at: last.created_at,
        }
      : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
