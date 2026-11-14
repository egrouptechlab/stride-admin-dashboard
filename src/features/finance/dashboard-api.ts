import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import { withSessionApi } from "@/lib/api/session-api";
import { eatDayToUtcRange } from "@/lib/time";
import type { FinanceDashboard, NetRevenueBucket, RevenueRow } from "./dashboard";

// FIN-09 (contract → Finance dashboard). The reply is parsed here, whatever the transport did:
// money is a whole-unit string or the reply is refused, so no float or cents reach a tile.

const money = z.string().regex(/^\d+$/);
const signed = z.string().regex(/^-?\d+$/);
const instant = z.string().nullable();
const count = z.number().int().nonnegative();

const revenueRow = z.object({
  currency: z.string(),
  collection_fees: money,
  payout_fees: money,
  fees: money,
  provider_charges: money,
  net_revenue: signed,
  matches_ledger: z.boolean(),
});
const buckets = z.array(
  z.object({
    start: z.string(),
    net_revenue: z.array(z.object({ currency: z.string(), amount: signed })),
  })
);
const reply = z.object({
  checked_at: z.string(),
  revenue: z.array(revenueRow),
  series: z.object({ unit: z.enum(["hour", "day", "week"]), buckets }),
  previous: z.object({
    from: z.string(),
    to: z.string(),
    revenue: z.array(revenueRow),
    series: z.object({ buckets }),
  }),
  reconciliation: z.object({
    breaks: count,
    checks: z.array(z.object({ check: z.string(), breaks: count })),
  }),
  adjustments: z.object({ waiting: count, oldest_prepared_at: instant }),
  expired_holds: z.object({
    count,
    held: z.array(z.object({ currency: z.string(), amount: money })),
    oldest_expired_at: instant,
  }),
  in_transit: z.array(
    z.object({
      currency: z.string(),
      left_over: signed,
      left_over_since: instant,
      open_sweeps: count,
      open_amount: money,
      oldest_open_since: instant,
    })
  ),
});

const toRevenue = (row: z.infer<typeof revenueRow>): RevenueRow => ({
  currency: row.currency,
  collectionFees: row.collection_fees,
  payoutFees: row.payout_fees,
  fees: row.fees,
  providerCharges: row.provider_charges,
  netRevenue: row.net_revenue,
  matchesLedger: row.matches_ledger,
});
const toBuckets = (rows: z.infer<typeof buckets>): NetRevenueBucket[] =>
  rows.map((row) => ({ start: row.start, netRevenue: row.net_revenue }));

export function createFinanceDashboardApi(client: ApiClient, token: string) {
  return {
    /** The dashboard for inclusive EAT days, sent as UTC instants (`to` exclusive). */
    async dashboard(fromDay: string, toDay: string): Promise<FinanceDashboard> {
      const envelope = await client.request(
        {
          method: "GET",
          path: "/ledger/dashboard",
          routeTemplate: "/ledger/dashboard",
          token,
          query: eatDayToUtcRange(fromDay, toDay),
        },
        createEnvelopeSchema(z.unknown())
      );
      if (!envelope.success || envelope.data === null) throw new Error(envelope.message);
      const data = reply.parse(envelope.data);
      return {
        checkedAt: data.checked_at,
        revenue: data.revenue.map(toRevenue),
        series: { unit: data.series.unit, buckets: toBuckets(data.series.buckets) },
        previous: {
          from: data.previous.from,
          to: data.previous.to,
          revenue: data.previous.revenue.map(toRevenue),
          series: { buckets: toBuckets(data.previous.series.buckets) },
        },
        reconciliation: data.reconciliation,
        adjustments: {
          waiting: data.adjustments.waiting,
          oldestPreparedAt: data.adjustments.oldest_prepared_at,
        },
        expiredHolds: {
          count: data.expired_holds.count,
          held: data.expired_holds.held,
          oldestExpiredAt: data.expired_holds.oldest_expired_at,
        },
        inTransit: data.in_transit.map((row) => ({
          currency: row.currency,
          leftOver: row.left_over,
          leftOverSince: row.left_over_since,
          openSweeps: row.open_sweeps,
          openAmount: row.open_amount,
          oldestOpenSince: row.oldest_open_since,
        })),
      };
    },
  };
}

/** Server-side read for the Finance home. */
export const financeDashboardApi = {
  dashboard: async (fromDay: string, toDay: string) =>
    (await withSessionApi(createFinanceDashboardApi)).dashboard(fromDay, toDay),
};
