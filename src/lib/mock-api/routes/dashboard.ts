import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope } from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore } from "@/types/db";

// `GET /collections/dashboard` (contract → Collections dashboard, COL-08). The BFF counts, sums,
// ranks and rates; each count equals what its list shows with the same filters.

const PUSH_OUTCOMES = ["SUCCESS", "FAILED", "TIMED_OUT", "CANCELLED_BY_USER"] as const;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const EAT = 3 * HOUR;
const RESOLVABLE = new Set(["OPEN", "IN_REVIEW"]);
const TOP_MERCHANTS = 5;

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
  return { unit, step, starts, indexOf: (at: number) => Math.floor((at - first) / step) };
}

/**
 * The previous period of equal length that ends where this one starts, and where its figures stop
 * (contract → running periods, approved 2026-11-15): while this period runs, at the same elapsed
 * time, so this morning is compared with yesterday morning; otherwise at its end. Its buckets
 * still cover the whole previous period.
 */
export function previousCut(from: number, to: number, now: number = Date.now()) {
  const start = from - (to - from);
  return { start, end: now > from && now < to ? start + (now - from) : from };
}

/** Money per key and currency for a list of payments, as contract rows. */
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

/** SUCCESS against everything that ended, in basis points; null when nothing ended. */
export const rateBps = (success: number, ended: number) =>
  ended ? Math.round((success * 10000) / ended) : null;

/** Nearest rank: the smallest value with at least `percent` of the sorted values at or below it. */
export const nearestRank = (sorted: number[], percent: number) =>
  sorted.length ? sorted[Math.ceil((percent / 100) * sorted.length) - 1] : null;

/** The largest amounts per currency, at most `limit` of each, largest first. */
export function topByAmount<T extends { currency: string; amount: string }>(
  rows: T[],
  limit: number
) {
  const byAmount = (a: T, b: T) => {
    const diff = BigInt(b.amount) - BigInt(a.amount);
    return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
  };
  return [...new Set(rows.map((row) => row.currency))].flatMap((currency) =>
    rows
      .filter((row) => row.currency === currency)
      .sort(byAmount)
      .slice(0, limit)
  );
}

/** Push attempts on requests created in [from, to): how many succeeded and how many ended. */
function pushOutcomes(store: MockStore, from: number, to: number) {
  const requests = new Set(
    store.payment_request
      .filter((row) => Date.parse(row.created_at) >= from && Date.parse(row.created_at) < to)
      .map((row) => row.id)
  );
  const pushes = store.push_attempt.filter(
    (row) =>
      requests.has(row.payment_request_id) &&
      (PUSH_OUTCOMES as readonly string[]).includes(row.status)
  );
  return { success: pushes.filter((row) => row.status === "SUCCESS").length, ended: pushes.length };
}

/**
 * The period's business figures (contract → Analytics fields): money collected, automatic
 * matching, push rate, time to pay and the money per bucket. One function serves this period and
 * the previous one, so a comparison never mixes two definitions.
 */
function periodFigures(store: MockStore, from: number, to: number) {
  const inPeriod = (at: string) => Date.parse(at) >= from && Date.parse(at) < to;
  const payments = store.received_payment.filter((row) => inPeriod(row.received_at));
  const suspended = new Set(store.suspense_case.map((row) => row.received_payment_id));
  const matched = payments.filter((row) => !suspended.has(row.id)).length;
  const pushes = pushOutcomes(store, from, to);
  const seconds = payments
    .flatMap((row) => {
      const push = store.push_attempt.find((attempt) => attempt.id === row.push_attempt_id);
      return push?.sent_at
        ? [Math.round((Date.parse(row.received_at) - Date.parse(push.sent_at)) / 1000)]
        : [];
    })
    .sort((a, b) => a - b);
  const { unit, step, starts, indexOf } = bucketsFor(from, to);
  const perBucket = starts.map(() => [] as { key: string; currency: string; amount: string }[]);
  for (const row of payments)
    perBucket[indexOf(Date.parse(row.received_at))].push({
      key: "all",
      currency: row.currency,
      amount: row.amount,
    });
  return {
    collected: moneyRows(
      payments.map((row) => ({ key: row.currency, currency: row.currency, amount: row.amount }))
    ).map(({ currency, count, amount }) => ({
      currency,
      count,
      amount,
      fee_amount: String(
        payments
          .filter((row) => row.currency === currency)
          .reduce((total, row) => total + BigInt(row.fee_amount), BigInt(0))
      ),
    })),
    auto_matched: {
      matched,
      received: payments.length,
      rate_bps: rateBps(matched, payments.length),
    },
    push_rate: { ...pushes, rate_bps: rateBps(pushes.success, pushes.ended) },
    time_to_pay_seconds: {
      count: seconds.length,
      p50: nearestRank(seconds, 50),
      p95: nearestRank(seconds, 95),
    },
    series: {
      unit,
      buckets: starts.map((start, index) => {
        const inBucket = pushOutcomes(store, Math.max(start, from), Math.min(start + step, to));
        return {
          start: new Date(start).toISOString(),
          received: moneyRows(perBucket[index]).map(({ currency, count, amount }) => ({
            currency,
            count,
            amount,
          })),
          push_rate_bps: rateBps(inBucket.success, inBucket.ended),
        };
      }),
    },
  };
}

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

  const payments = store.received_payment.filter((row) => inPeriod(row.received_at));
  const received = moneyRows(
    payments.map((row) => ({
      key: String(row.collection_account_id),
      currency: row.currency,
      amount: row.amount,
    }))
  );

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

  const merchantName = (id: number) =>
    store.organisation.find((org) => org.id === id)?.trading_name ?? "—";
  const topMerchants = topByAmount(
    moneyRows(
      payments
        .filter((row) => row.organisation_id !== null)
        .map((row) => ({
          key: String(row.organisation_id),
          currency: row.currency,
          amount: row.amount,
        }))
    ),
    TOP_MERCHANTS
  ).map(({ key, currency, count, amount }) => ({
    merchant_id: Number(key),
    merchant_name: merchantName(Number(key)),
    currency,
    count,
    amount,
  }));

  const figures = periodFigures(store, from, to);
  const cut = previousCut(from, to);
  const previous = periodFigures(store, cut.start, cut.end);
  const previousSeries = periodFigures(store, cut.start, from).series;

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
        success_rate_bps: rateBps(counts.SUCCESS, tried),
      };
    }),
    received: received.map(({ key, currency, count, amount }) => ({
      paybill: { id: Number(key), shortcode: paybillOf(Number(key)).shortcode },
      provider_name: paybillOf(Number(key)).provider,
      currency,
      count,
      amount,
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
        merchant_name: merchantName(id),
        failed: failing.filter((row) => row.organisation_id === id && row.status === "FAILED")
          .length,
        dead: failing.filter((row) => row.organisation_id === id && row.status === "DEAD").length,
      })),
    },
    outbox,
    ...figures,
    top_merchants: topMerchants,
    previous: {
      from: new Date(cut.start).toISOString(),
      to: new Date(cut.end).toISOString(),
      collected: previous.collected,
      auto_matched: previous.auto_matched,
      push_rate: previous.push_rate,
      time_to_pay_seconds: previous.time_to_pay_seconds,
      series: {
        buckets: previousSeries.buckets.map(({ start, received: money }) => ({
          start,
          received: money,
        })),
      },
    },
  });
}
