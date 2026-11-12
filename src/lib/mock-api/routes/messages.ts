import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, pageOf, pageParams, sortedBy } from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, ProviderC2bMessageRow } from "@/types/db";

// `/collections/messages` (contract → Paybill messages, COL-03): read-only, never edited.

const LIST_KEYS = new Set([
  "sort",
  "page",
  "pageSize",
  "collection_account_id",
  "stage",
  "decision",
  "reason_code",
  "from",
  "to",
  "search",
]);
const newest = (a: ProviderC2bMessageRow, b: ProviderC2bMessageRow) =>
  b.created_at.localeCompare(a.created_at) || b.id - a.id;
const SORTS = {
  created_at: (row: ProviderC2bMessageRow) => row.created_at,
  // Raw amounts may carry cents (contract), so they sort as numbers.
  raw_amount: (row: ProviderC2bMessageRow) => Number(row.raw_amount),
};

export function handleMessages(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "collections" || parts[1] !== "messages") return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);
  if (request.method !== "GET") return envelope(422, null, "Paybill messages are read-only");

  if (parts.length === 3) {
    const row = store.provider_c2b_message.find((message) => message.id === Number(parts[2]));
    return row ? envelope(200, detail(store, row)) : envelope(404);
  }
  const paging = pageParams(query);
  if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
  const from = query.get("from");
  const to = query.get("to");
  if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to))))
    return envelope(422);
  const equals = (key: string, value: unknown) =>
    query.get(key) === null || String(value) === query.get(key);
  const search = query.get("search")?.trim().toLowerCase();
  const rows = store.provider_c2b_message.filter(
    (row) =>
      equals("collection_account_id", row.collection_account_id) &&
      equals("stage", row.stage) &&
      equals("decision", row.decision) &&
      equals("reason_code", row.reason_code) &&
      (!from || Date.parse(row.created_at) >= Date.parse(from)) &&
      (!to || Date.parse(row.created_at) < Date.parse(to)) &&
      (!search ||
        row.provider_transaction_id.toLowerCase().includes(search) ||
        (row.bill_ref_raw ?? "").toLowerCase().includes(search))
  );
  const sorted = sortedBy(rows, query, SORTS, newest);
  if (!sorted) return envelope(422, null, "The list can't be sorted by that");
  return envelope(200, {
    ...pageOf(
      sorted.map((row) => messageRow(store, row)),
      paging.page,
      paging.pageSize
    ),
    totals: store.provider_c2b_message.reduce<Record<string, number>>((counts, row) => {
      counts[row.decision] = (counts[row.decision] ?? 0) + 1;
      return counts;
    }, {}),
  });
}

function messageRow(store: MockStore, row: ProviderC2bMessageRow) {
  const paybill = store.collection_account.find(
    (account) => account.id === row.collection_account_id
  );
  const service = store.merchant_service.find(
    (candidate) => candidate.id === row.matched_service_id
  );
  const reference = store.payment_reference.find(
    (candidate) => candidate.id === row.matched_reference_id
  );
  return {
    id: row.id,
    paybill: {
      id: row.collection_account_id,
      shortcode: paybill?.shortcode ?? "—",
      name: paybill?.name ?? "—",
    },
    stage: row.stage,
    provider_transaction_id: row.provider_transaction_id,
    raw_amount: row.raw_amount,
    currency: row.currency,
    bill_ref_raw: row.bill_ref_raw,
    payer_msisdn: row.payer_msisdn,
    payer_msisdn_masked: row.payer_msisdn_masked,
    provider_time: row.provider_time,
    match_method: row.match_method,
    matched_service: service
      ? {
          merchant_id: service.organisation_id,
          merchant_name:
            store.organisation.find((org) => org.id === service.organisation_id)?.trading_name ??
            "—",
          service_code: service.service_code,
        }
      : null,
    matched_reference_code: reference?.reference_code ?? null,
    decision: row.decision,
    reason_code: row.reason_code,
    created_at: row.created_at,
  };
}

function detail(store: MockStore, row: ProviderC2bMessageRow) {
  const payment = store.received_payment.find(
    (candidate) =>
      candidate.collection_account_id === row.collection_account_id &&
      candidate.provider_transaction_id === row.provider_transaction_id
  );
  const suspense = store.suspense_case.find(
    (candidate) =>
      candidate.provider_c2b_message_id === row.id ||
      (payment !== undefined && candidate.received_payment_id === payment.id)
  );
  return {
    ...messageRow(store, row),
    raw_payload: row.raw_payload,
    received_payment: payment ? { public_id: payment.public_id, status: payment.status } : null,
    suspense_case: suspense ? { id: suspense.id, status: suspense.status } : null,
  };
}
