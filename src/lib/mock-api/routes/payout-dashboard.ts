import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope } from "../core";
import { bucketsFor, moneyRows, nearestRank, previousCut, rateBps, topByAmount } from "./dashboard";
import { approvalQueues } from "./payout-approvals";
import { attentionRows } from "./payout-attention";
import { accountView } from "./payout-float";
import { isOpen } from "./payout-screening";
import { lastAttempt } from "./payouts";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutRow } from "@/types/db";

// `GET /payouts/dashboard` (contract → Payouts dashboard, PAY-11). The BFF counts, sums and ranks;
// each count equals what its list shows with the same filters, using the lists' own rules.

const FAILURE_CODES_SHOWN = 5;
const TOP_MERCHANTS = 5;

const countBy = <T>(rows: T[], key: (row: T) => string) => {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return counts;
};

/** Paid money per key and currency, as contract rows (`amount` exact, as a string). */
const paidBy = (rows: PayoutRow[], key: (row: PayoutRow) => string) =>
  moneyRows(rows.map((row) => ({ key: key(row), currency: row.currency, amount: row.amount })));

/** Paid money per currency, with the fees charged on it, as contract rows. */
function paidOut(succeeded: PayoutRow[]) {
  return paidBy(succeeded, (row) => row.currency).map(({ currency, count, amount }) => ({
    currency,
    count,
    amount,
    fee_amount: String(
      succeeded
        .filter((row) => row.currency === currency)
        .reduce((total, row) => total + BigInt(row.fee_amount), BigInt(0))
    ),
  }));
}

/** SUCCESS against SUCCESS + FAILED + RETURNED; CANCELLED never reached a provider. */
function successRate(payouts: PayoutRow[]) {
  const count = (status: string) => payouts.filter((row) => row.status === status).length;
  const success = count("SUCCESS");
  const ended = success + count("FAILED") + count("RETURNED");
  return { success, ended, rate_bps: rateBps(success, ended) };
}

/**
 * The period's business figures (contract → Analytics fields): money paid out, success rate,
 * completion time and the money and rate per bucket. One function serves this period and the
 * previous one, so a comparison never mixes two definitions.
 */
function periodFigures(store: MockStore, from: number, to: number) {
  const payouts = store.payout.filter(
    (row) => Date.parse(row.created_at) >= from && Date.parse(row.created_at) < to
  );
  const succeeded = payouts.filter((row) => row.status === "SUCCESS");
  const seconds = succeeded
    .filter((row) => row.submitted_at && row.completed_at)
    .map((row) =>
      Math.round((Date.parse(row.completed_at!) - Date.parse(row.submitted_at!)) / 1000)
    )
    .sort((a, b) => a - b);
  const { unit, starts, indexOf } = bucketsFor(from, to);
  const buckets = starts.map(() => [] as PayoutRow[]);
  for (const row of payouts) buckets[indexOf(Date.parse(row.created_at))].push(row);
  return {
    paid_out: paidOut(succeeded),
    success_rate: successRate(payouts),
    completion_seconds: {
      count: seconds.length,
      p50: nearestRank(seconds, 50),
      p95: nearestRank(seconds, 95),
    },
    series: {
      unit,
      buckets: buckets.map((rows, index) => ({
        start: new Date(starts[index]).toISOString(),
        paid: paidBy(
          rows.filter((row) => row.status === "SUCCESS"),
          (row) => row.currency
        ).map(({ currency, count, amount }) => ({ currency, count, amount })),
        success_rate_bps: successRate(rows).rate_bps,
      })),
    },
  };
}

export function handlePayoutDashboard(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "dashboard") return undefined;
  if (!hasPermission(grants, P.payoutView)) return envelope(403);
  if (request.method !== "GET" || parts.length !== 2) return envelope(422);
  const from = Date.parse(query.get("from") ?? "");
  const to = Date.parse(query.get("to") ?? "");
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from)
    return envelope(422, null, "Send the period as ISO-8601 instants, from before to");
  const inPeriod = (at: string) => Date.parse(at) >= from && Date.parse(at) < to;

  // Period figures: payouts created in the period, by their status now (as PAY-01 filters).
  const payouts = store.payout.filter((row) => inPeriod(row.created_at));
  const succeeded = payouts.filter((row) => row.status === "SUCCESS");
  const byStatus = countBy(payouts, (row) => row.status);

  const attempted = payouts.flatMap((row) => {
    const attempt = lastAttempt(store, row.id);
    return attempt ? [{ row, attempt }] : [];
  });
  const byRail = Object.entries(countBy(attempted, ({ attempt }) => attempt.rail))
    .map(([rail, count]) => ({ rail, count }))
    .sort((a, b) => b.count - a.count || a.rail.localeCompare(b.rail));

  const providerSuccess = [...new Set(attempted.map(({ attempt }) => attempt.payment_provider_id))]
    .map((providerId) => {
      const provider = store.payout_provider.find((row) => row.id === providerId)!;
      const statuses = attempted
        .filter(({ attempt }) => attempt.payment_provider_id === providerId)
        .map(({ row }) => row.status);
      const count = (status: string) => statuses.filter((value) => value === status).length;
      const [success, failed, returned] = [count("SUCCESS"), count("FAILED"), count("RETURNED")];
      return {
        provider: { id: provider.id, code: provider.provider_code, name: provider.name },
        success,
        failed,
        returned,
        unknown: count("UNKNOWN"),
        success_rate_bps: rateBps(success, success + failed + returned),
      };
    })
    .sort((a, b) => a.provider.name.localeCompare(b.provider.name));

  const failureCodes = Object.entries(
    countBy(
      payouts.filter(
        (row) => row.failure_code && (row.status === "FAILED" || row.status === "RETURNED")
      ),
      (row) => row.failure_code!
    )
  )
    .map(([failure_code, count]) => ({ failure_code, count }))
    .sort((a, b) => b.count - a.count || a.failure_code.localeCompare(b.failure_code))
    .slice(0, FAILURE_CODES_SHOWN);

  const topMerchants = topByAmount(
    paidBy(succeeded, (row) => String(row.organisation_id)),
    TOP_MERCHANTS
  ).map(({ key, currency, count, amount }) => ({
    merchant_id: Number(key),
    merchant_name:
      store.organisation.find((org) => org.id === Number(key))?.trading_name ?? "Unknown merchant",
    currency,
    count,
    amount,
  }));

  const figures = periodFigures(store, from, to);
  const cut = previousCut(from, to);
  const previous = periodFigures(store, cut.start, cut.end);
  const previousSeries = periodFigures(store, cut.start, from).series;

  // The state now, whatever the period, counted by each queue's own rules.
  const attention: Record<string, number> = { UNKNOWN: 0, STUCK: 0, RETRYABLE: 0 };
  for (const row of attentionRows(store, Date.now())) attention[row.reason] += 1;

  const open = store.payout_screening
    .filter(isOpen)
    .sort((a, b) => a.checked_at.localeCompare(b.checked_at) || a.id - b.id);

  const accounts = store.payout_account.map((account) => accountView(store, account));

  const failing = store.payout_webhook.filter(
    (row) => row.status === "FAILED" || row.status === "DEAD"
  );
  const merchants = [...new Set(failing.map((row) => row.organisation_id))].sort((a, b) => a - b);
  const failingCount = (status: string, merchantId?: number) =>
    failing.filter(
      (row) =>
        row.status === status && (merchantId === undefined || row.organisation_id === merchantId)
    ).length;

  return envelope(200, {
    payouts: { total: payouts.length, by_status: byStatus, by_rail: byRail },
    provider_success: providerSuccess,
    approvals: approvalQueues(store),
    attention,
    screening: {
      open: open.length,
      hit: open.filter((row) => row.result === "HIT").length,
      review: open.filter((row) => row.result === "REVIEW").length,
      oldest_checked_at: open[0]?.checked_at ?? null,
    },
    float: {
      accounts: accounts.length,
      below_threshold: accounts.filter((account) => account.below_threshold === true).length,
      stale: accounts.filter((account) => account.stale).length,
    },
    webhooks: {
      failed: failingCount("FAILED"),
      dead: failingCount("DEAD"),
      by_merchant: merchants.map((merchantId) => ({
        merchant_id: merchantId,
        merchant_name:
          store.organisation.find((org) => org.id === merchantId)?.trading_name ??
          "Unknown merchant",
        failed: failingCount("FAILED", merchantId),
        dead: failingCount("DEAD", merchantId),
      })),
    },
    ...figures,
    failure_codes: failureCodes,
    top_merchants: topMerchants,
    previous: {
      from: new Date(cut.start).toISOString(),
      to: new Date(cut.end).toISOString(),
      paid_out: previous.paid_out,
      success_rate: previous.success_rate,
      completion_seconds: previous.completion_seconds,
      series: { buckets: previousSeries.buckets.map(({ start, paid }) => ({ start, paid })) },
    },
  });
}
