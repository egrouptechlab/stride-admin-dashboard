/**
 * FIN-09, the finance dashboard (contract → Finance dashboard): the view model and the few
 * choices the screen makes. The BFF counts and sums every figure; this only picks which of its
 * rows a tile shows and compares net revenue with the previous period.
 */
import type { DashboardPeriod } from "@/components/dashboard/dashboard-parts";
import { moneyChange, type Change, type SeriesUnit } from "@/lib/dashboard-series";

/** An amount in one currency, as a whole-unit string; net revenue may be negative. */
export interface CurrencyAmount {
  currency: string;
  amount: string;
}

/** FIN-08's totals for one currency in the period. */
export interface RevenueRow {
  currency: string;
  collectionFees: string;
  payoutFees: string;
  fees: string;
  providerCharges: string;
  netRevenue: string;
  /** False when FIN-08 shows a break: the records and the ledger differ. */
  matchesLedger: boolean;
}

export interface NetRevenueBucket {
  start: string;
  netRevenue: CurrencyAmount[];
}

export interface InTransitRow {
  currency: string;
  /** In transit with no open sweep to explain it; may be negative. */
  leftOver: string;
  leftOverSince: string | null;
  openSweeps: number;
  openAmount: string;
  oldestOpenSince: string | null;
}

export interface FinanceDashboard {
  checkedAt: string;
  revenue: RevenueRow[];
  series: { unit: SeriesUnit; buckets: NetRevenueBucket[] };
  previous: {
    from: string;
    to: string;
    revenue: RevenueRow[];
    series: { buckets: NetRevenueBucket[] };
  };
  /** FIN-04 over the reconciliation page's default 7 days, whatever the period. */
  reconciliation: { breaks: number; checks: { check: string; breaks: number }[] };
  adjustments: { waiting: number; oldestPreparedAt: string | null };
  expiredHolds: { count: number; held: CurrencyAmount[]; oldestExpiredAt: string | null };
  inTransit: InTransitRow[];
}

const ZERO = BigInt(0);

/**
 * Net revenue against the previous period, in percent. Only against a previous net revenue above
 * zero: a percentage of nothing or of a loss says nothing, so there is no change line then.
 */
export function netRevenueChange(current: string, previous: string | undefined): Change | null {
  if (previous === undefined || BigInt(previous) <= ZERO) return null;
  return moneyChange(current, previous);
}

/**
 * What the revenue tiles show: the BFF's first currency (it sends the largest fees first) and
 * the same currency in the previous period; the other currencies are named, not shown.
 */
export function revenueTiles(data: FinanceDashboard) {
  const main = data.revenue[0] ?? null;
  return {
    main,
    before: main ? data.previous.revenue.find((row) => row.currency === main.currency) : undefined,
    others: data.revenue.slice(1).map((row) => row.currency),
  };
}

/** Revenue and costs (FIN-08) for the dashboard's period. */
export const revenueHref = (period: DashboardPeriod) =>
  `/finance/revenue?from=${period.fromDay}&to=${period.toDay}`;

/**
 * Which currency the in-transit tile shows: one with money left over first (no open sweep
 * explains it), then one with sweeps on their way, else the BFF's first.
 */
export function inTransitTile(rows: readonly InTransitRow[]) {
  const row =
    rows.find((item) => item.leftOver !== "0") ??
    rows.find((item) => item.openSweeps > 0) ??
    rows[0] ??
    null;
  return { row, others: rows.filter((item) => item !== row) };
}
