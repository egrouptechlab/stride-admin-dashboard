import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope } from "../core";
import { bucketsFor, moneyRows } from "./dashboard";
import { approvalQueues } from "./payout-approvals";
import { attentionRows } from "./payout-attention";
import { accountView } from "./payout-float";
import { isOpen } from "./payout-screening";
import { lastAttempt } from "./payouts";
import { type ApiEnvelope } from "@/types/api";
import type { PayoutRow } from "@/types/db";

// `GET /payouts/dashboard` (contract → Payouts dashboard, PAY-11). The BFF counts, sums and ranks;
// each count equals what its list shows with the same filters, using the lists' own rules.

/** Payouts that ended unpaid; a bucket's other payouts that haven't succeeded are in flight. */
const ENDED_UNPAID = new Set(["FAILED", "RETURNED", "CANCELLED"]);
const FAILURE_CODES_SHOWN = 5;

/** SUCCESS against SUCCESS + FAILED + RETURNED in basis points; null when none has ended. */
const rateBps = (success: number, ended: number) =>
  ended ? Math.round((success * 10000) / ended) : null;

/** Nearest rank: the smallest value with at least `percent` of the sorted values at or below it. */
const nearestRank = (sorted: number[], percent: number) =>
  sorted.length ? sorted[Math.ceil((percent / 100) * sorted.length) - 1] : null;

const countBy = <T>(rows: T[], key: (row: T) => string) => {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return counts;
};

/** Paid money per key and currency, as contract rows (`amount` exact, as a string). */
const paidBy = (rows: PayoutRow[], key: (row: PayoutRow) => string) =>
  moneyRows(rows.map((row) => ({ key: key(row), currency: row.currency, amount: row.amount })));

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

  const paidOut = moneyRows(
    succeeded.map((row) => ({ key: row.currency, currency: row.currency, amount: row.amount }))
  ).map(({ currency, count, amount }) => ({
    currency,
    count,
    amount,
    fee_amount: String(
      succeeded
        .filter((row) => row.currency === currency)
        .reduce((total, row) => total + BigInt(row.fee_amount), BigInt(0))
    ),
  }));

  const ended = (byStatus.SUCCESS ?? 0) + (byStatus.FAILED ?? 0) + (byStatus.RETURNED ?? 0);
  const seconds = succeeded
    .filter((row) => row.submitted_at && row.completed_at)
    .map((row) =>
      Math.round((Date.parse(row.completed_at!) - Date.parse(row.submitted_at!)) / 1000)
    )
    .sort((a, b) => a - b);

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

  const { unit, starts, indexOf } = bucketsFor(from, to);
  const buckets = starts.map(() => ({
    payouts: 0,
    succeeded: 0,
    failed: 0,
    paid: [] as PayoutRow[],
  }));
  for (const row of payouts) {
    const bucket = buckets[indexOf(Date.parse(row.created_at))];
    bucket.payouts += 1;
    if (row.status === "SUCCESS") {
      bucket.succeeded += 1;
      bucket.paid.push(row);
    }
    if (ENDED_UNPAID.has(row.status)) bucket.failed += 1;
  }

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
    paid_out: paidOut,
    success_rate: {
      success: byStatus.SUCCESS ?? 0,
      ended,
      rate_bps: rateBps(byStatus.SUCCESS ?? 0, ended),
    },
    completion_seconds: {
      count: seconds.length,
      p50: nearestRank(seconds, 50),
      p95: nearestRank(seconds, 95),
    },
    series: {
      unit,
      buckets: buckets.map((bucket, index) => ({
        start: new Date(starts[index]).toISOString(),
        payouts: bucket.payouts,
        succeeded: bucket.succeeded,
        failed: bucket.failed,
        paid: paidBy(bucket.paid, (row) => row.currency).map(({ currency, count, amount }) => ({
          currency,
          count,
          amount,
        })),
      })),
    },
    paid_by_destination_type: paidBy(succeeded, (row) => row.destination_type).map(
      ({ key, ...money }) => ({ destination_type: key, ...money })
    ),
    failure_codes: failureCodes,
  });
}
