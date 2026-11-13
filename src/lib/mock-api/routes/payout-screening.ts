import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  nowIso,
  pageOf,
  pageParams,
  refused,
  writeAudit,
  sumMoney,
} from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutRow, PayoutScreeningRow } from "@/types/db";

// `/payouts/screening` (contract → Screening review, PAY-05). Open HIT and REVIEW results stop a
// payout; a false positive lets it carry on, a confirmed hit cancels it and releases its hold. The
// payout's maker never closes its results, and every closure needs a note (decided 2026-11-12).

export const FLAGGED = new Set(["HIT", "REVIEW"]);
const ENDED = new Set(["SUCCESS", "FAILED", "CANCELLED", "RETURNED"]);

/** A HIT or REVIEW result not yet closed (PAY-05's OPEN state). */
export const isOpen = (row: PayoutScreeningRow) =>
  FLAGGED.has(row.result) && row.review_outcome === null;
const madeBy = (payout: PayoutRow, userId: number) =>
  payout.requested_by_principal_type === "PLATFORM_STAFF" &&
  payout.requested_by_principal_id === userId;

function personName(store: MockStore, userId: number) {
  const user = store.user_account.find((candidate) => candidate.id === userId);
  const person = user && store.person.find((candidate) => candidate.id === user.person_id);
  return person ? `${person.first_name} ${person.last_name}` : `User ${userId}`;
}

function makerOf(store: MockStore, payout: PayoutRow) {
  const type = payout.requested_by_principal_type;
  const id = payout.requested_by_principal_id;
  if (!type || id === null) return null;
  const name =
    type === "ORGANISATION_APP"
      ? (store.api_client.find((client) => client.id === id)?.name ?? `API client ${id}`)
      : personName(store, id);
  return { type, name };
}

function blocker(row: PayoutScreeningRow, payout: PayoutRow, userId: number, canReview: boolean) {
  if (!isOpen(row)) return "Already closed";
  if (ENDED.has(payout.status)) return "The payout has ended";
  if (!canReview) return "Only a payout approver closes screening results";
  if (madeBy(payout, userId)) return "You made this payout";
  return null;
}

function itemOf(store: MockStore, row: PayoutScreeningRow, userId: number, canReview: boolean) {
  const payout = store.payout.find((candidate) => candidate.id === row.payout_id)!;
  const reason = blocker(row, payout, userId, canReview);
  return {
    id: row.id,
    screening_type: row.screening_type,
    vendor: row.vendor,
    vendor_reference: row.vendor_reference,
    result: row.result,
    checked_at: row.checked_at,
    review_outcome: row.review_outcome,
    reviewed_by:
      row.reviewed_by_principal_id === null
        ? null
        : personName(store, row.reviewed_by_principal_id),
    payout: {
      public_id: payout.public_id,
      client_reference: payout.client_reference,
      merchant_id: payout.organisation_id,
      merchant_name:
        store.organisation.find((org) => org.id === payout.organisation_id)?.trading_name ?? "—",
      recipient_name: payout.recipient_name,
      destination_masked: payout.destination_masked,
      amount: payout.amount,
      currency: payout.currency,
      status: payout.status,
      maker: makerOf(store, payout),
    },
    other_open: store.payout_screening.filter(
      (other) => other.payout_id === row.payout_id && other.id !== row.id && isOpen(other)
    ).length,
    can_review: reason === null,
    cannot_review_reason: reason,
  };
}

export function handlePayoutScreening(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "screening") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);
  const canReview = hasPermission(grants, P.screeningReview);

  if (request.method === "GET" && parts.length === 2) {
    const paging = pageParams(query);
    const allowed = new Set(["page", "pageSize", "state", "screening_type", "result"]);
    const state = query.get("state") ?? "OPEN";
    if (
      !paging ||
      [...query.keys()].some((key) => !allowed.has(key)) ||
      !["OPEN", "CLOSED"].includes(state)
    )
      return envelope(422);
    const flagged = store.payout_screening.filter((row) => FLAGGED.has(row.result));
    const type = query.get("screening_type");
    const result = query.get("result");
    const rows = flagged
      .filter(
        (row) =>
          isOpen(row) === (state === "OPEN") &&
          (!type || row.screening_type === type) &&
          (!result || row.result === result)
      )
      .sort((a, b) =>
        state === "OPEN"
          ? a.checked_at.localeCompare(b.checked_at) || a.id - b.id
          : b.checked_at.localeCompare(a.checked_at) || b.id - a.id
      );
    return envelope(200, {
      ...pageOf(
        rows.map((row) => itemOf(store, row, userId, canReview)),
        paging.page,
        paging.pageSize
      ),
      totals: {
        OPEN: flagged.filter(isOpen).length,
        CLOSED: flagged.filter((row) => !isOpen(row)).length,
      },
      // Each payout once, however many of its results match.
      money: {
        held: sumMoney(
          [...new Set(rows.map((row) => row.payout_id))].map((id) =>
            store.payout.find((payout) => payout.id === id)!
          ),
          (payout) => payout
        ),
      },
    });
  }

  if (request.method === "POST" && parts.length === 4 && parts[3] === "review") {
    if (!canReview) return envelope(403);
    const row = store.payout_screening.find((candidate) => String(candidate.id) === parts[2]);
    if (!row || !FLAGGED.has(row.result)) return envelope(404);
    const body = (request.body ?? {}) as { outcome?: unknown; note?: unknown };
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      if (body.outcome !== "FALSE_POSITIVE" && body.outcome !== "CONFIRMED_HIT")
        return invalid([{ field: "outcome", message: "False positive or confirmed hit" }]);
      const note = typeof body.note === "string" ? body.note.trim() : "";
      if (note.length < 3 || note.length > 255)
        return invalid(
          [{ field: "note", message: "Say why (3 to 255 characters)" }],
          "NOTE_REQUIRED",
          "Closing a screening result needs a note"
        );
      const payout = store.payout.find((candidate) => candidate.id === row.payout_id)!;
      if (madeBy(payout, userId))
        return refused(403, "FOUR_EYES", "Someone other than the payout's maker must close it");
      if (!isOpen(row)) return refused(409, "ALREADY_REVIEWED", "This result is already closed");
      if (ENDED.has(payout.status))
        return refused(409, "PAYOUT_ENDED", "The payout has already ended");

      const at = nowIso();
      row.review_outcome = body.outcome;
      row.reviewed_by_principal_id = userId;
      const confirmed = body.outcome === "CONFIRMED_HIT";
      const before = payout.status;
      if (confirmed) {
        payout.status = "CANCELLED";
        payout.completed_at = at;
        const hold = store.ledger_hold.find(
          (candidate) => candidate.hold_reference === `payout:${payout.id}`
        );
        if (hold && hold.status === "ACTIVE") {
          hold.status = "RELEASED";
          hold.closed_at = at;
        }
      }
      payout.updated_at = at;
      writeAudit(store, {
        user_account_id: userId,
        action: confirmed ? "SCREENING_HIT_CONFIRMED" : "SCREENING_CLEARED",
        entity_type: "payout_screening",
        entity_id: row.id,
        organisation_id: payout.organisation_id,
        old_values: { review_outcome: null, payout_status: before },
        new_values: { review_outcome: body.outcome, payout_status: payout.status, note },
      });
      return envelope(
        200,
        itemOf(store, row, userId, canReview),
        confirmed ? "Confirmed: the payout is cancelled" : "Cleared as a false positive"
      );
    });
  }
  return envelope(404);
}
