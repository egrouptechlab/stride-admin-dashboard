import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  pageParams,
  refused,
  writeAudit,
  pageOf,
  sumMoney,
} from "../core";
import { eatToday, eatDayToUtcRange } from "../../time";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutBatchRow, PayoutRow, PrincipalType } from "@/types/db";

// `/payouts/approvals` (contract → Payout approval queue, PAY-03). Staff decide what staff or a
// platform job made; merchants' own approvals show read-only. Four eyes, once per person, a
// comment to reject, no approval while screening is open (decided 2026-11-12).

const PLATFORM_JOBS = new Set(["SETTLEMENT_JOB", "COLLECTION_REFUND", "REMITTANCE"]);
const NOT_DEBITED = new Set(["FAILED", "CANCELLED", "RETURNED"]);
const OPEN_SCREENING = new Set(["HIT", "REVIEW"]);

type Subject =
  { type: "PAYOUT"; row: PayoutRow } | { type: "BATCH"; row: PayoutBatchRow; items: PayoutRow[] };

const queueOfPayout = (row: PayoutRow) =>
  PLATFORM_JOBS.has(row.origin_system) || row.requested_by_principal_type === "PLATFORM_STAFF"
    ? "STAFF"
    : "MERCHANT";
const queueOfBatch = (row: PayoutBatchRow) =>
  row.created_by_principal_type === "PLATFORM_STAFF" ? "STAFF" : "MERCHANT";

const makerIdOf = (subject: Subject) =>
  subject.type === "PAYOUT"
    ? subject.row.requested_by_principal_type === "PLATFORM_STAFF"
      ? subject.row.requested_by_principal_id
      : null
    : subject.row.created_by_principal_type === "PLATFORM_STAFF"
      ? subject.row.created_by_principal_id
      : null;

function pending(store: MockStore): Subject[] {
  const payouts: Subject[] = store.payout
    .filter((row) => row.status === "PENDING_APPROVAL" && row.payout_batch_id === null)
    .map((row) => ({ type: "PAYOUT", row }));
  const batches: Subject[] = store.payout_batch
    .filter((row) => row.status === "PENDING_APPROVAL")
    .map((row) => ({
      type: "BATCH",
      row,
      items: store.payout.filter((payout) => payout.payout_batch_id === row.id),
    }));
  return [...payouts, ...batches];
}

const payoutsOf = (subject: Subject) => (subject.type === "PAYOUT" ? [subject.row] : subject.items);
const queueOf = (subject: Subject) =>
  subject.type === "PAYOUT" ? queueOfPayout(subject.row) : queueOfBatch(subject.row);
const waitingSince = (store: MockStore, subject: Subject) =>
  subject.type === "PAYOUT"
    ? (subject.row.funds_reserved_at ?? subject.row.created_at)
    : subject.row.created_at;

/**
 * Each queue's size and its oldest item's wait, as the queue lists them (PAY-03), for the
 * payouts dashboard (PAY-11).
 */
export function approvalQueues(store: MockStore) {
  const all = pending(store).sort(
    (a, b) => waitingSince(store, a).localeCompare(waitingSince(store, b)) || a.row.id - b.row.id
  );
  const queue = (name: "STAFF" | "MERCHANT") => {
    const items = all.filter((subject) => queueOf(subject) === name);
    return {
      count: items.length,
      oldest_waiting_since: items[0] ? waitingSince(store, items[0]) : null,
    };
  };
  return { STAFF: queue("STAFF"), MERCHANT: queue("MERCHANT") };
}

function screeningOf(store: MockStore, subject: Subject) {
  const ids = new Set(payoutsOf(subject).map((row) => row.id));
  return store.payout_screening.filter((row) => ids.has(row.payout_id));
}
const screeningOpen = (store: MockStore, subject: Subject) =>
  screeningOf(store, subject).some(
    (row) => OPEN_SCREENING.has(row.result) && row.review_outcome === null
  );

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

function alreadyDecided(store: MockStore, subject: Subject, userId: number) {
  return store.payout_approval.some(
    (row) =>
      row.approver_principal_id === userId &&
      (subject.type === "PAYOUT"
        ? row.payout_id === subject.row.id
        : row.payout_batch_id === subject.row.id)
  );
}

/** Why this caller can't decide, or null when they can (the BFF refuses the same cases). */
function blocker(store: MockStore, subject: Subject, userId: number, canApprove: boolean) {
  if (queueOf(subject) === "MERCHANT") return "The merchant's own checkers decide this";
  if (!canApprove) return "Only a payout approver decides";
  if (makerIdOf(subject) === userId)
    return subject.type === "PAYOUT" ? "You made this payout" : "You made this batch";
  if (alreadyDecided(store, subject, userId)) return "You already decided this";
  return null;
}

/** The merchant's debits today (EAT) on live payouts, plus this item's wherever it was made. */
function merchantToday(store: MockStore, subject: Subject) {
  const merchantId = subject.row.organisation_id;
  const currency = subject.row.currency;
  const own = new Set(payoutsOf(subject).map((row) => row.id));
  const { from, to } = eatDayToUtcRange(eatToday(), eatToday());
  const debit = (row: PayoutRow) => BigInt(row.amount) + BigInt(row.fee_amount);
  const today = store.payout
    .filter(
      (row) =>
        row.organisation_id === merchantId &&
        row.currency === currency &&
        !own.has(row.id) &&
        !NOT_DEBITED.has(row.status) &&
        row.created_at >= from &&
        row.created_at < to
    )
    .reduce((sum, row) => sum + debit(row), BigInt(0));
  const item = payoutsOf(subject).reduce((sum, row) => sum + debit(row), BigInt(0));
  const limit = store.payout_merchant.find((row) => row.merchant_id === merchantId)?.daily_limit;
  return { debited: String(today + item), daily_limit: limit ?? "0", currency };
}

function itemOf(store: MockStore, subject: Subject, userId: number, canApprove: boolean) {
  const payouts = payoutsOf(subject);
  const sum = (pick: (row: PayoutRow) => string) =>
    String(payouts.reduce((total, row) => total + BigInt(pick(row)), BigInt(0)));
  const amount = sum((row) => row.amount);
  const fee = sum((row) => row.fee_amount);
  const merchantId = subject.row.organisation_id;
  const currency = subject.row.currency;
  const reason = blocker(store, subject, userId, canApprove);
  const screening = screeningOf(store, subject).filter(
    (row) => subject.type === "PAYOUT" || OPEN_SCREENING.has(row.result)
  );
  let beneficiary = null;
  if (subject.type === "PAYOUT") {
    const row = subject.row;
    const saved = store.beneficiary.find((candidate) => candidate.id === row.beneficiary_id);
    beneficiary = {
      recipient_name: row.recipient_name,
      destination_masked: row.destination_masked,
      destination_institution:
        (row.bank_id !== null
          ? store.bank.find((bank) => bank.id === row.bank_id)?.name
          : store.payout_provider.find((provider) => provider.id === row.destination_provider_id)
              ?.name) ?? null,
      verification_status: saved?.verification_status ?? null,
    };
  }
  return {
    subject_type: subject.type,
    public_id: subject.row.public_id,
    reference:
      subject.type === "PAYOUT" ? subject.row.client_reference : subject.row.client_batch_reference,
    queue: queueOf(subject),
    merchant_id: merchantId,
    merchant_name: store.organisation.find((org) => org.id === merchantId)?.trading_name ?? "—",
    origin_system: subject.type === "PAYOUT" ? subject.row.origin_system : "BATCH",
    maker:
      subject.type === "PAYOUT"
        ? principal(
            store,
            subject.row.requested_by_principal_type,
            subject.row.requested_by_principal_id
          )
        : principal(
            store,
            subject.row.created_by_principal_type,
            subject.row.created_by_principal_id
          ),
    amount,
    fee_amount: fee,
    total_debit: String(BigInt(amount) + BigInt(fee)),
    currency,
    item_count: payouts.length,
    beneficiary,
    screening: screening.map((row) => ({
      screening_type: row.screening_type,
      result: row.result,
      review_outcome: row.review_outcome,
    })),
    merchant_today: merchantToday(store, subject),
    waiting_since: waitingSince(store, subject),
    updated_at: subject.row.updated_at,
    screening_open: screeningOpen(store, subject),
    can_decide: reason === null,
    cannot_decide_reason: reason,
  };
}

export function handlePayoutApprovals(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "approvals") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);
  const canApprove = hasPermission(grants, P.payoutApprove);

  if (request.method === "GET" && parts.length === 2) {
    const paging = pageParams(query);
    const allowed = new Set(["page", "pageSize", "queue", "merchant_id", "subject_type"]);
    const queueName = query.get("queue") ?? "STAFF";
    const subjectType = query.get("subject_type");
    if (
      !paging ||
      [...query.keys()].some((key) => !allowed.has(key)) ||
      !["STAFF", "MERCHANT"].includes(queueName) ||
      (subjectType !== null && !["PAYOUT", "BATCH"].includes(subjectType))
    )
      return envelope(422);
    const all = pending(store);
    const merchant = query.get("merchant_id");
    const rows = all
      .filter(
        (subject) =>
          queueOf(subject) === queueName &&
          (!subjectType || subject.type === subjectType) &&
          (!merchant || String(subject.row.organisation_id) === merchant)
      )
      .sort(
        (a, b) =>
          waitingSince(store, a).localeCompare(waitingSince(store, b)) || a.row.id - b.row.id
      );
    const items = rows.map((subject) => itemOf(store, subject, userId, canApprove));
    return envelope(200, {
      ...pageOf(items, paging.page, paging.pageSize),
      totals: {
        STAFF: all.filter((subject) => queueOf(subject) === "STAFF").length,
        MERCHANT: all.filter((subject) => queueOf(subject) === "MERCHANT").length,
      },
      money: {
        waiting: sumMoney(items, (item) => ({ currency: item.currency, amount: item.total_debit })),
      },
    });
  }

  if (request.method === "POST" && parts.length === 4) {
    if (!canApprove) return envelope(403);
    const [, , type, publicId] = parts;
    const body = (request.body ?? {}) as {
      decision?: unknown;
      comment?: unknown;
      updated_at?: unknown;
    };
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      const subject: Subject | undefined =
        type === "payout"
          ? (() => {
              const row = store.payout.find((candidate) => candidate.public_id === publicId);
              return row && { type: "PAYOUT" as const, row };
            })()
          : type === "batch"
            ? (() => {
                const row = store.payout_batch.find(
                  (candidate) => candidate.public_id === publicId
                );
                return (
                  row && {
                    type: "BATCH" as const,
                    row,
                    items: store.payout.filter((payout) => payout.payout_batch_id === row.id),
                  }
                );
              })()
            : undefined;
      if (!subject || (subject.type === "PAYOUT" && subject.row.payout_batch_id !== null))
        return envelope(404);
      if (body.decision !== "APPROVED" && body.decision !== "REJECTED")
        return invalid([{ field: "decision", message: "Approve or reject" }]);
      const comment = typeof body.comment === "string" ? body.comment.trim() : "";
      if (body.decision === "REJECTED" && (comment.length < 3 || comment.length > 255))
        return invalid(
          [{ field: "comment", message: "Say why it is rejected (3 to 255 characters)" }],
          "COMMENT_REQUIRED",
          "A rejection needs a comment"
        );
      if (queueOf(subject) === "MERCHANT")
        return refused(403, "MERCHANT_APPROVAL", "The merchant's own checkers decide this");
      const maker = makerIdOf(subject);
      if (maker === userId)
        return refused(403, "FOUR_EYES", "Someone other than its maker must decide it");
      if (alreadyDecided(store, subject, userId))
        return refused(409, "ALREADY_DECIDED", "You have already decided this");
      if (subject.row.status !== "PENDING_APPROVAL")
        return refused(409, "NOT_PENDING", "This is no longer awaiting approval");
      if (!isCurrentVersion(body.updated_at, subject.row.updated_at))
        return refused(409, "STALE_VERSION", "Changed by someone else");
      if (body.decision === "APPROVED" && screeningOpen(store, subject))
        return refused(409, "SCREENING_OPEN", "Screening must be closed before approval");

      const at = nowIso();
      const approved = body.decision === "APPROVED";
      store.payout_approval.push({
        id: Math.max(0, ...store.payout_approval.map((row) => row.id)) + 1,
        payout_id: subject.type === "PAYOUT" ? subject.row.id : null,
        payout_batch_id: subject.type === "BATCH" ? subject.row.id : null,
        maker_principal_id: maker,
        approver_principal_id: userId,
        approver_principal_type: "PLATFORM_STAFF",
        decision: body.decision,
        comment: comment || null,
        decided_at: at,
      });
      for (const payout of payoutsOf(subject)) {
        payout.status = approved ? "APPROVED" : "CANCELLED";
        payout.updated_at = at;
        if (!approved) {
          payout.completed_at = at;
          const hold = store.ledger_hold.find(
            (row) => row.hold_reference === `payout:${payout.id}`
          );
          if (hold && hold.status === "ACTIVE") {
            hold.status = "RELEASED";
            hold.closed_at = at;
          }
        }
      }
      if (subject.type === "BATCH") {
        subject.row.status = approved ? "APPROVED" : "REJECTED";
        if (!approved) subject.row.rejected_by = "APPROVER";
        subject.row.updated_at = at;
      }
      writeAudit(store, {
        user_account_id: userId,
        action: `${subject.type}_${approved ? "APPROVED" : "REJECTED"}`,
        entity_type: subject.type === "PAYOUT" ? "payout" : "payout_batch",
        entity_id: subject.row.id,
        organisation_id: subject.row.organisation_id,
        old_values: { status: "PENDING_APPROVAL" },
        new_values: {
          status: subject.row.status,
          ...(comment ? { comment } : {}),
        },
      });
      return envelope(
        200,
        itemOf(store, subject, userId, canApprove),
        approved ? "Approved" : "Rejected"
      );
    });
  }
  return envelope(404);
}
