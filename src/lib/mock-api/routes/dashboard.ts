import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope } from "../core";
import { sourceOf } from "./collections";
import { type ApiEnvelope } from "@/types/api";

// `GET /collections/dashboard` (contract → Collections dashboard, COL-08). The BFF counts and sums;
// each figure equals what its list shows with the same filters.

const PUSH_OUTCOMES = ["SUCCESS", "FAILED", "TIMED_OUT", "CANCELLED_BY_USER"] as const;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const EAT = 3 * HOUR;
/** Requests that ended without being paid; the rest of a bucket's requests are still pending. */
const ENDED_UNPAID = new Set(["FAILED", "EXPIRED", "CANCELLED"]);

/**
 * The period's buckets (contract → Analytics fields): hours for one EAT day, days up to 92 days,
 * weeks from Monday (EAT) beyond. Every bucket is present, oldest first.
 */
export function bucketsFor(from: number, to: number) {
  const span = to - from;
  const unit = span <= DAY ? "hour" : span <= 92 * DAY ? "day" : "week";
  const step = unit === "hour" ? HOUR : unit === "day" ? DAY : 7 * DAY;
  let first = from;
  if (unit !== "hour") {
    const midnight = Math.floor((from + EAT) / DAY) * DAY - EAT;
    const sinceMonday = (new Date(midnight + EAT).getUTCDay() + 6) % 7;
    first = unit === "day" ? midnight : midnight - sinceMonday * DAY;
  }
  const starts: number[] = [];
  for (let start = first; start < to; start += step) starts.push(start);
  return { unit, starts, indexOf: (at: number) => Math.floor((at - first) / step) };
}

/** Money per currency for a list of payments, as contract rows. */
export function moneyRows<K extends string>(
  rows: { key: K; currency: string; amount: string }[]
): { key: K; currency: string; count: number; amount: string }[] {
  const totals = new Map<string, { key: K; currency: string; count: number; amount: bigint }>();
  for (const row of rows) {
    const id = `${row.key}:${row.currency}`;
    const item = totals.get(id) ?? {
      key: row.key,
      currency: row.currency,
      count: 0,
      amount: BigInt(0),
    };
    item.count += 1;
    item.amount += BigInt(row.amount);
    totals.set(id, item);
  }
  return [...totals.values()].map((item) => ({ ...item, amount: String(item.amount) }));
}
const RESOLVABLE = new Set(["OPEN", "IN_REVIEW"]);

export function handleDashboard(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "collections" || parts[1] !== "dashboard") return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);
  if (request.method !== "GET" || parts.length !== 2) return envelope(422);
  const from = Date.parse(query.get("from") ?? "");
  const to = Date.parse(query.get("to") ?? "");
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from)
    return envelope(422, null, "Send the period as ISO-8601 instants, from before to");
  const inPeriod = (at: string) => Date.parse(at) >= from && Date.parse(at) < to;
  const now = Date.now();

  const requests = store.payment_request.filter((row) => inPeriod(row.created_at));
  const byStatus: Record<string, number> = {};
  for (const row of requests) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;

  const pushes = new Map<number, Record<(typeof PUSH_OUTCOMES)[number], number>>();
  for (const request of requests)
    for (const attempt of store.push_attempt.filter(
      (row) => row.payment_request_id === request.id
    )) {
      if (!(PUSH_OUTCOMES as readonly string[]).includes(attempt.status)) continue;
      const counts = pushes.get(request.collection_account_id) ?? {
        SUCCESS: 0,
        FAILED: 0,
        TIMED_OUT: 0,
        CANCELLED_BY_USER: 0,
      };
      counts[attempt.status as (typeof PUSH_OUTCOMES)[number]] += 1;
      pushes.set(request.collection_account_id, counts);
    }
  const paybillOf = (id: number) => {
    const row = store.collection_account.find((account) => account.id === id);
    return { id, shortcode: row?.shortcode ?? "—", provider: row?.provider ?? "—" };
  };

  const received = new Map<
    string,
    { paybill: number; currency: string; count: number; amount: bigint }
  >();
  for (const payment of store.received_payment.filter((row) => inPeriod(row.received_at))) {
    const key = `${payment.collection_account_id}:${payment.currency}`;
    const item = received.get(key) ?? {
      paybill: payment.collection_account_id,
      currency: payment.currency,
      count: 0,
      amount: BigInt(0),
    };
    item.count += 1;
    item.amount += BigInt(payment.amount);
    received.set(key, item);
  }

  const periodPayments = store.received_payment.filter((row) => inPeriod(row.received_at));
  const { unit, starts, indexOf } = bucketsFor(from, to);
  const buckets = starts.map(() => ({
    requests: 0,
    paid: 0,
    failed: 0,
    payments: [] as { key: string; currency: string; amount: string }[],
  }));
  for (const row of requests) {
    const bucket = buckets[indexOf(Date.parse(row.created_at))];
    bucket.requests += 1;
    if (row.status === "SUCCESS") bucket.paid += 1;
    if (ENDED_UNPAID.has(row.status)) bucket.failed += 1;
  }
  for (const row of periodPayments)
    buckets[indexOf(Date.parse(row.received_at))].payments.push({
      key: "all",
      currency: row.currency,
      amount: row.amount,
    });

  const unposted = store.received_payment
    .filter((row) => row.ledger_entry_id === null)
    .sort((a, b) => a.received_at.localeCompare(b.received_at));
  const failing = store.merchant_webhook.filter(
    (row) => row.status === "FAILED" || row.status === "DEAD"
  );
  const merchants = [...new Set(failing.map((row) => row.organisation_id))];
  const outbox: Record<string, number> = {};
  for (const row of store.outbox_event.filter(
    (event) => event.status === "PENDING" || event.status === "FAILED"
  ))
    outbox[row.status] = (outbox[row.status] ?? 0) + 1;

  return envelope(200, {
    requests: { total: requests.length, by_status: byStatus },
    push_success: [...pushes.entries()].map(([paybillId, counts]) => {
      const paybill = paybillOf(paybillId);
      const tried = PUSH_OUTCOMES.reduce((sum, outcome) => sum + counts[outcome], 0);
      return {
        provider_name: paybill.provider,
        paybill: { id: paybill.id, shortcode: paybill.shortcode },
        success: counts.SUCCESS,
        failed: counts.FAILED,
        timed_out: counts.TIMED_OUT,
        cancelled_by_user: counts.CANCELLED_BY_USER,
        success_rate_bps: tried ? Math.round((counts.SUCCESS * 10000) / tried) : null,
      };
    }),
    received: [...received.values()].map((item) => ({
      paybill: { id: item.paybill, shortcode: paybillOf(item.paybill).shortcode },
      currency: item.currency,
      count: item.count,
      amount: String(item.amount),
    })),
    suspense: {
      open: store.suspense_case.filter((row) => row.status === "OPEN").length,
      in_review: store.suspense_case.filter((row) => row.status === "IN_REVIEW").length,
      past_sla: store.suspense_case.filter(
        (row) => RESOLVABLE.has(row.status) && Date.parse(row.sla_deadline_at) < now
      ).length,
    },
    unposted: {
      count: unposted.length,
      oldest: unposted.slice(0, 5).map((row) => ({
        public_id: row.public_id,
        provider_transaction_id: row.provider_transaction_id,
        amount: row.amount,
        currency: row.currency,
        received_at: row.received_at,
      })),
    },
    webhooks: {
      failed: failing.filter((row) => row.status === "FAILED").length,
      dead: failing.filter((row) => row.status === "DEAD").length,
      by_merchant: merchants.map((id) => ({
        merchant_id: id,
        merchant_name: store.organisation.find((org) => org.id === id)?.trading_name ?? "—",
        failed: failing.filter((row) => row.organisation_id === id && row.status === "FAILED")
          .length,
        dead: failing.filter((row) => row.organisation_id === id && row.status === "DEAD").length,
      })),
    },
    outbox,
    series: {
      unit,
      buckets: buckets.map((bucket, index) => ({
        start: new Date(starts[index]).toISOString(),
        requests: bucket.requests,
        paid: bucket.paid,
        failed: bucket.failed,
        received: moneyRows(bucket.payments).map(({ currency, count, amount }) => ({
          currency,
          count,
          amount,
        })),
      })),
    },
    received_by_source: moneyRows(
      periodPayments.map((row) => ({
        key: sourceOf(row),
        currency: row.currency,
        amount: row.amount,
      }))
    ).map(({ key, ...money }) => ({ source: key, ...money })),
    received_by_provider: moneyRows(
      periodPayments.map((row) => ({
        key: paybillOf(row.collection_account_id).provider,
        currency: row.currency,
        amount: row.amount,
      }))
    ).map(({ key, ...money }) => ({ provider_name: key, ...money })),
  });
}
