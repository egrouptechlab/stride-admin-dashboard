import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, pageOf, sortedBy, sumMoney } from "../core";
import { countBy, listFilter, merchantOf, paybillOf, providerOf } from "./collections";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PushAttemptRow } from "@/types/db";

// `GET /collections/pushes` (contract → STK pushes): every push attempt, read-only, newest sent
// first. The payer's full number is shown as on payment requests (decided 2026-11-13).

const KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "status",
  "merchant_id",
  "collection_account_id",
  "result_code",
  "from",
  "to",
  "search",
]);
const ENDED = new Set(["SUCCESS", "FAILED", "TIMED_OUT", "CANCELLED_BY_USER"]);

const sentAt = (row: PushAttemptRow) => row.sent_at ?? "";
const SORTS: Record<string, (row: PushAttemptRow) => string | bigint> = {
  sent_at: sentAt,
  amount: (row) => BigInt(row.amount),
};
const newestSent = (a: PushAttemptRow, b: PushAttemptRow) =>
  sentAt(b).localeCompare(sentAt(a)) || b.id - a.id;

/** When the attempt ended: its last event into an ending status; null while it is live. */
function endedAt(store: MockStore, row: PushAttemptRow) {
  if (!ENDED.has(row.status)) return null;
  return (
    store.push_attempt_event
      .filter((event) => event.push_attempt_id === row.id && ENDED.has(event.to_status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.created_at ?? null
  );
}

function pushRow(store: MockStore, row: PushAttemptRow) {
  const request = store.payment_request.find((item) => item.id === row.payment_request_id)!;
  const { merchant_id, merchant_name } = merchantOf(
    store,
    request.organisation_id,
    request.merchant_service_id
  );
  const ended = endedAt(store, row);
  return {
    id: row.id,
    attempt_no: row.attempt_no,
    request: {
      public_id: request.public_id,
      merchant_transaction_id: request.merchant_transaction_id,
      status: request.status,
    },
    merchant_id,
    merchant_name,
    paybill: paybillOf(store, request.collection_account_id),
    provider: providerOf(store, request.collection_account_id),
    // Full number as on payment requests (decided 2026-11-13); the masked one beside it.
    payer_msisdn: request.payer_msisdn,
    payer_msisdn_masked: request.payer_msisdn_masked,
    amount: row.amount,
    currency: request.currency,
    status: row.status,
    status_description: row.status_description,
    provider_result_code: row.provider_result_code,
    provider_request_id: row.provider_request_id,
    sent_at: row.sent_at,
    ended_at: ended,
    duration_seconds:
      ended && row.sent_at
        ? Math.round((Date.parse(ended) - Date.parse(row.sent_at)) / 1000)
        : null,
  };
}

export function handlePushes(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "collections" || parts[1] !== "pushes") return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);
  if (request.method !== "GET" || parts.length !== 2) return envelope(422);
  const filter = listFilter(query, KEYS);
  if (!filter) return envelope(422);
  const search = query.get("search")?.trim().toLowerCase();
  const views = store.push_attempt.map((row) => ({ row, view: pushRow(store, row) }));
  const rows = views
    .filter(
      ({ row, view }) =>
        filter.equals("status", row.status) &&
        filter.equals("merchant_id", view.merchant_id ?? "") &&
        filter.equals("collection_account_id", view.paybill.id) &&
        filter.equals("result_code", row.provider_result_code ?? "") &&
        (row.sent_at === null
          ? !query.get("from") && !query.get("to")
          : filter.within(row.sent_at)) &&
        (!search ||
          view.request.merchant_transaction_id.toLowerCase().includes(search) ||
          (row.provider_request_id ?? "").toLowerCase().includes(search))
    )
    .map(({ row }) => row)
    .sort(newestSent);
  const sorted = sortedBy(rows, query, SORTS, newestSent);
  if (!sorted) return envelope(422, null, "The list can't be sorted by that");
  const rowsOut = sorted.map((row) => pushRow(store, row));
  return envelope(200, {
    ...pageOf(rowsOut, filter.page, filter.pageSize),
    totals: countBy(store.push_attempt, (row) => row.status),
    money: {
      pushed: sumMoney(rowsOut, (row) => row),
      paid: sumMoney(
        rowsOut.filter((row) => row.status === "SUCCESS"),
        (row) => row
      ),
    },
  });
}
