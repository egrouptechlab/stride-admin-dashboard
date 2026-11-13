import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  newestFirst,
  nowIso,
  pageOf,
  pageParams,
  refused,
  sortedBy,
  writeAudit,
} from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutWebhookRow } from "@/types/db";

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

export function handlePayoutWebhooks(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts") return undefined;
  const single = parts[1] === "webhooks";
  const bulk = parts[1] === "merchants" && parts[3] === "webhooks";
  if (!single && !bulk) return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);

  if (bulk) {
    const merchantId = Number(parts[2]);
    const merchant = store.payout_merchant.find((item) => item.merchant_id === merchantId);
    if (!Number.isSafeInteger(merchantId) || merchantId < 1 || !merchant) return envelope(404);
    if (!hasPermission(grants, P.payoutWebhookBulkResend)) return envelope(403);
    const deadOnes = () =>
      store.payout_webhook.filter(
        (row) => row.organisation_id === merchantId && row.status === "DEAD"
      );
    if (request.method === "GET" && parts[4] === "dead")
      return envelope(200, {
        count: deadOnes().length,
        webhook_url: merchant.payout_webhook_url,
      });
    if (request.method === "POST" && parts[4] === "resend-dead") {
      const body = (request.body ?? {}) as { expected_count?: unknown };
      if (!Number.isInteger(body.expected_count) || (body.expected_count as number) < 1)
        return refused(422, "NOTHING_TO_RESEND", "There are no dead webhooks to resend");
      if (!request.idempotencyKey)
        return refused(422, "IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key");
      return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
        if (!merchant.payout_webhook_url)
          return refused(
            422,
            "NO_WEBHOOK_URL",
            "The merchant has no payout webhook URL to send to"
          );
        const rows = deadOnes();
        if (rows.length !== body.expected_count)
          return envelope(
            409,
            { count: rows.length },
            `There are now ${rows.length} dead payout webhooks`,
            { errorCode: "COUNT_CHANGED" }
          );
        const now = nowIso();
        for (const row of rows) requeue(row, now);
        writeAudit(store, {
          user_account_id: userId,
          action: "PAYOUT_WEBHOOKS_RESENT_DEAD",
          entity_type: "payout_merchant",
          entity_id: merchantId,
          organisation_id: merchantId,
          new_values: { resent: rows.length, webhook_ids: rows.map((row) => row.id) },
        });
        return envelope(200, { resent: rows.length }, `${rows.length} payout webhooks queued`);
      });
    }
    return envelope(404);
  }

  if (request.method === "GET" && parts.length === 2) {
    const paging = pageParams(query);
    if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
    const from = query.get("from");
    const to = query.get("to");
    const fromTime = from ? Date.parse(from) : undefined;
    const toTime = to ? Date.parse(to) : undefined;
    if (
      (fromTime !== undefined && !Number.isFinite(fromTime)) ||
      (toTime !== undefined && !Number.isFinite(toTime)) ||
      (fromTime !== undefined && toTime !== undefined && fromTime >= toTime)
    )
      return envelope(422);
    const merchantId = query.get("merchant_id");
    if (merchantId !== null && (!/^\d+$/.test(merchantId) || Number(merchantId) < 1))
      return envelope(422);
    const search = query.get("search")?.trim().toLowerCase();
    const views = store.payout_webhook.map((row) => webhookView(store, row));
    const rows = views
      .filter(
        (row) =>
          (query.get("status") === null || row.status === query.get("status")) &&
          (query.get("event_type") === null || row.event_type === query.get("event_type")) &&
          (merchantId === null || String(row.merchant_id) === merchantId) &&
          (fromTime === undefined || Date.parse(row.created_at) >= fromTime) &&
          (toTime === undefined || Date.parse(row.created_at) < toTime) &&
          (!search ||
            row.idempotency_key.toLowerCase().includes(search) ||
            (row.subject?.label ?? "").toLowerCase().includes(search))
      )
      .sort(newestFirst);
    const sorted = sortedBy(rows, query, WEBHOOK_SORTS, newestFirst);
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    const totals = Object.fromEntries(
      STATUSES.map((status) => [status, views.filter((row) => row.status === status).length])
    );
    return envelope(200, { ...pageOf(sorted, paging.page, paging.pageSize), totals });
  }

  const row = store.payout_webhook.find((candidate) => candidate.id === Number(parts[2]));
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
        attempted_at: attempt.attempted_at,
      })),
    });

  if (request.method === "POST" && parts[3] === "resend" && parts.length === 4) {
    if (!hasPermission(grants, P.payoutWebhookResend)) return envelope(403);
    const body = (request.body ?? {}) as { version?: unknown };
    if (typeof body.version !== "string" || !body.version)
      return refused(422, "VALIDATION", "Send the webhook version you reviewed");
    if (!request.idempotencyKey)
      return refused(422, "IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key");
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      if (body.version !== row.version)
        return envelope(409, webhookView(store, row), "Changed by someone else", {
          errorCode: "STALE_VERSION",
        });
      if (!RESENDABLE.has(row.status))
        return refused(422, "NOT_RESENDABLE", "Only a failed or dead payout webhook can be resent");
      const merchant = store.payout_merchant.find(
        (item) => item.merchant_id === row.organisation_id
      );
      if (!merchant?.payout_webhook_url)
        return refused(422, "NO_WEBHOOK_URL", "The merchant has no payout webhook URL to send to");
      const before = row.status;
      requeue(row, nowIso());
      writeAudit(store, {
        user_account_id: userId,
        action: "PAYOUT_WEBHOOK_RESENT",
        entity_type: "merchant_webhook",
        entity_id: row.id,
        organisation_id: row.organisation_id,
        old_values: { status: before },
        new_values: { status: row.status },
      });
      return envelope(200, webhookView(store, row), "Payout webhook queued");
    });
  }
  return envelope(404);
}

function requeue(row: PayoutWebhookRow, now: string) {
  Object.assign(row, {
    status: "PENDING",
    next_attempt_at: now,
    delivered_at: null,
    version: crypto.randomUUID(),
  });
}

function attemptsOf(store: MockStore, webhookId: number) {
  return store.payout_webhook_attempt
    .filter((attempt) => attempt.webhook_id === webhookId)
    .sort((a, b) => a.attempt_no - b.attempt_no);
}

function subjectOf(store: MockStore, row: PayoutWebhookRow) {
  if (row.payout_id !== null) {
    const payout = store.payout.find((candidate) => candidate.id === row.payout_id);
    if (payout)
      return {
        type: "PAYOUT" as const,
        public_id: payout.public_id,
        label: payout.client_reference,
      };
  }
  if (row.payout_batch_id !== null) {
    const batch = store.payout_batch.find((candidate) => candidate.id === row.payout_batch_id);
    if (batch)
      return {
        type: "PAYOUT_BATCH" as const,
        public_id: batch.public_id,
        label: batch.client_batch_reference,
      };
  }
  return null;
}

function webhookView(store: MockStore, row: PayoutWebhookRow) {
  const attempts = attemptsOf(store, row.id);
  const last = attempts.at(-1);
  const merchant = store.payout_merchant.find(
    (candidate) => candidate.merchant_id === row.organisation_id
  );
  return {
    id: row.id,
    merchant_id: row.organisation_id,
    merchant_name:
      store.organisation.find((org) => org.id === row.organisation_id)?.trading_name ??
      "Unknown merchant",
    webhook_url: merchant?.payout_webhook_url ?? null,
    event_type: row.event_type,
    idempotency_key: row.idempotency_key,
    subject: subjectOf(store, row),
    status: row.status,
    status_description: last?.error_message ?? null,
    next_attempt_at: row.next_attempt_at,
    attempt_count: row.attempt_count,
    last_attempt: last
      ? {
          attempt_no: last.attempt_no,
          http_status: last.http_status,
          response_ms: last.response_ms,
          error_message: last.error_message,
          attempted_at: last.attempted_at,
        }
      : null,
    created_at: row.created_at,
    version: row.version,
  };
}
