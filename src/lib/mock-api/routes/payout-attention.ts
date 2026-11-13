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
  writeAudit,
  sumMoney,
} from "../core";
import { payoutRow } from "./payouts";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutAttemptRow, PayoutRow } from "@/types/db";

// `/payouts/attention` and the status query and retry actions (contract → Payouts needing
// attention, PAY-04). One live attempt per payout: a retry is never sent while one is live, because
// a second send could pay twice.

const LIVE = new Set(["CREATED", "SUBMITTED", "ACCEPTED", "UNKNOWN"]);
const ENDED = new Set(["SUCCESS", "FAILED", "CANCELLED", "RETURNED"]);
type Reason = "UNKNOWN" | "STUCK" | "RETRYABLE";

const attemptsOf = (store: MockStore, payoutId: number) =>
  store.payout_attempt
    .filter((row) => row.payout_id === payoutId)
    .sort((a, b) => a.attempt_no - b.attempt_no);
const liveAttempt = (store: MockStore, payoutId: number) =>
  attemptsOf(store, payoutId).find((row) => LIVE.has(row.status));

function reasonOf(store: MockStore, payout: PayoutRow, now: number): Reason | null {
  const attempts = attemptsOf(store, payout.id);
  const live = attempts.find((row) => LIVE.has(row.status));
  if (live) {
    if (live.status === "UNKNOWN") return "UNKNOWN";
    const provider = store.payout_provider.find((row) => row.id === live.payment_provider_id);
    const since = Date.parse(live.submitted_at ?? live.created_at);
    return provider && now - since > provider.max_unknown_age_seconds * 1000 ? "STUCK" : null;
  }
  const last = attempts.at(-1);
  return last?.status === "FAILED" && last.failure_is_final === false && !ENDED.has(payout.status)
    ? "RETRYABLE"
    : null;
}

/** Payouts needing attention, each with its reason and last attempt (PAY-04; PAY-11 counts them). */
export function attentionRows(store: MockStore, now: number) {
  return store.payout
    .map((payout) => {
      const reason = reasonOf(store, payout, now);
      const attempt = attemptsOf(store, payout.id).at(-1);
      return reason && attempt ? { payout, reason, attempt } : null;
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
}

const lastCheck = (store: MockStore, attempt: PayoutAttemptRow) =>
  store.payout_attempt_event
    .filter((row) => row.payout_attempt_id === attempt.id && row.source === "STATUS_QUERY")
    .map((row) => row.created_at)
    .sort()
    .at(-1) ?? null;

function providerRef(store: MockStore, id: number) {
  const row = store.payout_provider.find((provider) => provider.id === id)!;
  return { id: row.id, code: row.provider_code, name: row.name };
}

function attemptView(store: MockStore, attempt: PayoutAttemptRow) {
  return {
    attempt_no: attempt.attempt_no,
    status: attempt.status,
    provider: providerRef(store, attempt.payment_provider_id),
    request_id: attempt.request_id,
    provider_result_code: attempt.provider_result_code,
    provider_result_desc: attempt.provider_result_desc,
    failure_is_final: attempt.failure_is_final,
    submitted_at: attempt.submitted_at,
    status_check_count: attempt.status_check_count,
    last_status_check_at: lastCheck(store, attempt),
  };
}

export function handlePayoutAttention(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts") return undefined;
  const isList = parts[1] === "attention" && parts.length === 2;
  const action = parts.length === 3 ? parts[2] : undefined;
  if (!isList && action !== "status-query" && action !== "retry") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);

  if (isList) {
    if (request.method !== "GET") return envelope(422);
    const paging = pageParams(query);
    const allowed = new Set(["page", "pageSize", "reason", "provider_id"]);
    const reasonFilter = query.get("reason");
    if (
      !paging ||
      [...query.keys()].some((key) => !allowed.has(key)) ||
      (reasonFilter !== null && !["UNKNOWN", "STUCK", "RETRYABLE"].includes(reasonFilter))
    )
      return envelope(422);
    const now = Date.now();
    const all = attentionRows(store, now);
    const provider = query.get("provider_id");
    const rows = all
      .filter(
        (row) =>
          (!reasonFilter || row.reason === reasonFilter) &&
          (!provider || String(row.attempt.payment_provider_id) === provider)
      )
      .sort(
        (a, b) =>
          (a.attempt.submitted_at ?? "").localeCompare(b.attempt.submitted_at ?? "") ||
          a.payout.id - b.payout.id
      );
    const totals: Record<string, number> = { UNKNOWN: 0, STUCK: 0, RETRYABLE: 0 };
    for (const row of all) totals[row.reason] += 1;
    return envelope(200, {
      ...pageOf(
        rows.map(({ payout, reason, attempt }) => ({
          ...payoutRow(store, payout),
          reason,
          attempt: attemptView(store, attempt),
          max_unknown_age_seconds:
            store.payout_provider.find((row) => row.id === attempt.payment_provider_id)
              ?.max_unknown_age_seconds ?? null,
          can_status_query: reason !== "RETRYABLE",
          can_retry: reason === "RETRYABLE",
        })),
        paging.page,
        paging.pageSize
      ),
      totals,
      money: { at_stake: sumMoney(rows, ({ payout }) => payout) },
    });
  }

  if (request.method !== "POST") return envelope(422);
  if (!hasPermission(grants, P.payoutStatusQuery)) return envelope(403);
  const payout = store.payout.find((row) => row.public_id === parts[1]);
  if (!payout) return envelope(404);
  const body = (request.body ?? {}) as { updated_at?: unknown };

  return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
    const at = nowIso();
    const live = liveAttempt(store, payout.id);
    const event = (
      attempt: PayoutAttemptRow,
      from: string | null,
      to: string,
      source: string,
      code: string | null
    ) =>
      store.payout_attempt_event.push({
        id: Math.max(0, ...store.payout_attempt_event.map((row) => row.id)) + 1,
        payout_attempt_id: attempt.id,
        from_status: from,
        to_status: to,
        source,
        provider_result_code: code,
        detail: null,
        actor: source === "STATUS_QUERY" ? `staff:${userId}` : "payout-service",
        created_at: at,
      });

    if (action === "status-query") {
      if (!live) return refused(409, "NOTHING_TO_QUERY", "No attempt is waiting on the provider");
      if (!isCurrentVersion(body.updated_at, payout.updated_at))
        return refused(409, "STALE_VERSION", "Changed by someone else");
      live.status_check_count += 1;
      const settles = live.status === "UNKNOWN";
      const receipt = settles ? `SJQ${payout.id}${live.attempt_no}X7` : null;
      store.provider_payout_message.push({
        id: Math.max(0, ...store.provider_payout_message.map((row) => row.id)) + 1,
        payment_provider_id: live.payment_provider_id,
        message_type: "STATUS_RESPONSE",
        provider_message_id: `SQ_${payout.id}_${live.status_check_count}`,
        raw_payload: settles
          ? {
              Result: {
                ResultCode: 0,
                ResultDesc: "The transaction was completed",
                TransactionID: receipt,
              },
            }
          : { Result: { ResultCode: 0, ResultDesc: "The transaction is being processed" } },
        payout_attempt_id: live.id,
        received_at: at,
        processed_at: at,
      });
      if (!settles) {
        event(live, live.status, live.status, "STATUS_QUERY", "0");
        writeAudit(store, {
          user_account_id: userId,
          action: "PAYOUT_STATUS_QUERIED",
          entity_type: "payout",
          entity_id: payout.id,
          organisation_id: payout.organisation_id,
          new_values: { outcome: "STILL_PENDING" },
        });
        return envelope(
          200,
          {
            outcome: "STILL_PENDING",
            status: payout.status,
            attempt: attemptView(store, live),
          },
          "Still with the provider"
        );
      }
      event(live, live.status, "SUCCESS", "STATUS_QUERY", "0");
      live.status = "SUCCESS";
      live.provider_transaction_id = receipt;
      live.provider_result_code = "0";
      live.provider_result_desc = "The transaction was completed";
      live.completed_at = at;
      payout.status = "SUCCESS";
      payout.completed_at = at;
      payout.updated_at = at;
      const hold = store.ledger_hold.find((row) => row.hold_reference === `payout:${payout.id}`);
      if (hold && hold.status === "ACTIVE") {
        hold.status = "CAPTURED";
        hold.closed_at = at;
      }
      writeAudit(store, {
        user_account_id: userId,
        action: "PAYOUT_STATUS_QUERIED",
        entity_type: "payout",
        entity_id: payout.id,
        organisation_id: payout.organisation_id,
        old_values: { status: "UNKNOWN" },
        new_values: { outcome: "SETTLED", status: "SUCCESS" },
      });
      return envelope(
        200,
        {
          outcome: "SETTLED",
          status: payout.status,
          attempt: attemptView(store, live),
        },
        "The provider confirmed it was paid"
      );
    }

    // Retry.
    if (live)
      return refused(
        409,
        "LIVE_ATTEMPT",
        "An attempt is still live: a second send could pay twice"
      );
    const last = attemptsOf(store, payout.id).at(-1);
    if (last?.status === "FAILED" && last.failure_is_final)
      return refused(409, "FINAL_FAILURE", "The provider's failure was final; it can't be retried");
    if (!last || last.status !== "FAILED" || ENDED.has(payout.status))
      return refused(
        409,
        "NOT_RETRYABLE",
        "Only a payout whose last attempt failed can be retried"
      );
    if (!isCurrentVersion(body.updated_at, payout.updated_at))
      return refused(409, "STALE_VERSION", "Changed by someone else");
    const attempt: PayoutAttemptRow = {
      ...last,
      id: Math.max(0, ...store.payout_attempt.map((row) => row.id)) + 1,
      attempt_no: last.attempt_no + 1,
      status: "SUBMITTED",
      request_id: `PO-${payout.id}-${last.attempt_no + 1}`,
      provider_transaction_id: null,
      provider_result_code: null,
      provider_result_desc: null,
      failure_is_final: null,
      recipient_name_returned: null,
      provider_fee: null,
      status_check_count: 0,
      submitted_at: at,
      completed_at: null,
      created_at: at,
    };
    store.payout_attempt.push(attempt);
    event(attempt, null, "CREATED", "OPS", null);
    event(attempt, "CREATED", "SUBMITTED", "API", null);
    payout.status = "SUBMITTED";
    payout.submitted_at = at;
    payout.updated_at = at;
    writeAudit(store, {
      user_account_id: userId,
      action: "PAYOUT_RETRIED",
      entity_type: "payout",
      entity_id: payout.id,
      organisation_id: payout.organisation_id,
      new_values: { attempt_no: attempt.attempt_no },
    });
    return envelope(
      200,
      { status: payout.status, attempt: attemptView(store, attempt) },
      "Sent again"
    );
  });
}
